import { expect, test } from '@playwright/test';
import { adjustmentPreview, type CurrencySummary } from '../src/features/liquidations/adjustment-preview';

const balances: CurrencySummary = {
    moneda: 'ARS', totalIngresos: 1000.5, totalDescuentos: 0, netoACobrar: 1000.5,
    montoPropietario: 950.47, cobradoInquilino: 900.03, creditoAplicadoInquilino: 100.47,
    saldoInquilino: 0, pagadoPropietario: 750.47, saldoPropietario: 200, capitalPropioExpuesto: 0,
};

test('la vista previa separa crédito liberado, excedente y saldo a entregar hasta el centavo', () => {
    expect(adjustmentPreview(balances, 'CREDITO', 100.48, 0.01)).toMatchObject({
        tenantBalance: 0, released: 100.47, excess: 0.01, ownerBalance: 199.99, error: ''
    });
    expect(adjustmentPreview(balances, 'DEBITO', 1000.50, 1)).toMatchObject({
        tenantBalance: 1000.50, released: 0, excess: 0, ownerBalance: 201, error: ''
    });
    expect(adjustmentPreview(balances, 'CREDITO', 0, 200.01).error).toContain('ya entregado');
    expect(adjustmentPreview(balances, 'DEBITO', 99999999.99, 0).error).toContain('máximo');
});

test('un anticipo separa el saldo del propietario de sus honorarios y protege lo ya cobrado', () => {
    const prepaid = { ...balances, moneda: 'USD' as const, alquilerAnticipado: 1000.50, cobradoInquilino: 0,
        creditoAplicadoInquilino: 0, pagadoPropietario: 0, honorariosACobrarPropietario: 50.03,
        cobradoPropietario: 50, saldoACobrarPropietario: 0.03 };
    expect(adjustmentPreview(prepaid, 'CREDITO', 0, 5)).toMatchObject({ ownerBalance: 0, ownerReceivable: 5.03, error: '' });
    expect(adjustmentPreview(prepaid, 'DEBITO', 1, 5)).toMatchObject({ ownerBalance: 5, ownerReceivable: 0.03, tenantBalance: 1 });
    expect(adjustmentPreview(prepaid, 'CREDITO', 0.01, 0).error).toContain('anticipo');
    expect(adjustmentPreview({ ...prepaid, montoPropietario: 940.47, cobradoPropietario: 59 }, 'DEBITO', 0, 5).error).toContain('ya cobrado');
});
