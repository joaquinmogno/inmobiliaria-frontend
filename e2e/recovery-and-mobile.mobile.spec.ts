import { expect, test, type Page } from '@playwright/test';
import { setupProductUI } from './fixtures/product-ui';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const closing = {
    id: 1, cuenta: 'CAJA', moneda: 'ARS', periodo: '2026-01-01', estado: 'CERRADO', version: 1,
    cerradoEn: '2026-02-02T12:00:00Z', cerradoPor: { nombreCompleto: 'Operador' },
    saldoDeclarado: 150, diferencia: 0, eventos: []
};

test('cierres en consulta, 503, respuesta inválida y conflicto de reapertura', async ({ page }) => {
    await setupProductUI(page);
    let reads = 0;
    let release!: () => void;
    const delayed = new Promise<void>(resolve => { release = resolve; });
    await page.route('**/api/cajachica/cierres', async route => {
        reads++;
        if (reads === 1) {
            await delayed;
            return route.fulfill({ status: 503, json: {} });
        }
        if (reads === 2) return route.fulfill({ json: [{ ...closing, estado: 'DESCONOCIDO' }] });
        await route.fulfill({ json: [{ ...closing, version: reads === 3 ? 1 : 3 }] });
    });
    await page.route('**/api/cajachica/cierres/1/reabrir', route => {
        expect(route.request().postDataJSON()).toEqual({ version: 1, motivo: 'Control de versión' });
        return route.fulfill({ status: 409, json: { code: 'CASH_CLOSING_CHANGED' } });
    });
    await page.route('**/api/cajachica/resumen?*', route => route.fulfill({ json: {
        saldoAlCierre: { ARS: { cuentas: { CAJA: { saldo: 150 } } } }
    } }));
    await page.goto('/cajachica?periodo=2026-01');
    const toggle = page.locator('summary').filter({ hasText: 'Cierres por cuenta' });
    await toggle.tap();
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const card = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Caja ARS' }) });
    await expect(card).toContainText('Consultando');
    await expect(card).not.toContainText(/Abierto|Operable/);
    await expect(card.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
    release();
    for (let i = 0; i < 2; i++) {
        await expect(card).toContainText('Estado no disponible');
        await expect(card).not.toContainText(/Abierto|Operable/);
        await expect(card.getByRole('button', { name: 'Cerrar' })).toBeDisabled();
        await button(page, 'Reintentar cierres').tap();
        await expect.poll(() => reads).toBe(i + 2);
    }
    await expect(card).toContainText('Bloqueado');
    await card.getByRole('button', { name: 'Reabrir' }).tap();
    await expect(button(page, 'Confirmar reapertura')).toBeDisabled();
    await page.getByLabel('Motivo de la reapertura').fill('Control de versión');
    await button(page, 'Confirmar reapertura').tap();
    await expect(card).toContainText('V3');
    await expect(card).not.toContainText('Operable');
});

test('el teclado deja espacio para corregir y los errores abren el grupo de condiciones', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await setupProductUI(page);
    await page.route(/\/api\/contratos\/borradores(\/\d+)?$/, route => {
        if (route.request().method() === 'GET') return route.fulfill({ json: [] });
        const { datos, version } = route.request().postDataJSON();
        return route.fulfill({ json: {
            id: 17, datos, version: (version ?? 0) + 1, adjuntos: [], fechaActualizacion: new Date().toISOString(),
            resumen: { direccion: 'Dirección de prueba', propietario: 'Titular', inquilino: 'Inquilina' }
        } });
    });
    await page.goto('/contratos');
    await button(page, 'Nuevo contrato').tap();
    await page.locator('#contract-property-address').fill('Dirección de prueba');
    await page.locator('#owner-0-name').fill('Titular');
    await page.locator('#tenant-0-name').fill('Inquilina');
    await button(page, 'Paso 2 · Condiciones').tap();
    const form = page.locator('#contract-form');
    const size = await form.evaluate(el => ({ height: el.scrollHeight, visible: el.clientHeight }));
    expect(size.height / size.visible).toBeLessThan(5);
    await page.locator('#contract-rent-amount').fill('120000');
    await page.locator('#contract-start-date').fill('2026-01-01');
    await page.locator('#contract-end-date').fill('2026-12-31');
    await button(page, 'El contrato tiene actualización programada').tap();
    const fee = form.locator('summary').filter({ hasText: 'Honorario inicial' });
    await fee.tap();
    const input = page.locator('#contract-initial-fee');
    await input.tap();
    await input.fill('5000');
    await expect(input).toBeFocused();
    await expect(input).toBeInViewport({ ratio: 0.95 });
    await page.setViewportSize({ width: 320, height: 360 });
    await expect(page.locator('[data-contract-panel]')).toHaveAttribute('data-compact', '');
    await expect.poll(() => form.evaluate(el => el.clientHeight)).toBeGreaterThan(175);
    await expect(input).toBeInViewport({ ratio: 0.95 });
    await input.blur();
    await page.setViewportSize({ width: 320, height: 640 });
    await fee.tap();
    await expect(input).toBeHidden();
    await button(page, 'Paso 4 · Revisar').tap();
    await button(page, 'Guardar contrato').tap();
    await expect(input).toBeVisible();
    const method = page.locator('#contract-initial-fee-method');
    await expect(method).toBeFocused();
    await expect(method).toHaveAttribute('aria-describedby', 'contract-initial-fee-method-error');
    expect(await form.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await method.tap();
    await page.getByRole('option', { name: /efectivo/i }).tap();
    await expect(method).not.toHaveAttribute('aria-invalid', 'true');
});

test('un rol de consulta puede revisar cierres sin crear ni reabrir movimientos', async ({ page }) => {
    await setupProductUI(page, { readOnly: true });
    await page.route('**/api/cajachica/cierres', route => route.fulfill({ json: [closing] }));
    await page.goto('/cajachica?periodo=2026-01');
    await page.locator('#cash-closing-title').tap();
    await expect(page.getByText('Bloqueado', { exact: true })).toBeVisible();
    for (const name of ['Nuevo Movimiento', 'Transferir entre cuentas', 'Cerrar', 'Reabrir']) {
        await expect(button(page, name)).toHaveCount(0);
    }
});

test('una respuesta de cierres tardía no habilita el mes actual ni permite cerrar con importe inválido', async ({ page }) => {
    await setupProductUI(page);
    let release!: () => void;
    const delayed = new Promise<void>(resolve => { release = resolve; });
    let reads = 0;
    await page.route('**/api/cajachica/cierres', async route => {
        if (++reads === 1) {
            await delayed;
            return route.fulfill({ json: [] });
        }
        await route.fulfill({ json: [closing] });
    });
    await page.route('**/api/cajachica/resumen?*', route => route.fulfill({ json: {
        saldoAlCierre: { USD: { cuentas: { CAJA: { saldo: 'inválido' } } } }
    } }));
    await page.goto('/cajachica?periodo=2026-02');
    await page.locator('#cash-closing-title').tap();
    const card = (moneda: string) => page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Caja ' + moneda }) });
    await expect(card('ARS')).toContainText('Consultando');
    await expect.poll(() => reads).toBe(1);
    await page.getByRole('button', { name: /^Mes:/ }).tap();
    await page.getByRole('option', { name: 'Ene', exact: true }).tap();
    await expect(card('ARS')).toContainText('Bloqueado');
    const finished = page.waitForEvent('requestfinished', request => request.url().endsWith('/cajachica/cierres'));
    release();
    await finished;
    await expect(card('ARS')).toContainText('Bloqueado');
    await expect(card('ARS')).not.toContainText('Operable');
    await expect(card('USD').getByRole('button', { name: 'Cerrar' })).toBeDisabled();
    await expect(card('USD')).not.toContainText('NaN');
});

test('una página HTML del proxy no confirma un movimiento y la verificación recupera la clave tras recargar', async ({ page }) => {
    await setupProductUI(page);
    let originalKey: string | undefined;
    let writes = 0;
    await page.route('**/api/cajachica', route => {
        if (route.request().method() !== 'POST') return route.fallback();
        writes++;
        originalKey = route.request().headers()['idempotency-key'];
        return route.fulfill({ status: 200, contentType: 'text/html', body: '<p>Reiniciando</p>' });
    });
    await page.route('**/api/cajachica/operacion?*', route => {
        expect(route.request().headers()['idempotency-key']).toBe(originalKey);
        return route.fulfill({ json: { registrada: true } });
    });
    await page.goto('/cajachica');
    await button(page, 'Nuevo Movimiento').tap();
    await page.locator('#cash-movement-concept').fill('Verificar respuesta');
    await page.locator('#cash-movement-amount').fill('500,30');
    await button(page, 'Guardar').tap();
    await button(page, 'Registrar').tap();
    await expect(button(page, 'Verificar envío pendiente')).toBeVisible();
    expect(originalKey).toBeTruthy();
    await page.reload();
    await expect(button(page, 'Nuevo Movimiento')).toBeDisabled();
    await button(page, 'Verificar envío pendiente').tap();
    await expect(button(page, 'Nuevo Movimiento')).toBeEnabled();
    expect(writes).toBe(1);
});
