import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { setupProductUI } from './fixtures/product-ui';

async function setup(page: Page) {
    const { errors } = await setupProductUI(page);
    const queries: URLSearchParams[] = [];
    const summaries: URLSearchParams[] = [];
    await page.route('**/api/cajachica/resumen?*', async route => {
        summaries.push(new URL(route.request().url()).searchParams);
        await route.fallback();
    });
    await page.route('**/api/cajachica{,?*}', async route => {
        const params = new URL(route.request().url()).searchParams;
        queries.push(params);
        const day = params.get('dia');
        const currentPage = Number(params.get('page'));
        const month = params.get('mes')!.padStart(2, '0');
        const data = day === '16' ? [] : [{
            id: currentPage, concepto: day ? `Cobro del día ${day}` : `Movimientos del mes · página ${currentPage}`,
            tipo: 'INGRESO', fecha: `${params.get('anio')}-${month}-${(day || '14').padStart(2, '0')}`,
            monto: '100.25', moneda: 'ARS', cuenta: 'CAJA', metodoPago: 'EFECTIVO', adjuntos: []
        }];
        await route.fulfill({ json: {
            data, meta: { page: currentPage, limit: 20, total: day ? data.length : 25, totalPages: day ? data.length : 2 }
        } });
    });
    return { errors, queries, summaries };
}

async function select(page: Page, label: string, option: string) {
    await page.getByRole('button', { name: new RegExp(`^${label}:`) }).click();
    await page.getByRole('option', { name: option, exact: true }).click();
}

for (const width of [1366, 390]) test(`filtrar por día conserva filtros y permite volver al mes (${width})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const { errors, queries, summaries } = await setup(page);
    await page.goto('/cajachica?periodo=2026-12&tipo=INGRESO&cuenta=CAJA&q=Cobro');
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await expect(page.getByText('Pág 2 de 2 · 25 registros')).toBeVisible();
    await page.getByRole('button', { name: /^Filtros/ }).click();
    await select(page, 'Día', 'Día 14');
    await expect(page).toHaveURL(/dia=14/);
    await expect(page.getByText('Cobro del día 14', { exact: true }).filter({ visible: true })).toBeVisible();
    await expect.poll(() => Object.fromEntries(queries.at(-1)!)).toMatchObject({ dia: '14', mes: '12', anio: '2026', page: '1', tipo: 'INGRESO', cuenta: 'CAJA', search: 'Cobro' });
    expect(summaries.every(params => !params.has('dia'))).toBe(true);
    const axe = await new AxeBuilder({ page }).include('[aria-label="Filtros del listado"]').analyze();
    expect(axe.violations).toEqual([]);
    expect(await page.locator('html').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    await page.getByRole('button', { name: /^Día:/ }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('filtro-dia.png') });
    await page.reload();
    await expect.poll(() => queries.at(-1)?.get('dia')).toBe('14');
    await expect(page.getByText('Cobro del día 14', { exact: true }).filter({ visible: true })).toBeVisible();
    await page.getByRole('button', { name: 'Quitar filtro Día: 14/12/2026', exact: true }).click();
    await expect.poll(() => queries.at(-1)?.has('dia')).toBe(false);
    await expect(page).not.toHaveURL(/dia=/);
    await expect(page).toHaveURL(/periodo=2026-12/);
    await expect.poll(() => Object.fromEntries(queries.at(-1)!)).toMatchObject({ page: '1', tipo: 'INGRESO', cuenta: 'CAJA', search: 'Cobro' });
    expect(errors).toEqual([]);
});

test('el cambio de mes o año limpia el día y ofrece sólo días válidos', async ({ page }) => {
    const { queries } = await setup(page);
    await page.goto('/cajachica?periodo=2026-12&dia=31');
    await page.getByRole('button', { name: /^Filtros/ }).click();
    await expect(page.getByRole('button', { name: 'Día: Día 31', exact: true })).toBeVisible();
    await select(page, 'Mes', 'Feb');
    await expect(page.getByRole('button', { name: 'Día: Todos los días', exact: true })).toBeVisible();
    await expect.poll(() => queries.at(-1)?.has('dia')).toBe(false);
    await page.getByRole('button', { name: /^Día:/ }).click();
    await expect(page.getByRole('option', { name: 'Día 28', exact: true })).toBeVisible();
    await expect(page.getByRole('option', { name: 'Día 29', exact: true })).toHaveCount(0);
    await expect(page.getByRole('option', { name: 'Día 31', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await select(page, 'Año', '2024');
    await select(page, 'Día', 'Día 29');
    await expect.poll(() => Object.fromEntries(queries.at(-1)!)).toMatchObject({ dia: '29', mes: '2', anio: '2024' });
    await select(page, 'Año', '2025');
    await expect(page.getByRole('button', { name: 'Día: Todos los días', exact: true })).toBeVisible();
    await expect.poll(() => queries.at(-1)?.has('dia')).toBe(false);
});

test('día sin movimientos se puede limpiar y una URL con día imposible vuelve al mes', async ({ page }) => {
    const { queries } = await setup(page);
    await page.goto('/cajachica?periodo=2026-12&dia=16');
    await expect(page.getByText('No hay resultados con estos filtros').filter({ visible: true })).toBeVisible();
    await expect(page.getByText('Día: 16/12/2026 · Todos los estados', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /^Filtros/ }).click();
    await page.getByRole('button', { name: 'Limpiar todo', exact: true }).filter({ visible: true }).click();
    await expect(page).not.toHaveURL(/dia=/);
    await expect.poll(() => queries.at(-1)?.has('dia')).toBe(false);
    await page.goto('/cajachica?periodo=2026-02&dia=31');
    await expect(page).not.toHaveURL(/dia=/);
    await expect.poll(() => Object.fromEntries(queries.at(-1)!)).toMatchObject({ mes: '2', anio: '2026' });
    expect(queries.at(-1)?.has('dia')).toBe(false);
});
