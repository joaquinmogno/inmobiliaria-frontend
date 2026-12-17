import { expect, test, type Page } from '@playwright/test';
import { admin, fixture } from './fixtures/liquidation-currency';
import type { RentAccount } from '../src/services/pagos.service';

async function setup(page: Page, options: { review?: boolean; readOnly?: boolean; currency?: 'ARS' | 'USD'; failRead?: boolean } = {}) {
    const currency = options.currency || 'ARS';
    const data = fixture(currency, currency === 'USD');
    const liquidation = data.liquidation;
    liquidation.estadoCobroInquilino = 'PENDIENTE';
    liquidation.pagos = [];
    liquidation.contrato.requiereActualizacion = true;
    Object.assign(liquidation.contrato, { fechaProximaActualizacion: '2027-01-01' });
    liquidation.resumenMonedas.forEach(s => { s.cobradoInquilino = 0; s.saldoInquilino = s.netoACobrar; });
    const part = { tipo: 'PAGO' as const, id: 1, fecha: '2026-09-20', descripcion: 'Cobro del inquilino', monto: 900, maximoAlquiler: 900, alquiler: options.review ? null : 900, anulado: false };
    const account: RentAccount = {
        contratoId: 1, liquidacionId: 10, periodo: '2026-10-01', moneda: currency, huella: 'a'.repeat(64), revisar: Boolean(options.review),
        deudaAnterior: options.review ? null : 100, saldoMes: options.review ? null : 1000, totalPendiente: options.review ? null : 1100, borrador: false,
        periodos: [
            { id: 9, version: 1, periodo: '2026-09-01', moneda: currency, estado: 'CONFIRMADA', vencimiento: '2026-09-10', alquiler: 1000, anticipo: 0, cobrado: part.alquiler, credito: 0, saldo: options.review ? null : 100, revisar: Boolean(options.review), canceladoEn: null, partidas: [part] },
            { id: 10, version: 3, periodo: '2026-10-01', moneda: currency, estado: 'CONFIRMADA', vencimiento: '2026-10-10', alquiler: 1000, anticipo: 0, cobrado: 0, credito: 0, saldo: 1000, revisar: false, canceladoEn: null, partidas: [] }
        ]
    };
    const user = options.readOnly ? { ...admin, tipo: 'USUARIO', role: 'USUARIO', permissions: ['liquidaciones.ver'] } : admin;
    const writes: Array<{ path: string; body: Record<string, unknown>; key?: string }> = [];
    const faults = { readError: Boolean(options.failRead) };
    await page.clock.setFixedTime(new Date('2026-12-17T15:00:00Z'));
    await page.addInitScript(value => { localStorage.setItem('user', JSON.stringify(value)); localStorage.setItem('loginTimestamp', String(Date.now())); }, user);
    await page.route('**/api/**', async route => {
        const req = route.request(); const path = new URL(req.url()).pathname;
        let body: unknown = [];
        if (req.method() !== 'GET') writes.push({ path, body: req.postDataJSON(), key: req.headers()['idempotency-key'] });
        if (path.endsWith('/auth/me')) body = user;
        else if (path === '/api/liquidaciones/10') body = liquidation;
        else if (path === '/api/pagos/cuenta-alquiler/10') {
            if (faults.readError) { await route.fulfill({ status: 500, json: { message: 'No se pudo consultar la deuda de alquiler' } }); return; }
            body = account;
        } else if (path.endsWith('/cuenta-alquiler/9/imputaciones')) {
            expect(req.postDataJSON().partidas).toEqual([{ tipo: 'PAGO', id: 1, montoAlquiler: 900 }]);
            Object.assign(account, { revisar: false, deudaAnterior: 100, saldoMes: 1000, totalPendiente: 1100 });
            Object.assign(account.periodos[0], { revisar: false, saldo: 100, cobrado: 900, version: 2 }); part.alquiler = 900; body = account;
        } else if (path === '/api/pagos' && req.method() === 'POST') {
            const amount = req.postDataJSON().monto as number;
            let remaining = amount;
            const distribution = account.periodos.flatMap(p => {
                const allocated = Math.min(remaining, p.saldo || 0); remaining -= allocated;
                if (!allocated) return [];
                p.saldo = (p.saldo || 0) - allocated; p.cobrado = (p.cobrado || 0) + allocated; p.version++;
                if (!p.saldo) p.canceladoEn = '2026-12-17';
                return [{ pagoId: p.id + 100, liquidacionId: p.id, periodo: p.periodo, monto: allocated }];
            });
            account.huella = 'b'.repeat(64); account.deudaAnterior = account.periodos[0].saldo; account.saldoMes = account.periodos[1].saldo; account.totalPendiente = (account.totalPendiente || 0) - amount;
            liquidation.version++; liquidation.resumenMonedas[0].cobradoInquilino = account.periodos[1].cobrado || 0;
            body = { pagos: [], montoSobrante: 0, distribucion: distribution };
        } else if (path.includes('/pagos/deuda/contrato/')) body = { totalDeuda: 100, moneda: currency, porMoneda: [{ moneda: currency, monto: 100 }], detalle: [] };
        else if (path.includes('/liquidaciones/contrato/')) body = data.timeline;
        await route.fulfill({ json: body });
    });
    await page.goto('/liquidaciones/10');
    await expect(page.getByRole('heading', { name: /Resumen de liquidación/ })).toBeVisible();
    return { writes, account, faults };
}

