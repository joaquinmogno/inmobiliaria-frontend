import api from './api';
import type { Liquidacion, PaginatedResponse } from './liquidaciones.service';
import type { AuditLogItem } from '../components/AuditTrail';
import type { Moneda } from '../utils/currency';

export type MetodoPago = 'EFECTIVO' | 'TRANSFERENCIA' | 'CHEQUE';

export const PAYMENT_METHOD_OPTIONS: Array<{ value: MetodoPago; label: string }> = [
    { value: 'EFECTIVO', label: 'Efectivo' },
    { value: 'TRANSFERENCIA', label: 'Transferencia' },
    { value: 'CHEQUE', label: 'Cheque' }
];

export interface Pago {
    id: number;
    montoAlquiler?: number | null;
	    monto: number;
	    moneda: Moneda;
    fechaPago: string;
    metodoPago: MetodoPago;
    comprobante?: string | null;
    imputacionesCuotas?: Array<{ cuotaId: number; monto: number; cuota: { id: number; numeroCuota: number; plan: { concepto: string } } }>;
    observaciones: string | null;
    fechaCreacion: string;
    anuladoEn?: string | null;
    motivoAnulacion?: string | null;
    anuladoPor?: { id: number; nombreCompleto: string; email: string } | null;
    contratoId: number;
    liquidacionId: number;
    liquidacion?: Partial<Liquidacion>;
    creadoPor?: { id: number; nombreCompleto: string; email: string };
    movimientoCaja?: {
        cuenta: 'CAJA' | 'BANCO';
        cuentaBancariaId?: number | null;
        cuentaBancaria?: { id: number; banco: string; nombre: string; moneda: Moneda } | null;
    } | null;
    auditLogs?: AuditLogItem[];
}

export interface RentAccountPart {
    tipo: 'PAGO' | 'CREDITO' | 'AJUSTE' | 'DESCUENTO'; id: number; fecha: string; descripcion: string;
    monto: number; maximoAlquiler: number; alquiler: number | null; anulado: boolean;
}
export interface RentAccountPeriod {
    id: number; version: number; periodo: string; moneda: Moneda; estado: string; vencimiento: string | null;
    alquiler: number; anticipo: number; cobrado: number | null; credito: number; saldo: number | null;
    revisar: boolean; canceladoEn: string | null; partidas: RentAccountPart[];
}
export interface RentAccount {
    contratoId: number; liquidacionId: number; periodo: string; moneda: Moneda; huella: string; revisar: boolean;
    deudaAnterior: number | null; saldoMes: number | null; totalPendiente: number | null; borrador: boolean;
    periodos: RentAccountPeriod[];
}

export interface DeudaResumen {
    porMoneda?: Array<{ moneda: Moneda; monto: number }>;
    totalDeuda: number;
    moneda: Moneda;
    detalle: {
        id: number;
        periodo: string;
        neto: number;
        pagado: number;
        creditosAplicados?: number;
        deuda: number;
        moneda: Moneda;
        estado: string;
    }[];
}

export type PaymentHistoryFilters = {
    moneda?: string;
    metodoPago?: string;
    estado?: string;
    propietarioId?: string;
    inquilinoId?: string;
    desde?: string;
    hasta?: string;
    cuenta?: string;
};

/** No envía placeholders de UI como `undefined` o valores vacíos en la URL. */
export const buildPaymentHistoryQueryParams = (
    page: number,
    limit: number,
    search?: string,
    filters: PaymentHistoryFilters = {}
): Record<string, string> => {
    const bankAccountId = filters.cuenta?.match(/^BANCO:(\d+)$/)?.[1];
    const entries: Array<[string, string | undefined]> = [
        ['page', page.toString()],
        ['limit', limit.toString()],
        ['search', search?.trim() || undefined],
        ...Object.entries(filters).map(([key, value]): [string, string | undefined] => [key, key === 'cuenta' && bankAccountId ? undefined : value]),
        ['cuentaBancariaId', bankAccountId]
    ];

    return Object.fromEntries(entries.flatMap(([key, value]) => {
        const normalized = typeof value === 'string' ? value.trim() : '';
        return normalized && normalized !== 'undefined' && normalized !== 'null'
            ? [[key, normalized]]
            : [];
    }));
};

export const pagosService = {
    registrarPago: async (data: {
        contratoId: number;
        liquidacionId?: number;
        expectedLiquidationVersion?: number;
        monto: number;
        montoAlquiler?: number;
        moneda: Moneda;
        fechaPago: string;
        metodoPago: MetodoPago;
        cuentaBancariaId?: number;
        comprobante?: string;
        observaciones?: string;
        cuotasImputadas?: Array<{ cuotaId: number; monto: number }>;
        aplicacion?: 'ALQUILER_ACUMULADO';
        hastaLiquidacionId?: number;
        huellaCuenta?: string;
    }) => {
        return api.post<{ pagos: Pago[], montoSobrante: number; distribucion?: Array<{ pagoId: number; liquidacionId: number; periodo: string; monto: number }> }>('/pagos', data);
    },

    getCuentaAlquiler: (liquidacionId: number) => api.get<RentAccount>(`/pagos/cuenta-alquiler/${liquidacionId}`),
    imputarAlquiler: (liquidacionId: number, data: { version: number; motivo: string; liquidacionConsultaId?: number; partidas: Array<{ tipo: RentAccountPart['tipo']; id: number; montoAlquiler: number }> }) =>
        api.put<RentAccount>(`/pagos/cuenta-alquiler/${liquidacionId}/imputaciones`, data),

    getHistorialPorContrato: async (contratoId: number) => {
        return api.get<PaginatedResponse<Pago>>(`/pagos/contrato/${contratoId}`, {
            params: { page: '1', limit: '50' }
        });
    },

    getDeudaPorContrato: async (contratoId: number, excludeLiquidacionId?: number) => {
        return api.get<DeudaResumen>(`/pagos/deuda/contrato/${contratoId}`, {
            params: excludeLiquidacionId ? { excludeLiquidacionId: String(excludeLiquidacionId) } : undefined
        });
    },

    getAll: async (page: number = 1, limit: number = 50, search?: string, filters: PaymentHistoryFilters = {}) => {
        return api.get<PaginatedResponse<Pago>>('/pagos', {
            params: buildPaymentHistoryQueryParams(page, limit, search, filters)
        });
    },

    anular: async (pagoId: number, motivo: string, liquidacionConsultaId?: number) => {
        return api.post<{
            pagoId: number;
            anuladoEn: string;
            motivoAnulacion: string;
            liquidacion: { id: number; estadoCobroInquilino: string };
        }>(`/pagos/${pagoId}/anular`, { motivo, liquidacionConsultaId });
    }
};
