import type { Locator } from '@playwright/test';
import { BasePage } from './base-page';

export class TodoPage extends BasePage {
  readonly input: Locator = this.page.getByPlaceholder('What needs to be done?');
  readonly items: Locator = this.page.getByTestId('todo-item');
  readonly counter: Locator = this.page.getByTestId('todo-count');

  async add(text: string): Promise<void> {
    await this.input.fill(text);
    await this.input.press('Enter');
  }

  async toggle(text: string): Promise<void> {
    await this.items.filter({ hasText: text }).getByRole('checkbox').check();
  }
}
