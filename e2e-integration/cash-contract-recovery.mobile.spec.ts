import { expect, test, type Page } from '@playwright/test';

const pdf = (name: string) => ({
  name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF')
});
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { INTEGRATION_ADMIN_EMAIL: email, INTEGRATION_ADMIN_PASSWORD: password } = process.env;
  if (!email || !password) throw new Error('Definí INTEGRATION_ADMIN_EMAIL e INTEGRATION_ADMIN_PASSWORD para la base de prueba.');
  await page.goto('/login');
  await page.getByPlaceholder('ejemplo@correo.com').fill(email);
  await page.getByPlaceholder('••••••••').fill(password);
  await page.getByRole('button', { name: /Ingresar a mi cuenta/i }).tap();
  await expect(page).toHaveURL(/\/home$/);
});

test('Caja verifica la respuesta perdida después de recargar y permite un nuevo ingreso idéntico', async ({ page }) => {
  const concept = 'Ingreso ' + Date.now();
  const keys: string[] = [];
  const register = async () => {
    await button(page, 'Nuevo Movimiento').tap();
    await page.locator('#cash-movement-concept').fill(concept);
    await page.locator('#cash-movement-amount').fill('32100,50');
    await page.locator('#cash-movement-amount').blur();
    await page.locator('#cash-movement-attachments').setInputFiles(pdf('pago.pdf'));
    await button(page, 'Guardar').tap();
    await button(page, 'Registrar').tap();
  };
  await page.route('**/api/cajachica', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    if (keys.length === 1) return route.abort('failed');
    await route.fulfill({ response });
  });
  const movements = async () => (await (await page.request.get('/api/cajachica', { params: { search: concept } })).json()).data;
  await page.goto('/cajachica');
  await register();
  const verify = button(page, 'Verificar envío pendiente');
  await expect(verify).toBeVisible();
  await expect(button(page, 'Nuevo Movimiento')).toBeDisabled();
  await page.reload();
  await verify.tap();
  await expect(verify).toHaveCount(0);
  expect(keys).toHaveLength(1);
  expect(keys[0]).toBeTruthy();
  const results = await movements();
  expect(results).toHaveLength(1);
  expect(results[0].adjuntos).toHaveLength(1);
  const recent = await (await page.request.get('/api/cajachica/operaciones-recientes')).json();
  expect(recent[0]).toMatchObject({ concepto: concept, monto: '32100.5' });
  expect(recent[0]).not.toHaveProperty('adjuntos');
  expect(recent[0]).not.toHaveProperty('clave');
  await register();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(new Set(keys).size).toBe(2);
  expect(await movements()).toHaveLength(2);
});

test('Caja conserva el envío si la conexión falla antes de llegar al servidor', async ({ page }) => {
  await page.goto('/cajachica');
  const keys: string[] = [];
  await page.route('**/api/cajachica', async route => {
    if (route.request().method() !== 'POST') return route.continue();
    keys.push(route.request().headers()['idempotency-key']);
    if (keys.length === 1) return route.abort('failed');
    await route.continue();
  });
  await button(page, 'Nuevo Movimiento').tap();
  const concept = 'Reenviar ' + Date.now();
  await page.locator('#cash-movement-concept').fill(concept);
  await page.locator('#cash-movement-amount').fill('220,20');
  await page.locator('#cash-movement-amount').blur();
  await button(page, 'Guardar').tap();
  await button(page, 'Registrar').tap();
  await button(page, 'Verificar envío pendiente').tap();
  await expect(page.locator('#cash-movement-concept')).toHaveValue(concept);
  await button(page, 'Guardar').tap();
  await button(page, 'Registrar').tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(button(page, 'Verificar envío pendiente')).toHaveCount(0);
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
});

