import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import type { PersonalMovementCopy } from '../src/services/cajachica.service';

async function setup(page: Page, options: { permissions?: string[]; failFirst?: boolean; reversed?: boolean } = {}) {
    const user = { id: 1, email: 'copy@example.com', fullName: 'Administración', nombreCompleto: 'Administración', tipo: 'USUARIO', role: 'USUARIO', permissions: options.permissions || ['caja_chica.ver', 'teodoro.ver', 'teodoro.crear', 'daniel.ver', 'daniel.crear'], inmobiliaria: { id: 1, nombre: 'PropControl' } };
    await page.addInitScript(user => {
        localStorage.setItem('user', JSON.stringify(user));
        localStorage.setItem('loginTimestamp', String(Date.now()));
    }, user);
    const copies: PersonalMovementCopy[] = [];
    const source = { id: 17, concepto: 'Cobro de liquidación · Charcas 4168', tipo: 'INGRESO', fecha: '2026-11-12', fechaCreacion: '2026-11-12T15:00:00Z', monto: '100.25', moneda: 'USD', metodoPago: 'EFECTIVO', cuenta: 'CAJA', creadoPor: user, adjuntos: [], anuladoEn: null, reversion: options.reversed ? { id: 18 } : null };
    const mutations: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    const paged = (data: unknown[]) => ({ data, meta: { page: 1, limit: 20, total: data.length, totalPages: 1 } });
    let failed = false;
    await page.route('**/api/**', async route => {
        const request = route.request();
        const url = new URL(request.url());
        const path = url.pathname;
        let body: unknown = [];
        if (request.method() !== 'GET') mutations.push(path);
        if (path === '/api/auth/me') body = user;
        else if (path === '/api/cajachica') body = paged([{ ...source, copiasPersonales: copies }]);
        else if (path === '/api/cajachica/resumen') body = { totalesPorMoneda: { ARS: { balance: 0, balanceCaja: 0, balanceBanco: 0 }, USD: { balance: 100.25, balanceCaja: 100.25, balanceBanco: 0 } } };
        else if (path.includes('/duplicar/')) {
            if (options.failFirst && !failed) { failed = true; await route.fulfill({ status: 500, json: { message: 'No se pudo guardar. Reintentá.' } }); return; }
            const ambito = path.endsWith('/teodoro') ? 'TEODORO' : 'DANIEL';
            let copy = copies.find(row => row.ambito === ambito);
            const created = !copy;
            if (!copy) { copy = { id: ambito === 'TEODORO' ? 41 : 42, ambito, fecha: source.fecha, detalle: source.concepto, anuladoEn: null }; copies.push(copy); }
            body = { copia: copy, creada: created };
        } else if (path === '/api/teodoro' || path === '/api/daniel') {
            const records = copies.filter(copy => copy.ambito.toLowerCase() === path.split('/').at(-1)).map(copy => ({ ...copy,
                version: 1, tipo: 'INGRESO', moneda: 'USD', monto: source.monto, metodoPago: 'EFECTIVO', categoria: null, observaciones: null,
                fechaCreacion: source.fechaCreacion, creadoPor: user, adjuntos: [], movimientoCajaOrigenId: source.id, movimientoCajaOrigen: source
            }));
            body = { ...paged(records), periodo: url.searchParams.get('periodo'), resumen: [{ moneda: 'USD', ingresos: 100.25, gastos: 0, diferencia: 100.25 }] };
        } else if (path.endsWith('/opciones')) body = { categorias: [], mediosPago: [], cuentasPago: [], usuarios: [] };
        await route.fulfill({ json: body });
    });
    await page.goto('/cajachica?periodo=2026-11');
    return { mutations, errors, copies };
}

