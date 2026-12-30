import { MAX_MONEY_AMOUNT } from '../../utils/number';
import type { Liquidacion } from '../../services/liquidaciones.service';

export type CurrencySummary = NonNullable<Liquidacion['resumenMonedas']>[number];
const cents = (value = 0) => Math.round(value * 100);

// Use the same settlement order as the API. Already applied credits go back
// to their origin before a new credit is issued for excess cash.
export function adjustmentPreview(summary: CurrencySummary, type: 'CREDITO' | 'DEBITO', tenant: number, owner: number) {
    const direction = type === 'CREDITO' ? -1 : 1;
    const prepaid = cents(summary.alquilerAnticipado);
    const tenantTotal = cents(summary.netoACobrar) + direction * cents(tenant);
    const ownerTotal = cents(summary.montoPropietario) + direction * cents(owner);
    const tenantDue = tenantTotal - prepaid;
    const afterCash = tenantDue - cents(summary.cobradoInquilino);
    const applied = cents(summary.creditoAplicadoInquilino);
    const fee = cents(summary.honorariosACobrarPropietario);
    const ownerNet = ownerTotal + fee - prepaid;
    const ownerDue = prepaid > 0 ? fee + Math.max(0, -ownerNet) : 0;
    const ownerPaid = cents(summary.pagadoPropietario);
    const ownerCollected = cents(summary.cobradoPropietario);
    let error = '';
    if (tenantTotal > cents(MAX_MONEY_AMOUNT) || Math.abs(ownerTotal) > cents(MAX_MONEY_AMOUNT)) error = 'El total ajustado supera el máximo de 99.999.999,99.';
    else if (tenantDue < 0) error = prepaid ? 'El ajuste no puede reducir el alquiler cubierto por el anticipo.' : 'El ajuste supera el total del inquilino.';
    else if (!prepaid && ownerNet < 0) error = 'El ajuste supera el total del propietario.';
    else if (ownerPaid > Math.max(0, ownerNet)) error = 'El ajuste dejaría un importe menor al ya entregado al propietario.';
    else if (ownerCollected > ownerDue) error = 'El ajuste dejaría un importe menor al ya cobrado al propietario.';
    return {
        error,
        tenantBalance: Math.max(0, afterCash - applied) / 100,
        released: Math.max(0, applied - Math.max(0, afterCash)) / 100,
        excess: Math.max(0, -afterCash) / 100,
        ownerBalance: Math.max(0, ownerNet - ownerPaid) / 100,
        ownerReceivable: Math.max(0, ownerDue - ownerCollected) / 100,
    };
}
