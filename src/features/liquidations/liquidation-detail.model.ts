import type { ContractLiquidationTimeline, Liquidacion } from '../../services/liquidaciones.service';
import { addMonthsToDateInput, todayDateInput, toDateInputValue } from '../../utils/date';

export const getContractUpdateNotice = (
    contract: Pick<NonNullable<Liquidacion['contrato']>, 'requiereActualizacion' | 'estado' | 'fechaProximaActualizacion' | 'fechaFin'> | undefined,
    now = new Date()
): string | null => {
    if (!contract?.requiereActualizacion || contract.estado !== 'ACTIVO') return null;
    const nextUpdate = toDateInputValue(contract.fechaProximaActualizacion);
    const end = toDateInputValue(contract.fechaFin);
    const today = todayDateInput(now);
    if (!nextUpdate || !today || (end && (end < today || nextUpdate > end))) return null;
    if (nextUpdate < today) return 'Actualización pendiente';
    if (nextUpdate === today) return 'Actualiza hoy';
    if (nextUpdate.slice(0, 7) === today.slice(0, 7)) return 'Actualiza este mes';
    const nextMonth = addMonthsToDateInput(`${today.slice(0, 7)}-01`, 1).slice(0, 7);
    return nextUpdate.slice(0, 7) === nextMonth ? 'Actualiza el mes que viene' : null;
};

export const LIQUIDATION_STEPS = [
    { id: 'BORRADOR', label: 'Borrador', description: 'Se pueden editar los conceptos' },
    { id: 'CONFIRMADA', label: 'Confirmada', description: 'Cobro y pago al propietario se gestionan por separado' },
    { id: 'ANULADA', label: 'Anulada', description: 'Documento sin circuito operativo vigente' }
] as const;

export const getLiquidationStatusLabel = (status: string) => {
    switch (status) {
        case 'BORRADOR': return 'Borrador';
        case 'CONFIRMADA': return 'Confirmada';
        case 'ANULADA': return 'Anulada';
        default: return status;
    }
};

export const isLiquidationEditable = (status: string) =>
    status === 'BORRADOR';

export const getTenantPaidTotal = (liquidacion: Liquidacion) =>
    liquidacion.pagos?.filter(payment => !payment.moneda || payment.moneda === liquidacion.moneda)
        .reduce((total, payment) => total + Number(payment.monto), 0) || 0;

export const getTenantCreditAppliedTotal = (liquidacion: Liquidacion) =>
    liquidacion.aplicacionesCredito?.reduce((total, application) => total + Number(application.monto), 0) || 0;

export const getTenantRemainingBalance = (liquidacion: Liquidacion) =>
    liquidacion.resumenMonedas?.find(item => item.moneda === liquidacion.moneda)?.saldoInquilino ??
    liquidacion.resumenOperativo?.saldoInquilino ??
    Math.max(0, Number(liquidacion.netoACobrar) - Number(liquidacion.montoAlquilerAnticipado || 0) - getTenantPaidTotal(liquidacion) - getTenantCreditAppliedTotal(liquidacion));

export const getOwnerNetAmount = (liquidacion: Liquidacion) => {
    if (liquidacion.montoPropietario !== undefined && liquidacion.montoPropietario !== null) {
        return Math.max(0, Number(liquidacion.montoPropietario) - Number(liquidacion.montoAlquilerAnticipado || 0) + (Number(liquidacion.montoAlquilerAnticipado) > 0 ? Number(liquidacion.montoHonorarios) : 0));
    }
    const agencyMovements = liquidacion.movimientos
        ?.filter(movement => movement.esParaInmobiliaria)
        .reduce((total, movement) => total + Number(movement.monto), 0) || 0;
    return Number(liquidacion.netoACobrar) - Number(liquidacion.montoHonorarios || 0) - agencyMovements;
};

// El backend calcula los importes; todas las vistas comparten esta selección.
export const getCurrencySummaries = (liquidacion: Liquidacion): NonNullable<Liquidacion['resumenMonedas']> => liquidacion.resumenMonedas?.length ? liquidacion.resumenMonedas.filter(summary =>
        summary.moneda === liquidacion.moneda || (summary.saldoACobrarPropietario || 0) > 0 || (summary.cobradoPropietario || 0) > 0 || summary.netoACobrar > 0 || summary.montoPropietario > 0 || summary.cobradoInquilino > 0 || summary.pagadoPropietario > 0
    ) : [{
        moneda: liquidacion.moneda,
        totalIngresos: Number(liquidacion.totalIngresos || 0),
        totalDescuentos: Number(liquidacion.totalDescuentos || 0),
        netoACobrar: Number(liquidacion.netoACobrar || 0),
        montoPropietario: Number(liquidacion.montoPropietario || 0),
        cobradoInquilino: Number(liquidacion.resumenOperativo?.cobradoInquilino ?? getTenantPaidTotal(liquidacion)),
        creditoAplicadoInquilino: Number(liquidacion.resumenOperativo?.creditoAplicadoInquilino ?? getTenantCreditAppliedTotal(liquidacion)),
        alquilerAnticipado: Number(liquidacion.montoAlquilerAnticipado || 0),
        honorariosACobrarPropietario: Number(liquidacion.montoAlquilerAnticipado) > 0 ? Number(liquidacion.montoHonorarios) : 0,
        cobradoPropietario: Number(liquidacion.resumenOperativo?.cobradoPropietario || 0),
        saldoACobrarPropietario: Number(liquidacion.resumenOperativo?.saldoACobrarPropietario || 0),
        saldoInquilino: getTenantRemainingBalance(liquidacion),
        pagadoPropietario: Number(liquidacion.resumenOperativo?.pagadoPropietario ?? liquidacion.montoPagadoPropietario ?? 0),
        saldoPropietario: liquidacion.resumenOperativo?.saldoPropietario ?? Math.max(0, getOwnerNetAmount(liquidacion) - Number(liquidacion.montoPagadoPropietario || 0)),
        capitalPropioExpuesto: Number(liquidacion.resumenOperativo?.capitalPropioExpuesto || 0)
    }];

export const getPeriodCurrencySummaries = (
    period: ContractLiquidationTimeline['periodos'][number],
    moneda: Liquidacion['moneda']
) => period.resumenMonedas?.length ? period.resumenMonedas : [{
    moneda,
    netoACobrar: Number(period.total || 0),
    cobradoInquilino: period.cobrado,
    saldoInquilino: period.saldoInquilino,
    pagadoPropietario: period.pagadoPropietario,
    saldoPropietario: period.saldoPropietario
}];

export function getLiquidationContext(liquidacion: Liquidacion) {
    const property = liquidacion.contrato?.propiedad;
    const address = [
        liquidacion.propiedadDireccion || property?.direccion || 'Sin dirección',
        property?.piso && `Piso ${property.piso}`,
        property?.departamento && `Depto. ${property.departamento}`
    ].filter(Boolean).join(' · ');
    const owner = liquidacion.propietarioNombre || liquidacion.propietarioPago?.nombreCompleto
        || liquidacion.contrato?.propietarios.find(person => person.esPrincipal)?.persona.nombreCompleto || 'Sin definir';
    const tenant = liquidacion.inquilinoNombre
        || liquidacion.contrato?.inquilinos.find(person => person.esPrincipal)?.persona.nombreCompleto || 'Sin definir';
    return { address, owner, tenant, period: liquidacion.periodo };
}
