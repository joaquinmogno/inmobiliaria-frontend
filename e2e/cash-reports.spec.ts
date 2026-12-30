import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { setupProductUI } from './fixtures/product-ui';

// Chromium completo permite comprobar la pestaña del visor PDF.
test.use({ channel: 'chromium' });

async function setup(page: Page, options: { failFirst?: boolean } = {}) {
    const { errors } = await setupProductUI(page, { readOnly: true });
    const reports: URL[] = [];
    let failed = false;
    await page.route('**/api/cajachica/reportes/**', async route => {
        const url = new URL(route.request().url());
        reports.push(url);
        if (options.failFirst && !failed) {
            failed = true;
            await route.fulfill({ status: 422, json: { message: 'Acotá los filtros para generar el reporte.' } });
            return;
        }
        const excel = url.pathname.endsWith('/excel');
        await route.fulfill({ headers: {
            'Content-Type': excel ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : 'application/pdf',
            'Content-Disposition': `attachment; filename="gestion-financiera-2026-12-14.${excel ? 'xlsx' : 'pdf'}"`
        }, body: excel ? Buffer.from('PK-test') : Buffer.from('%PDF-1.4\n%%EOF') });
    });
    return { errors, reports };
}

for (const width of [1366, 390]) test(`Excel, PDF e impresión respetan los filtros completos (${width})`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const { reports, errors } = await setup(page);
    await page.goto('/cajachica?periodo=2026-12&dia=14&tipo=INGRESO&cuenta=BANCO%3A17&estado=REVERSIONES&q=Servicio');
    if (width < 640) await page.getByRole('button', { name: 'Exportar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Excel', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Nuevo Movimiento', exact: true })).toHaveCount(0);
    for (const name of ['Excel', 'PDF']) {
        const ready = page.waitForEvent('download');
        await page.getByRole('button', { name, exact: true }).click();
        expect((await ready).suggestedFilename()).toBe(`gestion-financiera-2026-12-14.${name === 'Excel' ? 'xlsx' : 'pdf'}`);
    }
    const popupReady = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Imprimir PDF', exact: true }).click();
    const popup = await popupReady;
    await expect.poll(() => popup.url()).toMatch(/^blob:/);
    await popup.close();
    expect(reports).toHaveLength(3);
    for (const url of reports) {
        expect(Object.fromEntries(url.searchParams)).toEqual({ mes: '12', anio: '2026', dia: '14', tipo: 'INGRESO', estado: 'REVERSIONES', search: 'Servicio', cuentaBancariaId: '17' });
        expect(url.searchParams.has('page')).toBe(false);
        expect(url.searchParams.has('limit')).toBe(false);
    }
    await page.getByRole('button', { name: 'Imprimir PDF', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Imprimir PDF', exact: true })).toBeInViewport();
    expect(await page.locator('html').evaluate(element => element.scrollWidth <= element.clientWidth + 1)).toBe(true);
    const axe = await new AxeBuilder({ page }).include('[data-testid="cash-header"]').analyze();
    expect(axe.violations).toEqual([]);
    await page.screenshot({ path: info.outputPath('reportes-caja.png') });
    expect(errors).toEqual([]);
});

test('un error de reporte permite reintentar y conserva el filtro de tarjeta', async ({ page }) => {
    const { reports } = await setup(page, { failFirst: true });
    await page.goto('/cajachica?periodo=2026-12&dia=14&cuenta=TARJETA%3A20');
    await page.getByRole('button', { name: 'Excel', exact: true }).click();
    await expect(page.getByText('Acotá los filtros para generar el reporte.', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Excel', exact: true })).toBeEnabled();
    const ready = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Excel', exact: true }).click();
    await ready;
    expect(reports).toHaveLength(2);
    expect(reports.every(url => url.searchParams.get('tarjetaId') === '20' && url.searchParams.get('dia') === '14')).toBe(true);
    await expect(page).toHaveURL(/cuenta=TARJETA%3A20/);
});
