import { test, expect } from '../../src/fixtures/local';
import AxeBuilder from '@axe-core/playwright';

test(
  'WCAG 2.2 AA scan passes under dark color scheme and reduced motion preference',
  { tag: ['@a11y_extended', '@accessibility', '@regression'] },
  async ({ page, session }, info) => {
    await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
    await page.goto('/?session=' + session);
    await page.getByRole('textbox', { name: 'Task title' }).fill('Dark mode task');
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(page.getByTestId('task')).toContainText('Dark mode task');

    const scan = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    await info.attach('axe-wcag22-dark', {
      body: JSON.stringify(scan, null, 2),
      contentType: 'application/json',
    });
    expect(scan.violations.map((v) => ({ id: v.id, impact: v.impact }))).toEqual([]);
  },
);

test(
  'forced-colors high-contrast mode preserves keyboard focus and zero axe violations',
  { tag: ['@a11y_extended', '@accessibility', '@regression'] },
  async ({ page, session }, info) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('/?session=' + session);

    const input = page.getByRole('textbox', { name: 'Task title' });
    await input.focus();
    await expect(input).toBeFocused();
    await page.keyboard.type('High contrast task');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Add task' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('task')).toContainText('High contrast task');

    const scan = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
    await info.attach('axe-forced-colors', {
      body: JSON.stringify(scan, null, 2),
      contentType: 'application/json',
    });
    expect(scan.violations.map((v) => ({ id: v.id, impact: v.impact }))).toEqual([]);
  },
);

test(
  '200% zoom reflow preserves zero horizontal overflow and updates aria-live status announcements',
  { tag: ['@a11y_extended', '@accessibility', '@responsive', '@regression'] },
  async ({ page, session }) => {
    // 640x400 CSS px simulates 1280x800 desktop viewport zoomed to 200% (WCAG 1.4.10 Reflow).
    await page.setViewportSize({ width: 640, height: 400 });
    await page.goto('/?session=' + session);

    const statusRegion = page.getByRole('status');
    const countRegion = page.locator('#count[aria-live="polite"]');
    await expect(countRegion).toContainText('0 tasks');

    // Validation error announcement
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(statusRegion).toContainText('Title must contain');

    // Add + complete + delete announcements
    await page.getByRole('textbox', { name: 'Task title' }).fill('Reflow zoom task');
    await page.getByRole('button', { name: 'Add task' }).click();
    await expect(statusRegion).toContainText('Task added');
    await expect(countRegion).toContainText('1 task');

    const overflowWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(overflowWidth).toBeLessThanOrEqual(640);

    await page.getByRole('button', { name: 'Delete Reflow zoom task' }).click();
    await expect(countRegion).toContainText('0 tasks');
  },
);
