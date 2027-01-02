import { test, expect } from '../../src/fixtures/local';
import { orthogonalL18 } from '../../src/design/techniques';
import { getViewportByName } from '../../src/config/viewports';

const COLOR_SCHEMES = ['light', 'dark'] as const;
const VIEWPORTS = ['mobile-portrait', 'tablet-portrait', 'desktop'] as const;
const TITLE_MODES = ['ascii', 'unicode', 'padded'] as const;
const ACTIONS = ['keep-active', 'complete', 'delete'] as const;

const TITLE_SAMPLES: Record<(typeof TITLE_MODES)[number], { input: string; expected: string }> = {
  ascii: { input: 'OA task', expected: 'OA task' },
  unicode: { input: 'OA 東京', expected: 'OA 東京' },
  padded: { input: '  OA padded  ', expected: 'OA padded' },
};

const MATRIX = orthogonalL18<string>(COLOR_SCHEMES, [VIEWPORTS, TITLE_MODES, ACTIONS]);

MATRIX.forEach(([colorScheme, viewportName, titleMode, action], index) => {
  test(
    `L18 #${String(index + 1).padStart(2, '0')} ${colorScheme} / ${viewportName} / ${titleMode} / ${action}`,
    { tag: ['@orthogonal', '@responsive', '@regression'] },
    async ({ page, session }) => {
      const vp = getViewportByName(viewportName);
      const sample = TITLE_SAMPLES[titleMode as (typeof TITLE_MODES)[number]];

      await page.emulateMedia({ colorScheme: colorScheme as 'light' | 'dark' });
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/?session=' + session);

      await page.getByRole('textbox', { name: 'Task title' }).fill(sample.input);
      await page.getByRole('button', { name: 'Add task' }).click();
      await expect(page.getByTestId('task')).toHaveCount(1);
      await expect(page.getByTestId('task')).toContainText(sample.expected);

      if (action === 'complete') {
        await page.getByRole('button', { name: `Complete ${sample.expected}` }).click();
        await expect(page.getByTestId('task')).toContainText('(completed)');
        await expect(page.locator('#count')).toContainText('1 tasks');
      } else if (action === 'delete') {
        await page.getByRole('button', { name: `Delete ${sample.expected}` }).click();
        await expect(page.getByTestId('task')).toHaveCount(0);
        await expect(page.locator('#count')).toContainText('0 tasks');
      } else {
        await expect(page.getByTestId('task')).toContainText('(active)');
        await expect(page.locator('#count')).toContainText('1 tasks');
      }

      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(vp.width);
    },
  );
});
