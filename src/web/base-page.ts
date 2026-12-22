import type { Page } from '@playwright/test';

/** Base class for web page objects. Keep selectors and actions here, assertions in specs. */
export abstract class BasePage {
  constructor(protected readonly page: Page) {}

  /** Relative paths resolve against baseURL. '' (not '/') keeps any path prefix in baseURL. */
  async goto(path = ''): Promise<void> {
    await this.page.goto(path);
  }
}