for (const width of [1366, 390]) test(`duplicar en carpetas conserva caja y permite consultar el origen (${width})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const { mutations, errors } = await setup(page);
    const open = page.getByRole('button', { name: 'Duplicar en…', exact: true }).filter({ visible: true });
    await open.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('100,25');
    await expect(dialog).toContainText('sin generar otro movimiento de caja');
    await expect(dialog.getByRole('button', { name: 'Duplicar en Teodoro', exact: true })).toBeInViewport();
    const axe = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
    expect(axe.violations).toEqual([]);
    await page.screenshot({ path: info.outputPath('duplicar-movimiento.png') });
    await dialog.getByRole('button', { name: 'Duplicar en Teodoro', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const teodoro = page.getByRole('link', { name: 'Duplicado en Teodoro · #41' }).filter({ visible: true });
    await expect(teodoro).toBeVisible();
    await expect(page.getByTestId('cash-header')).toContainText('100,25');
    await open.click();
    await expect(dialog.getByLabel('Carpeta de destino')).toHaveValue('DANIEL');
    await expect(dialog.getByRole('option', { name: 'Teodoro', exact: true })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Duplicar en Daniel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(open).toHaveCount(0);
    await page.reload();
    await expect(teodoro).toBeVisible();
    await expect(page.getByRole('link', { name: 'Duplicado en Daniel · #42' }).filter({ visible: true })).toBeVisible();
    await expect(open).toHaveCount(0);
    expect(await page.locator('html').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.screenshot({ path: info.outputPath('copias-creadas.png') });
    await teodoro.click();
    await expect(page.getByRole('heading', { name: 'Teodoro', exact: true })).toBeVisible();
    await expect(page.getByRole('searchbox')).toHaveValue('Cobro de liquidación · Charcas 4168');
    const origin = page.getByRole('link', { name: 'Origen: Gestión financiera · #17' }).filter({ visible: true });
    await expect(origin).toBeVisible();
    await origin.click();
    await expect(teodoro).toBeVisible();
    expect(mutations).toEqual(['/api/cajachica/17/duplicar/teodoro', '/api/cajachica/17/duplicar/daniel']);
    expect(errors).toEqual([]);
});

test('un fallo conserva el destino y permite reintentar sin perder el movimiento', async ({ page }) => {
    const { mutations, copies } = await setup(page, { failFirst: true });
    await page.getByRole('button', { name: 'Duplicar en…', exact: true }).filter({ visible: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Carpeta de destino').selectOption('DANIEL');
    await dialog.getByRole('button', { name: 'Duplicar en Daniel', exact: true }).click();
    await expect(dialog.getByRole('alert')).toContainText('Reintentá');
    await expect(dialog.getByLabel('Carpeta de destino')).toHaveValue('DANIEL');
    await dialog.getByRole('button', { name: 'Duplicar en Daniel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    expect(copies).toHaveLength(1);
    expect(mutations).toEqual(['/api/cajachica/17/duplicar/daniel', '/api/cajachica/17/duplicar/daniel']);
});

test('sólo ofrece destinos con permisos y oculta el botón en movimientos revertidos', async ({ page }) => {
    await setup(page, { permissions: ['caja_chica.ver', 'teodoro.ver', 'teodoro.crear'] });
    await page.getByRole('button', { name: 'Duplicar en…', exact: true }).filter({ visible: true }).click();
    await expect(page.getByRole('dialog').getByRole('option')).toHaveCount(1);
    await expect(page.getByRole('dialog').getByRole('option', { name: 'Teodoro', exact: true })).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancelar', exact: true }).click();
    await page.unrouteAll({ behavior: 'wait' });
    await setup(page, { reversed: true });
    await expect(page.getByRole('heading', { name: 'Gestión Financiera', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Duplicar en…', exact: true })).toHaveCount(0);
});

test('consultar caja y carpeta no habilita duplicar sin permiso de alta', async ({ page }) => {
    await setup(page, { permissions: ['caja_chica.ver', 'teodoro.ver', 'daniel.ver'] });
    await expect(page.getByRole('heading', { name: 'Gestión Financiera', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Duplicar en…', exact: true })).toHaveCount(0);
});
