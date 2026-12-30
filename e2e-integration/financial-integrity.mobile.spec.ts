import { expect, test, type Locator, type Page } from '@playwright/test';
import { setup, signIn } from './fixtures/financial';

const button = (root: Page | Locator, name: string) => root.getByRole('button', { name, exact: true });
const bill = { name: 'factura.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nFactura de prueba\n%%EOF') };

async function openAdjustment(page: Page) {
  await button(page, 'Más opciones').tap();
  await page.getByRole('menuitem', { name: 'Emitir ajuste' }).tap();
  return page.getByRole('dialog', { name: 'Emitir ajuste de liquidación' });
}

for (const moneda of ['ARS', 'USD'] as const) {
  test(`${moneda}: teclear y pegar miles, comprobar saldos y recuperar una nota después de recargar`, async ({ page, context }) => {
    await page.setViewportSize({ width: moneda === 'ARS' ? 320 : 390, height: 720 });
    const { api, liq } = await setup(page, true, moneda);
    const path = '/liquidaciones/' + liq.id;
    const attempts: { key: string; payload: Record<string, unknown> }[] = [];
    await page.route('**/api' + path + '/ajustes', async route => {
      attempts.push({ key: route.request().headers()['idempotency-key'], payload: route.request().postDataJSON() });
      const result = await route.fetch();
      expect(result.status()).toBe(201);
      if (attempts.length === 1) return route.abort('failed');
      await route.fulfill({ response: result });
    });
    await page.goto(path);
    const dialog = await openAdjustment(page);
    await dialog.locator('select').first().selectOption('DEBITO');
    await dialog.getByLabel('Concepto', { exact: true }).fill('Revisión de expensas');
    await dialog.getByLabel('Motivo', { exact: true }).fill('Corrección de importe');
    const tenant = dialog.getByLabel('Inquilino', { exact: true });
    const owner = dialog.getByLabel('Propietario', { exact: true });
    const submit = button(dialog, 'Emitir ajuste');
    await tenant.fill('1,000');
    await expect(tenant).toHaveAttribute('aria-invalid', 'true');
    await expect(submit).toBeDisabled();
    await tenant.fill('');
    await tenant.pressSequentially('1.000');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(() => navigator.clipboard.writeText('1.000,50'));
    await owner.press('ControlOrMeta+V');
    await owner.blur();
    await expect(tenant).toHaveValue('1.000');
    await expect(owner).toHaveValue('1.000,50');
    const symbol = moneda === 'ARS' ? '$' : 'US$';
    await expect(dialog).toContainText(symbol + '100.000,00 → ' + symbol + '101.000,00');
    await expect(dialog).toContainText(symbol + '100.000,00 → ' + symbol + '101.000,50');
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await submit.evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
    const verify = button(dialog, 'Verificar envío pendiente');
    await expect(verify).toBeVisible();
    await expect(submit).toBeDisabled();
    expect(attempts).toHaveLength(1);
    expect(attempts[0].key).toBeTruthy();
    expect(attempts[0].payload).toMatchObject({ montoInquilino: 1000, montoPropietario: 1000.50, tipo: 'DEBITO' });
    await page.reload();
    await openAdjustment(page);
    await verify.tap();
    await expect(dialog).toHaveCount(0);
    expect(attempts).toHaveLength(2);
    expect(attempts[1]).toEqual(attempts[0]);
    const result = await api(path);
    expect(result.ajustes).toHaveLength(1);
    expect(Number(result.netoACobrar)).toBe(101000);
    expect(Number(result.montoPropietario)).toBe(101000.50);
    expect(result.ajustes[0].moneda).toBe(moneda);
  });
}

for (const slug of ['control-interno', 'teodoro', 'daniel']) {
  test(`${slug}: doble toque, respuesta perdida y verificación sin volver a cargar archivos`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await signIn(page);
    const detail = 'Gasto de prueba ' + Date.now();
    const keys: string[] = [];
    await page.route('**/api/' + slug, async route => {
      if (route.request().method() !== 'POST') return route.continue();
      keys.push(route.request().headers()['idempotency-key']);
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      if (keys.length === 1) return route.abort('failed');
      return route.fulfill({ response });
    });
    const dialog = page.getByRole('dialog');
    const register = async () => {
      await button(page, 'Agregar movimiento').first().tap();
      await dialog.locator('#internal-detail').fill(detail);
      await dialog.locator('#internal-amount').pressSequentially('25.000,50');
      await dialog.locator('#internal-amount').blur();
      await expect(dialog).toContainText('-$25.000,50');
      if (slug !== 'teodoro') await dialog.locator('#internal-receipts').setInputFiles(bill);
      await button(dialog, 'Guardar movimiento').evaluate((el: HTMLButtonElement) => { el.click(); el.click(); });
    };
    await page.goto('/' + slug);
    await register();
    const verify = button(dialog, 'Verificar envío pendiente');
    await expect(verify).toBeVisible();
    expect(keys).toHaveLength(1);
    expect(keys[0]).toBeTruthy();
    await page.reload();
    await button(page, 'Revisar movimiento pendiente').tap();
    await verify.tap();
    await expect(dialog).toHaveCount(0);
    const rows = async () => (await (await page.request.get('/api/' + slug, { params: { search: detail } })).json()).data;
    const after = await rows();
    expect(after).toHaveLength(1);
    expect(Number(after[0].monto)).toBe(25000.50);
    expect(after[0].adjuntos).toHaveLength(slug === 'teodoro' ? 0 : 1);
    expect(keys).toHaveLength(1);
    await register();
    await expect(dialog).toHaveCount(0);
    expect(new Set(keys).size).toBe(2);
    expect(await rows()).toHaveLength(2);
  });
}

