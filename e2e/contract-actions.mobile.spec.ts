import { expect, test } from '@playwright/test';
import { setupProductUI } from './fixtures/product-ui';

test('la rescisión muestra importes opcionales, abre el grupo con errores y conserva los centavos', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await setupProductUI(page);
    await page.route('**/api/contratos/7/rescision/preparacion', route => route.fulfill({ json: {
        contrato: {
            id: 7, version: 2, direccion: 'Cabildo 1532', moneda: 'USD',
            fechaInicio: '2024-11-11', fechaFin: '2026-10-28', fechaEntregaLlaves: '2026-10-28',
            propietarios: [{ nombre: 'Propietaria' }], inquilinos: [{ nombre: 'Inquilino' }]
        },
        saldosRegistrados: {
            cobrosPendientesInquilino: [], cobrosPendientesPropietario: [], pagosPendientesPropietario: [],
            cuotasPendientes: 0, saldosAFavorInquilino: []
        },
        liquidaciones: [], actas: [], copiasFirmadas: [], copiasLlavesFirmadas: [],
        actasLlaves: [{ id: 1, version: 1, datos: { entrega: {
            cantidadLlaves: 3, estadoInmueble: 'Bueno', fechaEntregaLlaves: '2026-10-28'
        } } }]
    } }));
    await page.goto('/contratos/7/rescision');
    const link = page.getByRole('link', { name: /← Contratos/ });
    await expect(link).toBeVisible();
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.locator('main')).toContainText('28/10/2026');
    const toggle = page.locator('summary').filter({ hasText: 'Importes acordados' });
    const deposit = page.getByLabel('Depósito retenido');
    await expect(deposit).toBeHidden();
    await toggle.tap();
    await deposit.fill('1.000,50');
    await deposit.blur();
    await toggle.tap();
    const preview = page.getByRole('button', { name: 'Revisar vista previa' });
    await preview.tap();
    await expect(page.locator('#motivo')).toBeFocused();
    await page.locator('#motivo').fill('Terminó el plazo acordado');
    await preview.tap();
    await expect(page.locator('#motivoRetencion')).toBeFocused();
    await expect(page.locator('#motivoRetencion')).toHaveAttribute('aria-invalid', 'true');
    await expect(deposit).toHaveValue('1.000,50');
    await page.locator('#motivoRetencion').fill('Reparación acordada');
    await preview.tap();
    await expect(page.locator('#serviciosSaldadosConfirmados')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('una respuesta inválida de alertas no interrumpe la navegación ni indica que hay cero alertas', async ({ page }) => {
    await setupProductUI(page);
    await page.route('**/api/alertas-operativas', route => route.fulfill({ contentType: 'text/html', body: '<p>Sin servicio</p>' }));
    await page.goto('/contratos');
    await page.getByRole('button', { name: 'Alertas operativas sin actualizar' }).tap();
    await expect(page.getByText('No se pudieron actualizar las alertas.')).toBeVisible();
    await expect(page.getByText('No hay alertas activas.')).toHaveCount(0);
    await page.getByRole('button', { name: 'Alertas operativas sin actualizar' }).tap();
    await page.getByRole('button', { name: 'Nuevo contrato' }).tap();
    await expect(page.locator('#contract-property-address')).toBeVisible();
});
