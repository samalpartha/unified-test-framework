import { test as base, expect } from '@playwright/test';
import { env } from '../config/env';
import { ApiClient } from '../api/client';
import { TodoPage } from '../web/todo-page';

type Fixtures = {
  api: ApiClient;
  todoPage: TodoPage;
};

/**
 * Shared test object for Web and API specs. Both run through the same Playwright runner,
 * so they share the same reporter, retries, tracing and artifacts.
 */
export const test = base.extend<Fixtures>({
  api: async ({ request }, use) => {
    await use(new ApiClient(request, { baseURL: env.api.baseURL, token: env.api.token }));
  },
  todoPage: async ({ page }, use) => {
    await use(new TodoPage(page));
  },
});

export { expect, env };
