import { test, expect } from '../../src/fixtures/local';
import AxeBuilder from '@axe-core/playwright';
import { loadSpecs } from '../../src/sdd/spec';
import { collectCwvMetrics, evaluateCwvBudgets, installCwvObservers } from '../../src/web/cwv';

for (const scenario of loadSpecs('web')) {
  test(
    scenario.id + ' ' + scenario.title,
    { tag: scenario.tags, annotation: { type: 'requirement', description: scenario.requirement } },
    async ({ page, session, hybridGate, browserName }, info) => {
      await info.attach('specification', { body: JSON.stringify(scenario, null, 2), contentType: 'application/json' });
      const needsCwv = scenario.steps.some((s) => s.action === 'assertCwv');
      if (needsCwv) await installCwvObservers(page);

      for (const step of scenario.steps) {
        await test.step(step.action, async () => {
          switch (step.action) {
            case 'hybridGate':
              await hybridGate.assert([{ path: step.path!, expectedStatus: step.status!, maxLatencyMs: 2000 }]);
              break;
            case 'open':
              await page.goto('/?session=' + session);
              break;
            case 'add':
              await page.getByRole('textbox', { name: 'Task title' }).fill(step.title!);
              await page.getByRole('button', { name: 'Add task' }).click();
              break;
            case 'complete':
            case 'reopen':
            case 'delete':
              await page
                .getByRole('button', { name: step.action[0].toUpperCase() + step.action.slice(1) + ' ' + step.title, exact: true })
                .click();
              break;
            case 'visible':
              if (step.text!.includes(' (')) await expect(page.getByTestId('task')).toContainText(step.text!);
              else await expect(page.getByText(step.text!, { exact: true })).toBeVisible();
              break;
            case 'count':
              await expect(page.getByTestId('task')).toHaveCount(step.count!);
              break;
            case 'checkA11y': {
              const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
              await info.attach('sdd-axe-results', { body: JSON.stringify(scan, null, 2), contentType: 'application/json' });
              expect(scan.violations).toEqual([]);
              break;
            }
            case 'assertCwv': {
              const metrics = await collectCwvMetrics(page, browserName, info);
              const evalResult = evaluateCwvBudgets(metrics, {
                maxTtfbMs: step.maxTtfbMs,
                maxTransferBytes: step.maxTransferBytes,
                maxLcpMs: 2500,
                maxCls: 0.1,
                requireCwvEntries: browserName === 'chromium',
              });
              expect(evalResult.violations, evalResult.violations.join('; ')).toEqual([]);
              break;
            }
            default:
              throw Error('Unsupported action ' + step.action);
          }
        });
      }
    },
  );
}
