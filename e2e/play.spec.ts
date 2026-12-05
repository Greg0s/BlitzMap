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

  // Switch between the 3D diorama and the 2D map.
  const toggle = page.getByTestId('view-toggle');
  const before = await toggle.textContent();
  await toggle.click();
  await expect(toggle).not.toHaveText(before ?? '');
  await expect(page.getByTestId('map').or(page.getByTestId('diorama'))).toBeVisible();
});

test('plays a free game restricted to one country', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('free-open').click();
  await page.getByTestId('country').selectOption('FR');
  await page.getByTestId('free').click();
  await expect(page.getByTestId('target')).toBeVisible({ timeout: 30_000 });

  const input = page.getByRole('textbox');
  await input.fill('Berlin');
  await input.press('Enter');
  await expect(page.getByTestId('feedback')).toContainText('Berlin');
  await expect(page.getByTestId('jumps')).toHaveText('0');

  const hint = await page.evaluate(() => window.__blitzmap?.hint() ?? null);
  expect(hint).not.toBeNull();
  await input.fill(hint ?? '');
  await input.press('Enter');
  await expect(page.getByTestId('jumps')).toHaveText('1');
});
