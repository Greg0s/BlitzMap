import { expect, test } from '@playwright/test';

declare global {
  interface Window {
    __blitzmap?: { hint: () => string | null; best: () => string | null };
  }
}

test.describe('pick mode (default)', () => {
  test('plays the daily challenge by picking cities', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('daily').click();
    await expect(page.getByTestId('pick-option')).toHaveCount(4, { timeout: 30_000 });

    // A decoy: still a jump, with a hint about the best pick.
    const best = await page.evaluate(() => window.__blitzmap?.best() ?? null);
    expect(best).not.toBeNull();
    await page.getByTestId('pick-option').filter({ hasNotText: best ?? '' }).first().click();
    await expect(page.getByTestId('jumps')).toHaveText('1');
    await expect(page.getByTestId('feedback')).toContainText(best ?? '');

    // Then the best city every time, until the target.
    for (let i = 0; i < 30 && (await page.getByTestId('result').count()) === 0; i++) {
      const name = await page.evaluate(() => window.__blitzmap?.best() ?? null);
      await page.getByTestId('pick-option').filter({ hasText: name ?? '' }).first().click();
    }
    await expect(page.getByTestId('result')).toBeVisible();
  });

  test('picks neighbouring countries in a country to country race', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('free-open').click();
    await page.getByRole('button', { name: /country to country|de pays en pays/i }).click();
    await page.getByTestId('free').click();
    await expect(page.getByTestId('pick-option').first()).toBeVisible({ timeout: 30_000 });
    await page.getByTestId('pick-option').first().click();
    await expect(page.getByTestId('jumps')).toHaveText('1');
  });
});

test.describe('typing mode (expert)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('blitzmap.input', 'type'));
  });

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

  test('plays a country to country race', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('free-open').click();
    await page.getByRole('button', { name: /country to country|de pays en pays/i }).click();
    await page.getByTestId('free').click();
    await expect(page.getByTestId('target')).toBeVisible({ timeout: 30_000 });

    const input = page.getByRole('textbox');
    await input.fill('Atlantis');
    await input.press('Enter');
    await expect(page.getByTestId('feedback')).toContainText('Atlantis');
    await expect(page.getByTestId('jumps')).toHaveText('0');

    const hint = await page.evaluate(
      () => (window as unknown as { __blitzmapCountries?: { hint: () => string | null } }).__blitzmapCountries?.hint() ?? null,
    );
    expect(hint).not.toBeNull();
    await input.fill(hint ?? '');
    await input.press('Enter');
    await expect(page.getByTestId('jumps')).toHaveText('1');
    await expect(page.getByTestId('country-map')).toBeVisible();
  });

  test('uses the anti-blocking jokers', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('free-open').click();
    await page.getByTestId('country').selectOption('FR');
    await page.getByTestId('free').click();
    await expect(page.getByTestId('target')).toBeVisible({ timeout: 30_000 });
    if ((await page.getByTestId('map').count()) === 0) await page.getByTestId('view-toggle').click();

    // Radar: unnamed dots in the circle, once per leg.
    await page.getByTestId('joker-radar').click();
    await expect(page.getByTestId('radar-dot').first()).toBeVisible();
    await expect(page.getByTestId('joker-radar')).toBeDisabled();

    // First letter: the hint replaces the joker's name until the next jump.
    await page.getByTestId('joker-letter').click();
    await expect(page.getByTestId('joker-letter')).toContainText('…');

    // Auto-jump: counts as a jump and ends the radar.
    await page.getByTestId('joker-jump').click();
    await expect(page.getByTestId('jumps')).toHaveText('1');
    await expect(page.getByTestId('radar-dot')).toHaveCount(0);
    await expect(page.getByTestId('joker-jump')).toBeDisabled();
  });

  test('suggests cities inside the circle in easy difficulty', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('free-open').click();
    await page.getByTestId('country').selectOption('FR');
    await page.getByRole('button', { name: /^(Easy|Facile)$/ }).click();
    await page.getByTestId('free').click();
    await expect(page.getByTestId('target')).toBeVisible({ timeout: 30_000 });

    const hint = await page.evaluate(() => window.__blitzmap?.hint() ?? null);
    expect(hint).not.toBeNull();
    await page.getByRole('textbox').fill((hint ?? '').slice(0, 3));
    await expect(page.getByTestId('suggestion').first()).toBeVisible();
    await page.getByTestId('suggestion').first().click();
    await expect(page.getByTestId('jumps')).toHaveText('1');
  });
});
