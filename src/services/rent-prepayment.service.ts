import api from './api';
import type { Moneda } from '../utils/currency';
export interface RentPrepayment {
    id: number; periodoDesde: string; periodoHasta: string; fechaPago: string; montoMensual: number; montoTotal: number; moneda: Moneda;
    propietarioNombre: string; observaciones: string; anuladoEn: string | null; motivoAnulacion: string | null;
}
export interface OwnerCollection {
    id: number; monto: number; moneda: Moneda; fechaPago: string; movimientoCajaId: number; anuladoEn: string | null; motivoAnulacion: string | null;
    movimientoCaja: { metodoPago: string; comprobante: string | null; observaciones: string | null };
}
export const rentPrepaymentService = {
    list: async (contractId: number) => {
        const rows = await api.get<RentPrepayment[]>(`/liquidaciones/contrato/${contractId}/anticipos`);
        if (!Array.isArray(rows)) throw new Error('No se pudieron cargar los anticipos. Actualizá la pantalla para reintentar.');
        return rows;
    },
    create: (contractId: number, data: { periodoDesde: string; meses: number; montoMensual: number; moneda: Moneda; fechaPago: string; observaciones: string; recibidoPorPropietario: true }) => api.post<RentPrepayment>(`/liquidaciones/contrato/${contractId}/anticipos`, data),
    cancel: (id: number, motivo: string) => api.post(`/liquidaciones/anticipos/${id}/anular`, { motivo }),
    collect: (id: number, data: { monto: number; moneda: Moneda; fechaPago: string; metodoPago: string; cuentaBancariaId?: number; comprobante?: string; observaciones?: string }) => api.post<OwnerCollection>(`/liquidaciones/${id}/cobros-propietario`, data),
    reverseCollection: (id: number, paymentId: number, motivo: string) => api.post(`/liquidaciones/${id}/cobros-propietario/${paymentId}/anular`, { motivo })
};
