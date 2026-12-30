import { expect, test, type Page } from '@playwright/test';
import { signIn } from './fixtures/financial';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('borrador con respuesta perdida, escritura en vuelo y recuperación de versión tras recarga', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const api = await signIn(page);
    const address = 'Guardado interrumpido ' + Date.now();
    const keys: string[] = [];
    let release!: () => void;
    const delayed = new Promise<void>(resolve => { release = resolve; });
    await page.route(/\/api\/contratos\/borradores(\/\d+)?$/, async route => {
        if (!['POST', 'PUT'].includes(route.request().method())) return route.continue();
        const i = keys.push(route.request().headers()['idempotency-key']);
        const response = await route.fetch();
        expect(response.ok(), await response.text()).toBeTruthy();
        if (i === 1) await delayed;
        if ([1, 3].includes(i)) return route.abort('failed');
        await route.fulfill({ response });
    });
    await page.goto('/contratos');
    await button(page, 'Nuevo contrato').tap();
    const input = page.locator('#contract-property-address');
    await input.fill(address);
    await expect.poll(() => keys.length).toBe(1);
    await input.fill(address + ' modificado');
    release();
    await expect(page.getByLabel('Estado del borrador')).toContainText('No se pudo confirmar');
    await button(page, 'Guardar borrador').tap();
    await expect.poll(() => keys.length).toBe(3);
    await expect(button(page, 'Guardar borrador')).toBeEnabled();
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    await expect(input).toHaveValue(address + ' modificado');
    await page.reload();
    await button(page, 'Recuperar guardado pendiente').tap();
    await expect(input).toHaveValue(address + ' modificado');
    expect(keys[3]).toBe(keys[2]);
    const drafts = (await api('/contratos/borradores')).filter((d: { resumen: { direccion: string } }) => d.resumen.direccion.startsWith(address));
    expect(drafts).toHaveLength(1);
    expect(drafts[0]).toMatchObject({ version: 2, datos: { form: { address: address + ' modificado' } } });
});

test('perder un comprobante permite cancelar tras consultar al servidor y bloquea el envío demorado', async ({ page }) => {
    await signIn(page);
    const concept = 'Sin adjunto ' + Date.now();
    let original: { body: Buffer; headers: Record<string, string> } | undefined;
    await page.route('**/api/cajachica', async route => {
        const request = route.request();
        if (request.method() !== 'POST') return route.continue();
        original = { body: request.postDataBuffer()!, headers: request.headers() };
        await route.abort('failed');
    });
    await page.goto('/cajachica');
    await button(page, 'Nuevo Movimiento').tap();
    await page.locator('#cash-movement-concept').fill(concept);
    await page.locator('#cash-movement-amount').fill('220,20');
    await page.locator('#cash-movement-amount').blur();
    await page.locator('#cash-movement-attachments').setInputFiles({
        name: 'extraviado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nextraviado\n%%EOF')
    });
    await button(page, 'Guardar').tap();
    await button(page, 'Registrar').tap();
    await expect(button(page, 'Verificar envío pendiente')).toBeVisible();
    await page.reload();
    await button(page, 'Verificar envío pendiente').tap();
    await expect(page.getByRole('dialog')).toContainText('extraviado.pdf');
    await button(page, 'Cerrar ventana').tap();
    await expect(button(page, 'Nuevo Movimiento')).toBeDisabled();
    await button(page, 'Cancelar envío pendiente').tap();
    await button(page, 'Volver').tap();
    await expect(button(page, 'Nuevo Movimiento')).toBeDisabled();
    await page.route('**/api/cajachica/operacion/cancelar?*', route => route.abort(), { times: 1 });
    await button(page, 'Cancelar envío pendiente').tap();
    await button(page, 'Sí, cancelar envío').tap();
    await expect(button(page, 'Cancelar envío pendiente')).toBeEnabled();
    await expect(button(page, 'Nuevo Movimiento')).toBeDisabled();
    await button(page, 'Cancelar envío pendiente').tap();
    await button(page, 'Sí, cancelar envío').tap();
    await expect(button(page, 'Nuevo Movimiento')).toBeEnabled();
    const late = await page.request.post('/api/cajachica', { data: original!.body, headers: original!.headers });
    expect(late.status(), await late.text()).toBe(409);
    const result = await page.request.get('/api/cajachica?search=' + encodeURIComponent(concept));
    expect((await result.json()).data).toHaveLength(0);
});

test('se puede cancelar un envío de Finanzas Ricardo si se perdió el comprobante', async ({ page }) => {
    await signIn(page);
    const detail = 'Comprobante faltante ' + Date.now();
    await page.route('**/api/control-interno', route => route.request().method() === 'POST' ? route.abort('failed') : route.continue());
    await page.goto('/control-interno');
    await button(page, 'Agregar movimiento').first().tap();
    await page.locator('#internal-detail').fill(detail);
    await page.locator('#internal-amount').fill('2.000,15');
    await page.locator('#internal-receipts').setInputFiles({
        name: 'ticket.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\nprueba\n%%EOF')
    });
    await button(page, 'Guardar movimiento').tap();
    await expect(button(page, 'Verificar envío pendiente')).toBeVisible();
    await page.reload();
    await button(page, 'Revisar movimiento pendiente').tap();
    await button(page, 'Verificar envío pendiente').tap();
    await expect(button(page, 'Reintentar envío')).toBeDisabled();
    await button(page, 'Cancelar envío pendiente').tap();
    await button(page, 'Sí, cancelar envío').tap();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(button(page, 'Revisar movimiento pendiente')).toHaveCount(0);
    await expect(button(page, 'Agregar movimiento').first()).toBeEnabled();
    const result = await page.request.get('/api/control-interno', { params: { search: detail } });
    expect(result.ok()).toBeTruthy();
    expect((await result.json()).data).toHaveLength(0);
});
