import type { Locator, Page, TestInfo } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  createLocatorRegistry,
  splitTopLevelSelector,
  type LocatorRegistry,
} from './locator-registry.ts';

export type LocatorAdvisorMode = 'diagnose' | 'heal-warn';

export type RecoveryStrategy =
  | 'split-comma'
  | 'registry'
  | 'fuzzy-attribute'
  | 'structural-proximity';

export interface LocatorHint {
  readonly role?: string;
  readonly text?: string;
  readonly label?: string;
  readonly placeholder?: string;
  readonly name?: string;
  readonly testId?: string;
  readonly tag?: string;
  readonly regionSelector?: string;
}

export interface ProximityCandidate {
  readonly tag: string;
  readonly id: string;
  readonly name: string;
  readonly role: string;
  readonly ariaLabel: string;
  readonly testId: string;
  readonly text: string;
  readonly selector: string;
}

export interface RankedCandidate {
  readonly candidate: ProximityCandidate;
  readonly score: number;
  readonly matchedSignals: string[];
}

export interface LocatorDiagnosticEvent {
  readonly timestamp: string;
  readonly mode: LocatorAdvisorMode;
  readonly outcome: 'diagnosed-failed' | 'healed-warn' | 'unrecovered';
  readonly primary: string;
  readonly strategy: RecoveryStrategy | null;
  readonly suggestedSelector: string | null;
  readonly reason: string;
  readonly durationMs: number;
  readonly promotionAction: string;
}

export interface LocatorAdvisorOptions {
  readonly mode?: LocatorAdvisorMode;
  readonly isCi?: boolean;
  readonly registry?: LocatorRegistry;
  readonly timeoutMs?: number;
  readonly reportPath?: string | null;
  readonly testInfo?: TestInfo;
}

/**
 * Enforces fail-closed policy: CI always runs in `diagnose` mode so broken locators
 * produce actionable diagnostics but NEVER silently convert failures into green builds.
 */
export function resolveAdvisorMode(
  requested?: string,
  isCi = Boolean(process.env.CI),
): LocatorAdvisorMode {
  if (isCi) return 'diagnose';
  return requested === 'heal-warn' ? 'heal-warn' : 'diagnose';
}

/** Deterministically scores visible DOM candidates against semantic locator hints. */
export function rankProximityCandidates(
  candidates: readonly ProximityCandidate[],
  hint: LocatorHint,
): RankedCandidate[] {
  const norm = (value?: string): string => (value ?? '').trim().toLowerCase();
  const targetRole = norm(hint.role);
  const targetTag = norm(hint.tag);
  const targetText = norm(hint.text);
  const targetLabel = norm(hint.label);
  const targetName = norm(hint.name);
  const targetTestId = norm(hint.testId);

  const ranked: RankedCandidate[] = [];
  for (const candidate of candidates) {
    let score = 0;
    const matchedSignals: string[] = [];

    if (targetTestId && norm(candidate.testId) === targetTestId) {
      score += 50;
      matchedSignals.push('data-testid');
    }
    if (targetName && norm(candidate.name) === targetName) {
      score += 35;
      matchedSignals.push('name');
    }
    if (targetRole && (norm(candidate.role) === targetRole || implicitRole(candidate.tag) === targetRole)) {
      score += 25;
      matchedSignals.push('role');
    }
    if (targetTag && norm(candidate.tag) === targetTag) {
      score += 15;
      matchedSignals.push('tag');
    }
    if (targetLabel && (norm(candidate.ariaLabel).includes(targetLabel) || norm(candidate.text).includes(targetLabel))) {
      score += 30;
      matchedSignals.push('label');
    }
    if (targetText && norm(candidate.text).includes(targetText)) {
      score += 30;
      matchedSignals.push('text');
    }
    if (score > 0 && candidate.selector) {
      ranked.push({ candidate, score, matchedSignals });
    }
  }

  return ranked.sort((a, b) => b.score - a.score || a.candidate.selector.localeCompare(b.candidate.selector));
}

function implicitRole(tag: string): string {
  switch (tag.toLowerCase()) {
    case 'button':
      return 'button';
    case 'a':
      return 'link';
    case 'input':
    case 'textarea':
      return 'textbox';
    case 'select':
      return 'combobox';
    default:
      return '';
  }
}

export class LocatorDiagnosticError extends Error {
  readonly diagnostic: LocatorDiagnosticEvent;

