import type { Locator, Page } from '@playwright/test';
import type { LocatorAdvisor, LocatorHint } from './locator-advisor';

/** Base class for web page objects. Keep selectors and actions here, assertions in specs. */
export abstract class BasePage {
  constructor(
    protected readonly page: Page,
    protected readonly advisor?: LocatorAdvisor,
  ) {}

  /** Relative paths resolve against baseURL. '' (not '/') keeps any path prefix in baseURL. */
  async goto(path = ''): Promise<void> {
    await this.page.goto(path);
  }

  /**
   * Resolves a selector through `LocatorAdvisor` when configured, preserving fail-closed
   * diagnostics by default and avoiding direct silent recovery in CI.
   */
  async locate(selector: string, hint?: LocatorHint): Promise<Locator> {
    return this.advisor ? this.advisor.locate(selector, hint) : this.page.locator(selector);
  }
}