test('cierre móvil acepta miles, centavos, negativos y cero, y exige justificar diferencias', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/cajachica?periodo=2022-03');
  await page.locator('#cash-closing-title').tap();
  const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Caja ARS' }) });
  await card.getByRole('button', { name: 'Cerrar', exact: true }).tap();
  const dialog = page.getByRole('dialog', { name: 'Cerrar Caja ARS' });
  const field = dialog.getByLabel('Saldo contado o declarado');
  const accept = button(page, 'Confirmar cierre');
  await expect(field).toHaveAttribute('inputmode', 'decimal');
  for (const invalid of ['', '1,234', '1.23.4', '100.000.000']) {
    await field.fill(invalid);
    await expect(accept).toBeDisabled();
  }
  await field.fill('0');
  await expect(accept).toBeEnabled();
  for (const [value, expected] of [['1.000', '$1.000,00'], ['-1.000,50', '-$1.000,50'], ['1.000,50', '$1.000,50']]) {
    await field.fill(value);
    await expect(dialog.locator('#closing-preview')).toContainText('Importe declarado ' + expected);
    await expect(accept).toBeDisabled();
  }
  await button(page, 'Cambiar signo del saldo').tap();
  await expect(field).toHaveValue('-1.000,50');
  await button(page, 'Cambiar signo del saldo').tap();
  await dialog.getByLabel('Motivo de la diferencia').fill('Recuento de prueba');
  expect(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  const closing = page.waitForResponse(r => r.url().endsWith('/api/cajachica/cierres') && r.request().method() === 'POST');
  await accept.tap();
  const response = await closing;
  expect(response.ok(), await response.text()).toBe(true);
  expect(response.request().postDataJSON()).toMatchObject({ saldoDeclarado: 1000.50, periodo: '2022-03-01', moneda: 'ARS', cuenta: 'CAJA' });
  await expect(card.getByText('Cerrado', { exact: true })).toBeVisible();
  await card.getByRole('button', { name: 'Reabrir', exact: true }).tap();
  await page.getByLabel('Motivo de la reapertura').fill('Final de prueba de cierre');
  await button(page, 'Confirmar reapertura').tap();
  await expect(card.getByText('Reabierto', { exact: true })).toBeVisible();
});

