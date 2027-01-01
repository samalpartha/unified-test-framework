import { test, expect } from '../../src/fixtures/local';
import { BasePage } from '../../src/web/base-page';
import { LocatorAdvisor, LocatorDiagnosticError } from '../../src/web/locator-advisor';
import { createLocatorRegistry } from '../../src/web/locator-registry';

class TaskLabAdvisorPage extends BasePage {
  async titleInput() {
    return this.locate('input[name="title"]', { name: 'title', label: 'Task title', regionSelector: 'form' });
  }
  async brokenSubmitButton() {
    return this.locate('button.removed-cta', { role: 'button', text: 'Add task', regionSelector: 'form' });
  }
}

test(
  'LocatorAdvisor runs fail-closed in diagnose mode and suggests actionable promotion fixes',
  { tag: ['@intelligence', '@regression'] },
  async ({ page, session }, info) => {
    const registry = createLocatorRegistry();
    registry.register('button.removed-cta', [
      { selector: 'button[type="submit"]', reason: 'semantic form submit button', preferred: true },
    ]);

    const advisor = new LocatorAdvisor(page, {
      mode: 'diagnose',
      registry,
      timeoutMs: 300,
      testInfo: info,
    });
    const lab = new TaskLabAdvisorPage(page, advisor);

    await lab.goto('/?session=' + session);
    const input = await lab.titleInput();
    await input.fill('Advisor primary hit');

    let caught: unknown;
    try {
      await lab.brokenSubmitButton();
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(LocatorDiagnosticError);
    const diagnostic = (caught as LocatorDiagnosticError).diagnostic;
    expect(diagnostic.outcome).toBe('diagnosed-failed');
    expect(diagnostic.strategy).toBe('registry');
    expect(diagnostic.suggestedSelector).toBe('button[type="submit"]');
    expect(diagnostic.promotionAction).toContain('button[type="submit"]');
  },
);

test(
  'LocatorAdvisor exercises split-comma, fuzzy-attribute and structural-proximity strategies without masking CI failures',
  { tag: ['@intelligence', '@regression'] },
  async ({ page, session }, info) => {
    await page.goto('/?session=' + session);

    // CI enforcement: even if heal-warn is requested with isCi: true, advisor stays fail-closed in diagnose mode.
    const ciAdvisor = new LocatorAdvisor(page, {
      mode: 'heal-warn',
      isCi: true,
      registry: createLocatorRegistry({}),
      timeoutMs: 250,
      testInfo: info,
    });
    expect(ciAdvisor.mode).toBe('diagnose');

    // Strategy 3 (fuzzy-attribute) diagnostic via accessible role + text
    await expect(
      ciAdvisor.locate('button.missing-fuzzy', { role: 'button', text: 'Add task' }),
    ).rejects.toMatchObject({
      name: 'LocatorDiagnosticError',
      diagnostic: {
        outcome: 'diagnosed-failed',
        strategy: 'fuzzy-attribute',
        suggestedSelector: 'role=button[name="Add task"]',
      },
    });

    // Strategy 4 (structural-proximity) diagnostic inside form region using tag hint only
    await expect(
      ciAdvisor.locate('button.missing-region', { tag: 'button', regionSelector: 'form' }),
    ).rejects.toMatchObject({
      name: 'LocatorDiagnosticError',
      diagnostic: {
        outcome: 'diagnosed-failed',
        strategy: 'structural-proximity',
        suggestedSelector: 'button',
      },
    });

    // Opt-in local heal-warn mode (isCi: false, isolated from outer testInfo so CI gate stays clean)
    const localAdvisor = new LocatorAdvisor(page, {
      mode: 'heal-warn',
      isCi: false,
      registry: createLocatorRegistry({}),
      timeoutMs: 250,
    });
    const recovered = await localAdvisor.locate('button.old-a, text="Add task"');
    await expect(recovered).toBeVisible();
    expect(localAdvisor.events[0]?.outcome).toBe('healed-warn');
    expect(localAdvisor.events[0]?.strategy).toBe('split-comma');
    expect(localAdvisor.events[0]?.suggestedSelector).toBe('text="Add task"');
  },
);