test('si el envío con comprobante no llegó, conserva la clave y pide el archivo después de recargar', async ({ page }) => {
  await signIn(page);
  const keys: string[] = [];
  await page.route('**/api/teodoro', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) return route.abort('failed');
    await route.continue();
  });
  await page.goto('/teodoro');
  await button(page, 'Agregar movimiento').first().tap();
  const dialog = page.getByRole('dialog');
  await dialog.locator('#internal-detail').fill('Comprobante ' + Date.now());
  await dialog.locator('#internal-amount').fill('1.000,50');
  await dialog.locator('#internal-receipts').setInputFiles(bill);
  await button(dialog, 'Guardar movimiento').tap();
  await expect(button(dialog, 'Verificar envío pendiente')).toBeVisible();
  await page.reload();
  await button(page, 'Revisar movimiento pendiente').tap();
  await button(dialog, 'Verificar envío pendiente').tap();
  await expect(button(dialog, 'Reintentar envío')).toBeDisabled();
  await dialog.locator('#internal-receipts').setInputFiles(bill);
  await button(dialog, 'Reintentar envío').tap();
  await expect(dialog).toHaveCount(0);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

test('dos notas de crédito y una compensación parcial conservan saldo, destino y centavos al reintentar', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { api, contract, liq } = await setup(page);
  const path = '/liquidaciones/' + liq.id;
  const target = await api('/liquidaciones', 'POST', { contratoId: contract.id, periodo: '2026-12-01' });
  await api('/liquidaciones/' + target.id + '/confirmar', 'PATCH', { expectedVersion: target.version });
  await api('/pagos', 'POST', { liquidacionId: liq.id, contratoId: contract.id, monto: 100000, moneda: 'ARS', fechaPago: '2026-11-16', metodoPago: 'EFECTIVO' });
  await api(path + '/ajustes', 'POST', { tipo: 'CREDITO', concepto: 'Reintegro previo', motivo: 'Gastos a cargo del propietario', montoInquilino: 1750.50, destinoCredito: 'SALDO_A_FAVOR' });
  await page.goto(path);
  const adjustment = await openAdjustment(page);
  await adjustment.getByLabel('Concepto', { exact: true }).fill('Bonificación adicional');
  await adjustment.getByLabel('Inquilino', { exact: true }).pressSequentially('1.750,50');
  await adjustment.getByLabel('Motivo', { exact: true }).fill('Descuento de noviembre');
  await expect(adjustment).toContainText('ARS 1.750,50 a favor');
  await button(adjustment, 'Emitir ajuste').tap();
  await expect(adjustment).toHaveCount(0);
  const entries = await api(path);
  expect(entries.ajustes).toHaveLength(2);
  for (const note of entries.ajustes) expect(Number(note.creditoInquilino.montoOriginal)).toBe(1750.50);
  const keys: string[] = [];
  await page.route('**/api/liquidaciones/creditos-inquilino/*/aplicar', async route => {
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    if (keys.length === 1) return route.abort('failed');
    await route.fulfill({ response });
  });
  await button(page, 'Aplicar a otra liquidación').first().tap();
  const dialog = page.getByRole('dialog', { name: 'Aplicar saldo a favor' });
  await dialog.locator('select').selectOption(String(target.id));
  await dialog.getByLabel('Importe a compensar').fill('1.000,50');
  await expect(dialog).toContainText('Deuda después de compensar $98.999,50');
  await expect(dialog).toContainText('Saldo a favor restante $750,00');
  await button(dialog, 'Aplicar saldo').tap();
  await button(dialog, 'Verificar envío pendiente').tap();
  await expect(dialog).toHaveCount(0);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  const final = await api('/liquidaciones/' + target.id);
  expect(final.aplicacionesCredito).toHaveLength(1);
  expect(final.resumenMonedas[0].saldoInquilino).toBe(98999.50);
});