for (const width of [1366, 390]) test(`abona a varios meses desde la liquidación actual sin mezclar conceptos (${width}px)`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = []; page.on('pageerror', e => errors.push(e.message));
    const state = await setup(page);
    const panel = page.getByTestId('rent-account');
    await expect(panel).toContainText('$1.100,00');
    await expect(page.getByTestId('liquidation-contract-dates')).toContainText('Actualiza el mes que viene');
    await panel.getByRole('button', { name: 'Registrar abono de alquiler', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Monto Entregado').fill('900');
    const preview = dialog.getByLabel('Distribución del abono de alquiler');
    await expect(preview).toContainText('septiembre de 2026'); await expect(preview).toContainText('$100,00');
    await expect(preview).toContainText('octubre de 2026'); await expect(preview).toContainText('$800,00');
    await page.screenshot({ path: info.outputPath(`reparto-${width}.png`), animations: 'disabled' });
    await dialog.getByRole('button', { name: 'Confirmar Ingreso de Pago' }).click();
    await expect(dialog).not.toBeVisible();
    await expect(panel).toContainText('Abono registrado'); await expect(panel).toContainText('$200,00');
    await expect(page.getByTestId('rent-collected')).toContainText('$800');
    expect(state.writes[0].body).toMatchObject({ monto: 900, aplicacion: 'ALQUILER_ACUMULADO', hastaLiquidacionId: 10, moneda: 'ARS' });
    expect(state.writes[0].body).not.toHaveProperty('liquidacionId'); expect(state.writes[0].key).toBeTruthy();
    await panel.locator('summary').click(); await expect(panel).toContainText('Saldado el 17/12/2026');
    await panel.scrollIntoViewIfNeeded(); await page.screenshot({ path: info.outputPath(`cuenta-${width}.png`) });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
});

test('permite discriminar pagos anteriores sin generar otro ingreso', async ({ page }) => {
    const { writes } = await setup(page, { review: true });
    const panel = page.getByTestId('rent-account');
    await expect(panel).toContainText('Por discriminar');
    await expect(panel.getByRole('button', { name: 'Registrar abono de alquiler' })).toHaveCount(0);
    await panel.getByRole('button', { name: 'Revisar imputaciones', exact: true }).click();
    await panel.getByLabel('Alquiler de pago 1').fill('900');
    await panel.getByLabel('Motivo de la imputación').fill('Este cobro correspondía al alquiler');
    await panel.getByRole('button', { name: 'Guardar imputaciones' }).click();
    await expect(panel.getByRole('button', { name: 'Registrar abono de alquiler' })).toBeVisible();
    expect(writes).toHaveLength(1); expect(writes[0].path).toContain('/imputaciones'); expect(writes[0].key).toBeTruthy();
});

test('alquiler en dólares conserva separadas las expensas en pesos', async ({ page }) => {
    await setup(page, { currency: 'USD' });
    const panel = page.getByTestId('rent-account');
    await expect(panel).toContainText('US$1.100,00'); await expect(panel).not.toContainText('135.760');
    await expect(page.getByTestId('liquidation-document')).toContainText('$135.760');
    await panel.getByRole('button', { name: 'Registrar abono de alquiler' }).click();
    await expect(page.getByRole('dialog')).toContainText('US$1.100');
    await expect(page.getByRole('dialog').getByLabel('Moneda del cobro')).toHaveCount(0);
});

test('la consulta sin permisos de cobro conserva el detalle sin acciones de escritura', async ({ page }) => {
    await setup(page, { readOnly: true }); const panel = page.getByTestId('rent-account');
    await expect(panel).toContainText('$1.100,00');
    await expect(panel.getByRole('button', { name: /Registrar|Revisar|Anular/ })).toHaveCount(0);
});

test('un error de consulta permite reintentar sin salir de la liquidación', async ({ page }) => {
    const { faults } = await setup(page, { failRead: true });
    await expect(page.getByRole('alert').filter({ hasText: 'No se pudo consultar la deuda de alquiler' })).toBeVisible();
    faults.readError = false;
    await page.getByRole('button', { name: 'Reintentar consulta de alquiler' }).click();
    await expect(page.getByTestId('rent-account')).toContainText('$1.100,00');
    await expect(page).toHaveURL(/liquidaciones\/10/);
});