for (const failAt of [1, 3]) {
  test('contrato recupera sólo documentos pendientes al interrumpir el archivo ' + failAt, async ({ page }) => {
    const address = 'Avenida Prueba ' + Date.now();
    const files = ['uno.pdf', 'dos.pdf', 'tres.pdf'].map(pdf);
    let creates = 0;
    const attempts: string[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && request.url().endsWith('/api/contratos')) creates++;
    });
    await page.route('**/api/contratos/*/adjuntos', async route => {
      if (route.request().method() !== 'POST') return route.continue();
      attempts.push(route.request().headers()['idempotency-key']);
      if (attempts.length !== failAt) return route.continue();
      if (failAt === 3) expect((await route.fetch()).status()).toBe(201);
      await route.abort('failed');
    });
    await page.goto('/contratos');
    await button(page, 'Nuevo contrato').tap();
    for (const [id, value] of Object.entries({
      'contract-property-address': address, 'owner-0-name': 'Propietaria de prueba', 'tenant-0-name': 'Inquilina de prueba',
      'contract-rent-amount': '850000,25', 'contract-management-fee-rate': '5',
      'contract-start-date': '2026-12-01', 'contract-end-date': '2028-11-30', 'contract-initial-fee': '3000,50'
    })) {
      if (id === 'contract-rent-amount') await button(page, 'Siguiente · Condiciones').tap();
      if (id === 'contract-initial-fee') await page.locator('summary').filter({ hasText: 'Honorario inicial' }).tap();
      await page.locator('#' + id).fill(value);
      await page.locator('#' + id).blur();
    }
    await page.getByRole('button', { name: /^Método de pago del honorario inicial/ }).tap();
    await page.getByRole('option', { name: 'Efectivo', exact: true }).tap();
    await button(page, 'El contrato tiene actualización programada').tap();
    await button(page, 'Siguiente · Archivos').tap();
    await page.locator('#contract-additional-files').setInputFiles(files);
    await button(page, 'Siguiente · Revisar').tap();
    await expect(page.getByRole('region', { name: 'Revisión del contrato' })).toContainText(address);
    const saved = page.waitForResponse(r => r.url().endsWith('/api/contratos') && r.request().method() === 'POST');
    await button(page, 'Guardar contrato').tap();
    const contract = await (await saved).json();
    const retry = button(page, 'Reintentar archivos pendientes');
    await expect(retry).toBeEnabled();
    await expect(button(page, 'Guardar contrato')).toHaveCount(0);
    await expect(page.getByText('Contrato #' + contract.id + ' guardado', { exact: false })).toBeVisible();
    if (failAt === 1) {
      await page.reload();
      await expect(retry).toBeDisabled();
      await page.locator('input[id^="resume-"]').setInputFiles(files);
    }
    await retry.tap();
    await expect(page.getByText('Contrato #' + contract.id + ' guardado', { exact: false })).toHaveCount(0);
    expect(creates).toBe(1);
    expect(attempts).toHaveLength(4);
    expect(attempts[failAt - 1]).toBe(attempts[failAt]);
    expect(new Set(attempts).size).toBe(3);
    const list = await (await page.request.get('/api/contratos', { params: { search: address } })).json();
    expect(list.meta.total).toBe(1);
    const detail = await (await page.request.get('/api/contratos/' + contract.id)).json();
    expect(detail.adjuntos.map((item: { nombreArchivo: string }) => item.nombreArchivo).sort()).toEqual(['dos.pdf', 'tres.pdf', 'uno.pdf']);
    const movements = await (await page.request.get('/api/cajachica', { params: { search: address } })).json();
    expect(movements.data.filter((item: { contratoId: number }) => item.contratoId === contract.id)).toHaveLength(1);
  });
}

test('borrador automático y foto guardada se recuperan después de recargar a 320 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto('/contratos');
  await button(page, 'Nuevo contrato').tap();
  const address = 'Borrador móvil ' + Date.now();
  const dialog = page.getByRole('dialog');
  const created = page.waitForResponse(response => response.url().endsWith('/api/contratos/borradores') && response.request().method() === 'POST');
  await dialog.locator('#contract-property-address').fill(address);
  const response = await created;
  expect(response.ok()).toBe(true);
  const draft = await response.json();
  expect(draft.datos.form.address).toBe(address);
  await button(page, 'Siguiente · Condiciones').tap();
  await dialog.locator('#contract-rent-amount').fill('385000,75');
  await button(page, 'Siguiente · Archivos').tap();
  await dialog.locator('input[capture="environment"]').setInputFiles({
    name: 'foto.png', mimeType: 'image/png',
    buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aV0sAAAAASUVORK5CYII=', 'base64')
  });
  await dialog.locator('#contract-main-file').setInputFiles(pdf('respaldo.pdf'));
  await button(page, 'Guardar borrador').tap();
  await expect(dialog.getByLabel('Documentos guardados en el borrador')).toContainText('foto.png');
  await page.reload();
  await page.getByRole('button', { name: /^Borradores/ }).tap();
  await page.getByRole('button', { name: 'Continuar', exact: true }).first().tap();
  await expect(dialog.locator('#contract-property-address')).toHaveValue(address);
  await button(page, 'Paso 4 · Revisar').tap();
  await expect(dialog.getByRole('region', { name: 'Revisión del contrato' })).toContainText('385.000,75');
  await expect(dialog.getByText('Documentos (2)', { exact: true })).toBeVisible();
  const result = await (await page.request.get('/api/contratos/borradores/' + draft.id)).json();
  expect(result.datos.form.montoAlquiler).toBe('385000.75');
  expect(result.adjuntos).toHaveLength(2);
});
