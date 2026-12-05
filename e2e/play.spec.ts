import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __blitzmap?: { hint: () => string | null };
  }
}

test('plays the daily challenge from home to result', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('daily').click();
  await expect(page.getByTestId('target')).toBeVisible({ timeout: 30_000 });

  const input = page.getByRole('textbox');
  await input.fill('Qwxzyville');
  await input.press('Enter');
  await expect(page.getByTestId('feedback')).toContainText('Qwxzyville');
  await expect(page.getByTestId('jumps')).toHaveText('0');

  const hint = await page.evaluate(() => window.__blitzmap?.hint() ?? null);
  expect(hint).not.toBeNull();
  await input.fill(hint ?? '');
  await input.press('Enter');
  await expect(page.getByTestId('jumps')).toHaveText('1');
});