  constructor(message: string, diagnostic: LocatorDiagnosticEvent) {
    super(message);
    this.name = 'LocatorDiagnosticError';
    this.diagnostic = diagnostic;
  }
}

/**
 * 4-strategy locator diagnostic and opt-in advisory recovery engine.
 * - `diagnose` (default, always forced in CI): inspects alternatives when a primary locator fails,
 *   attaches a structured promotion report, and throws `LocatorDiagnosticError` (fail-closed).
 * - `heal-warn` (opt-in local/exploratory only): returns the recovered locator and stamps a
 *   `locator-healed` annotation so strict gates never count healed runs as clean passes.
 */
export class LocatorAdvisor {
  readonly mode: LocatorAdvisorMode;
  readonly registry: LocatorRegistry;
  readonly events: LocatorDiagnosticEvent[] = [];
  private readonly page: Page;
  private readonly timeoutMs: number;
  private readonly reportPath: string | null;
  private readonly testInfo?: TestInfo;

  constructor(page: Page, options: LocatorAdvisorOptions = {}) {
    this.page = page;
    this.mode = resolveAdvisorMode(options.mode ?? process.env.LOCATOR_ADVISOR_MODE, options.isCi);
    this.registry = options.registry ?? createLocatorRegistry();
    this.timeoutMs = options.timeoutMs ?? 1500;
    this.reportPath = options.reportPath === undefined ? null : options.reportPath;
    this.testInfo = options.testInfo;
  }

  async locate(primary: string, hint: LocatorHint = {}): Promise<Locator> {
    const primaryLocator = this.page.locator(primary);
    if (await this.isPresent(primaryLocator, this.timeoutMs)) {
      return primaryLocator;
    }

    const started = Date.now();
    const match = await this.probeStrategies(primary, hint);
    const durationMs = Date.now() - started;

    const outcome: LocatorDiagnosticEvent['outcome'] = !match
      ? 'unrecovered'
      : this.mode === 'heal-warn'
        ? 'healed-warn'
        : 'diagnosed-failed';

    const event: LocatorDiagnosticEvent = {
      timestamp: new Date().toISOString(),
      mode: this.mode,
      outcome,
      primary,
      strategy: match?.strategy ?? null,
      suggestedSelector: match?.selector ?? null,
      reason: match?.reason ?? 'No fallback strategy matched a visible element',
      durationMs,
      promotionAction: match
        ? `Update primary selector "${primary}" to "${match.selector}" (found via ${match.strategy})`
        : `Inspect DOM manually for broken selector "${primary}"`,
    };

    this.events.push(event);
    await this.recordEvent(event);

    if (match && this.mode === 'heal-warn') {
      this.testInfo?.annotations.push({
        type: 'locator-healed',
        description: `${primary} -> ${match.selector} (${match.strategy})`,
      });
      return match.locator;
    }

    const advice = match
      ? `Suggested replacement via ${match.strategy}: ${match.selector} (${match.reason})`
      : 'No fallback candidate matched';
    throw new LocatorDiagnosticError(
      `Primary locator "${primary}" not found (mode=${this.mode}). ${advice}`,
      event,
    );
  }

