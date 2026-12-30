import { devices, expect, test } from '@playwright/test';

test('el login es utilizable sin desborde horizontal en viewport móvil', async ({ page, browserName }) => {
  await page.goto('/login');

  await expect(page.getByRole('button', { name: /Ingresar a mi cuenta/i })).toBeVisible();
  const viewport = page.viewportSize();
  const dimensions = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth
  }));

  const device = devices[browserName === 'webkit' ? 'iPhone 13' : 'Pixel 5'];
  expect(viewport?.width).toBe(device.viewport.width);
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth);
});
