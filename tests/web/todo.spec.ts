import { test, expect } from '../../src/fixtures/web-api';

test.describe('TodoMVC (web)', () => {
  test.beforeEach(async ({ todoPage }) => {
    await todoPage.goto();
  });

  test('adds a todo and counts it', {tag:['@public','@smoke','@regression']}, async ({ todoPage }) => {
    await todoPage.add('Buy milk');
    await expect(todoPage.items).toHaveText(['Buy milk']);
    await expect(todoPage.counter).toContainText('1');
  });

  test('completes a todo', {tag:['@public','@smoke','@regression']}, async ({ todoPage }) => {
    await todoPage.add('Walk dog');
    await todoPage.toggle('Walk dog');
    await expect(todoPage.items.first()).toHaveClass(/completed/);
  });
});
