import { expect, test } from '@playwright/test';
import { setupProductUI } from './fixtures/product-ui';

test('descarta saldos tardíos, bloquea cierres sin resumen y permite reintentar en el período elegido', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await setupProductUI(page);
  let release!: () => void;
  const delayed = new Promise<void>(resolve => { release = resolve; });
  let failed = false;
  await page.route('**/api/cajachica/resumen?*', async route => {
    const month = Number(new URL(route.request().url()).searchParams.get('mes'));
    if (month === 11) await delayed;
    if (month === 10 && !failed) {
      failed = true;
      return route.fulfill({ status: 503, json: { message: 'Sin conexión' } });
    }
    const balance = 1000 * month + 0.50;
    return route.fulfill({ json: {
      periodo: '2026-' + month,
      totalesPorMoneda: { ARS: { balance, balanceCaja: balance } },
      saldoAlCierre: { ARS: { cuentas: { CAJA: { saldo: balance } }, cuentasBancarias: {} } }
    } });
  });
  await page.goto('/cajachica?periodo=2026-12');
  await expect(page.getByPlaceholder('Buscar concepto...')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: /^Mes:/ })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Nuevo Movimiento' }).tap();
  const closeWindow = page.getByRole('button', { name: 'Cerrar ventana' });
  const panel = page.locator('[data-modal-panel]').first();
  await expect.poll(() => panel.evaluate(element => element.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length)).toBe(0);
  const box = await closeWindow.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
  await closeWindow.tap();
  const ars = page.getByRole('region', { name: 'Caja ARS', exact: true });
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Caja ARS' }) });
  const close = card.getByRole('button', { name: 'Cerrar', exact: true });
  await expect(ars).toBeHidden();
  await page.getByRole('button', { name: /^Saldos de/ }).tap();
  await expect(ars).toContainText('$12.000,50');
  await page.locator('#cash-closing-title').tap();
  await expect(close).toBeEnabled();
  await page.getByRole('button', { name: /^Filtros/ }).tap();
  const month = async (label: string) => {
    await page.getByRole('button', { name: /^Mes:/ }).tap();
    await page.getByRole('option', { name: label, exact: true }).tap();
  };
  const started = page.waitForRequest('**/api/cajachica/resumen?mes=11*');
  await month('Nov');
  await started;
  await expect(ars).not.toContainText('$');
  await expect(close).toBeDisabled();
  await month('Oct');
  await expect(page.getByText(/No se pudieron cargar los saldos/)).toBeVisible();
  await expect(ars).not.toContainText('$');
  await expect(card).not.toContainText('$');
  await expect(close).toBeDisabled();
  await page.getByRole('button', { name: 'Reintentar', exact: true }).tap();
  await expect(ars).toContainText('$10.000,50');
  await expect(close).toBeEnabled();
  const finished = page.waitForEvent('requestfinished', request => request.url().includes('resumen?mes=11'));
  release();
  await finished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(ars).toContainText('$10.000,50');
  await expect(card).toContainText('$10.000,50');
});
