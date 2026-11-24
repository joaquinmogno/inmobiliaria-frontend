import { expect, test, type Page } from '@playwright/test';
const admin = { id: 1, email: 'admin@test.local', nombreCompleto: 'Administradora', fullName: 'Administradora', tipo: 'ADMIN', role: 'ADMIN', permissions: [], inmobiliaria: { id: 1, nombre: 'PropControl' } };
async function setup(page: Page, prepaid = false, readOnly = false) {
    const usd = { moneda: 'USD', totalIngresos: 2300, totalDescuentos: 0, netoACobrar: 2300, montoPropietario: 2277, cobradoInquilino: 0, creditoAplicadoInquilino: 0, saldoInquilino: prepaid ? 0 : 2300, pagadoPropietario: 0, saldoPropietario: prepaid ? 0 : 2277, capitalPropioExpuesto: 0, alquilerAnticipado: prepaid ? 2300 : 0, importeAEntregarPropietario: prepaid ? 0 : 2277, honorariosACobrarPropietario: prepaid ? 23 : 0, cobradoPropietario: 0, saldoACobrarPropietario: prepaid ? 23 : 0 };
    const ars = { ...usd, moneda: 'ARS', totalIngresos: 80000, netoACobrar: 80000, montoPropietario: 80000, saldoInquilino: 80000, saldoPropietario: 80000, alquilerAnticipado: 0, importeAEntregarPropietario: 80000, honorariosACobrarPropietario: 0, saldoACobrarPropietario: 0 };
    const advance = { id: 1, periodoDesde: '2026-06-01', periodoHasta: '2026-11-01', fechaPago: '2026-05-30', montoMensual: 2300, montoTotal: 13800, moneda: 'USD', propietarioNombre: 'Néstor', observaciones: 'Transferencia recibida por propietario', anuladoEn: null, motivoAnulacion: null };
    const rows: unknown[] = prepaid ? [advance] : [];
    const liquidation = {
        id: 10, version: 1, contratoId: 1, periodo: '2026-11-01', estado: 'CONFIRMADA', moneda: 'USD', estadoCobroInquilino: 'PARCIAL', estadoPagoPropietario: 'PENDIENTE',
        montoAlquilerBase: 2300, porcentajeHonorarios: 1, montoHonorarios: 23, montoPropietario: 2277, netoACobrar: 2300, totalIngresos: 2300, totalDescuentos: 0, pagaHonorarios: 'PROPIETARIO',
        montoAlquilerAnticipado: prepaid ? 2300 : 0, anticipoAlquiler: prepaid ? advance : null, cobrosPropietario: [] as unknown[],
        propiedadDireccion: 'Pampa 949', inquilinoNombre: 'María Julia', propietarioNombre: 'Néstor', fechaCreacion: '2026-11-01', fechaLiquidacion: null, fechaVencimiento: '2026-11-10',
        movimientos: [{ id: 1, tipo: 'INGRESO', concepto: 'Alquiler Mensual', monto: 2300, moneda: 'USD', esParaInmobiliaria: false }, { id: 2, tipo: 'INGRESO', concepto: 'Expensas', monto: 80000, moneda: 'ARS', esParaInmobiliaria: false }],
        pagos: [], ajustes: [], aplicacionesCredito: [], historialPagosPropietario: [], comprobantes: [], auditLogs: [], resumenMonedas: [usd, ars],
        contrato: { id: 1, version: 1, estado: 'ACTIVO', montoAlquiler: 2300, moneda: 'USD', fechaInicio: '2026-01-01', fechaFin: '2027-12-31', requiereActualizacion: false, actualizaciones: [], serviciosGastos: [], propiedad: { id: 1, direccion: 'Pampa 949', piso: '7', departamento: 'A' }, inquilinos: [{ esPrincipal: true, persona: { id: 2, nombreCompleto: 'María Julia' } }], propietarios: [{ esPrincipal: true, persona: { id: 3, nombreCompleto: 'Néstor' } }] }
    };
    const submitted: Array<{ path: string; body: Record<string, unknown>; key: string | undefined }> = [];
    const user = readOnly ? { ...admin, tipo: 'USUARIO', role: 'USUARIO', permissions: ['liquidaciones.ver'] } : admin;
    await page.route('**/api/**', async route => {
        const request = route.request(); const path = new URL(request.url()).pathname;
        let data: unknown = {};
        if (path.endsWith('/auth/me')) data = user;
        else if (path.endsWith('/liquidaciones/10')) data = liquidation;
        else if (path.endsWith('/contrato/1/anticipos')) {
            if (request.method() === 'POST') {
                submitted.push({ path, body: request.postDataJSON(), key: request.headers()['idempotency-key'] }); rows.push(advance);
                liquidation.montoAlquilerAnticipado = 2300; liquidation.anticipoAlquiler = advance;
                Object.assign(usd, { alquilerAnticipado: 2300, saldoInquilino: 0, saldoPropietario: 0, importeAEntregarPropietario: 0, honorariosACobrarPropietario: 23, saldoACobrarPropietario: 23 }); data = advance;
            } else data = rows;
        } else if (path.endsWith('/liquidaciones/10/cobros-propietario')) {
            const body = request.postDataJSON(); submitted.push({ path, body, key: request.headers()['idempotency-key'] });
            usd.cobradoPropietario += body.monto; usd.saldoACobrarPropietario -= body.monto;
            const payment = { id: 9, ...body, anuladoEn: null, movimientoCaja: { metodoPago: body.metodoPago } }; liquidation.cobrosPropietario.push(payment); data = payment;
        } else if (path.includes('/pagos/deuda/contrato/1')) data = { totalDeuda: 0, moneda: 'USD', detalle: [] };
        else if (path.includes('/liquidaciones/contrato/1/periodos')) data = { periodos: [] };
        else if (path.endsWith('/cuentas-bancarias') || path.includes('/alertas')) data = [];
        await route.fulfill({ json: data });
    });
    await page.addInitScript(value => { localStorage.setItem('user', JSON.stringify(value)); localStorage.setItem('loginTimestamp', String(Date.now())); }, user);
    await page.goto('/liquidaciones/10');
    await expect(page.getByRole('heading', { name: /Resumen de liquidación/ })).toBeVisible();
    return submitted;
}
for (const width of [1366, 390]) {
    test(`registra seis meses y cobra únicamente administración (${width}px)`, async ({ page }, testInfo) => {
        await page.setViewportSize({ width, height: 900 }); const submitted = await setup(page);
        const panel = page.getByTestId('rent-prepayment-panel'); await panel.locator('summary').click();
        await panel.getByRole('button', { name: 'Registrar alquiler anticipado' }).click();
        await panel.getByLabel('Primer mes cubierto').fill('2026-06'); await panel.getByLabel('Fecha del pago anticipado').fill('2026-05-30');
        await panel.getByLabel('Referencia o aclaración').fill('Transferencia recibida directamente por propietario');
        await expect(panel).toContainText('13.800,00');
        await panel.getByLabel('El propietario ya recibió este importe.').check();
        await panel.getByRole('button', { name: 'Guardar anticipo' }).click();
        const collections = page.getByTestId('owner-collections'); await expect(collections).toBeVisible();
        expect(submitted[0].body).toMatchObject({ meses: 6, montoMensual: 2300, recibidoPorPropietario: true, periodoDesde: '2026-06-01' }); expect(submitted[0].key).toBeTruthy();
        await expect(page.getByTestId('liquidation-document')).toContainText('Alquiler cubierto por anticipo');
        await expect(page.getByRole('region', { name: 'Conceptos y cálculo detallado' })).toContainText('Expensas');
        await collections.getByRole('button', { name: 'Registrar cobro al propietario' }).click();
        const dialog = page.getByRole('dialog'); await expect(dialog).toContainText('Cobro al propietario');
        await expect(dialog.locator('input[inputmode="decimal"]')).toHaveValue('23');
        await dialog.getByRole('button', { name: /Guardar|Registrar pago|Confirmar/ }).last().click();
        await expect(dialog).not.toBeVisible(); expect(submitted[1].body).toMatchObject({ monto: 23, moneda: 'USD', metodoPago: 'EFECTIVO' }); expect(submitted[1].key).toBeTruthy();
        await expect(collections.getByRole('button', { name: 'Registrar cobro al propietario' })).toHaveCount(0);
        await expect(page.getByTestId('liquidation-document')).toContainText('80.000');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        await page.getByLabel('Contenido principal').evaluate(element => { element.scrollTop = 0; });
        await page.screenshot({ path: testInfo.outputPath(`alquiler-anticipado-${width}.png`), fullPage: true });
    });
}
test('consulta sin permisos de escritura muestra anticipo y honorarios sin acciones de cobro', async ({ page }) => {
    await setup(page, true, true); await expect(page.getByTestId('owner-collections')).toContainText('23,00');
    await expect(page.getByRole('button', { name: 'Registrar cobro al propietario' })).toHaveCount(0);
    await page.getByTestId('rent-prepayment-panel').locator('summary').click();
    await expect(page.getByRole('button', { name: 'Registrar alquiler anticipado' })).toHaveCount(0);
});