  private async probeStrategies(
    primary: string,
    hint: LocatorHint,
  ): Promise<{ strategy: RecoveryStrategy; selector: string; reason: string; locator: Locator } | null> {
    // Strategy 1: Split comma-separated selectors and test each branch independently.
    const parts = splitTopLevelSelector(primary);
    if (parts.length > 1) {
      for (const part of parts) {
        const loc = this.page.locator(part);
        if (await this.isPresent(loc, 250)) {
          return { strategy: 'split-comma', selector: part, reason: 'individual comma branch matched', locator: loc };
        }
      }
    }

    // Strategy 2: Lookup explicitly registered alternatives.
    for (const alt of this.registry.lookup(primary)) {
      const loc = this.page.locator(alt.selector);
      if (await this.isPresent(loc, 250)) {
        return { strategy: 'registry', selector: alt.selector, reason: alt.reason, locator: loc };
      }
    }

    // Strategy 3: Semantic / fuzzy attribute lookup from locator hints.
    const fuzzyAttempts: Array<{ selector: string; reason: string; locator: Locator }> = [];
    if (hint.testId) {
      fuzzyAttempts.push({
        selector: `[data-testid="${hint.testId}"]`,
        reason: 'matched data-testid attribute',
        locator: this.page.getByTestId(hint.testId),
      });
    }
    if (hint.label) {
      fuzzyAttempts.push({
        selector: `label:${hint.label}`,
        reason: 'matched accessible label',
        locator: this.page.getByLabel(hint.label),
      });
    }
    if (hint.placeholder) {
      fuzzyAttempts.push({
        selector: `[placeholder="${hint.placeholder}"]`,
        reason: 'matched placeholder attribute',
        locator: this.page.getByPlaceholder(hint.placeholder),
      });
    }
    if (hint.name) {
      fuzzyAttempts.push({
        selector: `[name="${hint.name}"]`,
        reason: 'matched name attribute',
        locator: this.page.locator(`[name="${hint.name}"]`),
      });
    }
    if (hint.role && hint.text) {
      fuzzyAttempts.push({
        selector: `role=${hint.role}[name="${hint.text}"]`,
        reason: 'matched ARIA role and accessible name',
        locator: this.page.getByRole(hint.role as Parameters<Page['getByRole']>[0], { name: hint.text }),
      });
    } else if (hint.text) {
      fuzzyAttempts.push({
        selector: `text=${hint.text}`,
        reason: 'matched visible text',
        locator: this.page.getByText(hint.text),
      });
    }

    for (const attempt of fuzzyAttempts) {
      if (await this.isPresent(attempt.locator, 250)) {
        return { strategy: 'fuzzy-attribute', ...attempt };
      }
    }

    // Strategy 4: Structural proximity inside target DOM region.
    const region = hint.regionSelector ?? 'main, form, header, nav, footer, body';
    const candidates = await this.collectRegionCandidates(region);
    const ranked = rankProximityCandidates(candidates, hint);
    for (const item of ranked) {
      const loc = this.page.locator(item.candidate.selector);
      if (await this.isPresent(loc, 250)) {
        return {
          strategy: 'structural-proximity',
          selector: item.candidate.selector,
          reason: `region "${region}" proximity match (${item.matchedSignals.join(', ')})`,
          locator: loc,
        };
      }
    }

    return null;
  }

  private async collectRegionCandidates(regionSelector: string): Promise<ProximityCandidate[]> {
    return this.page.evaluate((region) => {
      const root = document.querySelector(region) ?? document.body;
      if (!root) return [];
      const nodes = [...root.querySelectorAll('button, input, a, select, textarea, [role], [data-testid]')];
      const results: ProximityCandidate[] = [];
      for (const el of nodes) {
        const htmlEl = el as HTMLElement;
        const style = getComputedStyle(htmlEl);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const tag = el.tagName.toLowerCase();
        const id = el.getAttribute('id') ?? '';
        const name = el.getAttribute('name') ?? '';
        const role = el.getAttribute('role') ?? '';
        const ariaLabel = el.getAttribute('aria-label') ?? '';
        const testId = el.getAttribute('data-testid') ?? '';
        const text = (htmlEl.innerText || el.textContent || '').trim().slice(0, 80);

        const selector = testId
          ? `[data-testid="${testId}"]`
          : id
            ? `#${id}`
            : name
              ? `${tag}[name="${name}"]`
              : ariaLabel
                ? `${tag}[aria-label="${ariaLabel}"]`
                : `${tag}`;

        results.push({ tag, id, name, role, ariaLabel, testId, text, selector });
      }
      return results;
    }, regionSelector);
  }

  private async isPresent(locator: Locator, timeoutMs: number): Promise<boolean> {
    try {
      await locator.first().waitFor({ state: 'visible', timeout: timeoutMs });
      return (await locator.count()) > 0;
    } catch {
      return false;
    }
  }

  private async recordEvent(event: LocatorDiagnosticEvent): Promise<void> {
    if (this.testInfo) {
      await this.testInfo.attach('locator-diagnostic', {
        body: JSON.stringify(event, null, 2),
        contentType: 'application/json',
      });
    }
    if (this.reportPath) {
      mkdirSync(dirname(this.reportPath), { recursive: true });
      let existing: LocatorDiagnosticEvent[] = [];
      try {
        existing = JSON.parse(readFileSync(this.reportPath, 'utf8')) as LocatorDiagnosticEvent[];
      } catch {
        existing = [];
      }
      existing.push(event);
      writeFileSync(this.reportPath, JSON.stringify(existing, null, 2));
    }
  }
}
