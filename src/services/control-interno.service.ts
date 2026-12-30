import { confirmFinancialRequest, pendingFinancialRequest, withFinancialRetry } from './financial-retry';
import api, { openAuthenticatedPdf, type PaginationMeta } from './api';
import { binaryResponse, downloadResponse } from './authenticated-files';
import type { Moneda } from '../utils/currency';

export interface InternalAttachment {
    id: number;
    nombreArchivo: string;
    tipoContenido: string;
    tamano: number;
    fechaCreacion: string;
    creadoPor: { id: number; nombreCompleto: string };
}
export interface InternalMovement {
    id: number;
    movimientoCajaOrigenId?: number | null;
    movimientoCajaOrigen?: { id: number; fecha: string; concepto: string; anuladoEn: string | null; reversion: { id: number } | null } | null;
    version: number;
    fecha: string;
    tipo: 'INGRESO' | 'GASTO';
    detalle: string;
    monto: number | string;
    moneda: Moneda;
    categoria: string | null;
    metodoPago: string | null;
    cuentaPago?: string | null;
    tarjetaId?: number | null;
    tarjetaDescripcion?: string | null;
    observaciones: string | null;
    fechaCreacion: string;
    fechaActualizacion: string;
    anuladoEn: string | null;
    motivoAnulacion: string | null;
    creadoPor: { id: number; nombreCompleto: string };
    actualizadoPor: { id: number; nombreCompleto: string } | null;
    anuladoPor: { id: number; nombreCompleto: string } | null;
    adjuntos: InternalAttachment[];
}
export interface InternalFilters {
    periodo: string;
    search?: string;
    tipo?: string;
    moneda?: string;
    categoria?: string;
    metodoPago?: string;
    tarjetaId?: string;
    creadoPorId?: string;
    estado?: 'VIGENTES' | 'ANULADOS' | 'TODOS';
}
export interface InternalOptions { categorias: string[]; mediosPago: string[]; cuentasPago?: string[]; usuarios: Array<{ id: number; nombreCompleto: string }> }
export interface InternalList {
    data: InternalMovement[];
    meta: PaginationMeta;
    periodo: string;
    resumen: Array<{ moneda: Moneda; ingresos: number; gastos: number; diferencia: number }>;
}
export interface InternalMovementInput {
    fecha: string;
    tipo: InternalMovement['tipo'];
    detalle: string;
    monto: string;
    moneda: Moneda;
    categoria?: string;
    metodoPago?: string;
    cuentaPago?: string;
    tarjetaId?: string;
    observaciones?: string;
}

export const internalQueryString = (filters: InternalFilters) => new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== undefined && value !== '') as Array<[string, string]>).toString();

interface InternalSubmission {
    data: InternalMovementInput;
    files: Array<{ name: string; size: number }>;
}

function createInternalControlService(slug: 'control-interno' | 'teodoro' | 'daniel') {
    const basePath = `/${slug}`;
    const reportFilename = slug === 'control-interno' ? 'finanzas-ricardo' : slug;
    return {
        cardScope: (slug === 'control-interno' ? 'INTERNO' : slug === 'teodoro' ? 'TEODORO' : 'DANIEL') as 'INTERNO' | 'TEODORO' | 'DANIEL',
        list: (filters: InternalFilters, page: number) => api.get<InternalList>(basePath, { params: { ...filters, page, limit: 25 } }),
        options: () => api.get<InternalOptions>(`${basePath}/opciones`),
        pending: () => {
            const pending = pendingFinancialRequest(basePath);
            return pending ? { key: pending.key, ...JSON.parse(pending.body) as InternalSubmission } : null;
        },
        verify: async (key: string, cancel = false) => {
            const options = { headers: { 'Idempotency-Key': key } };
            type Status = { registrada: boolean; cancelada?: boolean };
            const result = await (cancel
                ? api.post<Status>(`${basePath}/operacion/cancelar`, {}, options)
                : api.get<Status>(`${basePath}/operacion`, { ...options, cache: 'no-store' }));
            if (result.registrada === true || result.cancelada === true) {
                confirmFinancialRequest(basePath, key);
                return result.registrada ? 'saved' : 'cancelled';
            }
            if (cancel || result.registrada !== false) throw new Error('Estado de envío desconocido');
            return 'pending';
        },
        create: (data: InternalMovementInput, files: File[]) => {
            const form = new FormData();
            Object.entries(data).forEach(([key, value]) => { if (value !== undefined) form.append(key, value); });
            files.forEach(file => form.append('comprobantes', file));
            // Store metadata only. The API checks the contents of each attachment.
            const attempt: InternalSubmission = { data, files: files.map(({ name, size }) => ({ name, size })) };
            return withFinancialRetry(basePath, JSON.stringify(attempt), key =>
                api.post<InternalMovement>(basePath, form, { headers: { 'Idempotency-Key': key } }));
        },
        update: (id: number, version: number, data: InternalMovementInput) => api.put<InternalMovement>(`${basePath}/${id}`, { ...data, version }),
        attach: (record: InternalMovement, files: File[]) => {
            const form = new FormData();
            form.append('version', String(record.version));
            files.forEach(file => form.append('comprobantes', file));
            return api.post<InternalMovement>(`${basePath}/${record.id}/adjuntos`, form);
        },
        cancel: (record: InternalMovement, motivo: string) => api.post<InternalMovement>(`${basePath}/${record.id}/anular`, { version: record.version, motivo }),
        export: async (format: 'excel' | 'pdf', filters: InternalFilters) => {
            const response = await binaryResponse(`${basePath}/reportes/${format}?${internalQueryString(filters)}`);
            await downloadResponse(response, `${reportFilename}-${filters.periodo}.${format === 'excel' ? 'xlsx' : 'pdf'}`);
        },
        printPdf: (filters: InternalFilters) => openAuthenticatedPdf(`${basePath}/reportes/pdf?${internalQueryString(filters)}`),
        openAttachment: async (attachment: InternalAttachment, download = false) => {
            const tab = download ? null : window.open('', '_blank');
            try {
                const response = await binaryResponse(`${basePath}/adjuntos/${attachment.id}/archivo${download ? '?descargar=1' : ''}`);
                if (download) { await downloadResponse(response, attachment.nombreArchivo); return; }
                const blob = URL.createObjectURL(await response.blob());
                if (tab) tab.location.href = blob;
                else window.open(blob, '_blank', 'noopener,noreferrer');
                window.setTimeout(() => URL.revokeObjectURL(blob), 60000);
            } catch (error) { tab?.close(); throw error; }
        }
    };
}

export const controlInternoService = createInternalControlService('control-interno');
export const teodoroService = createInternalControlService('teodoro');
export const danielService = createInternalControlService('daniel');
export type InternalControlService = typeof controlInternoService;
