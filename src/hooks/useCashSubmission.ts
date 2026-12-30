import { useRef, useState } from 'react';
import { ApiError } from '../services/api';
import { cajachicaService } from '../services/cajachica.service';
import type { Moneda } from '../utils/currency';
import { todayDateInput } from '../utils/date';

export const emptyMovement = () => ({
    tipo: 'INGRESO', concepto: '', monto: '', moneda: 'ARS' as Moneda, fecha: todayDateInput(),
    metodoPago: 'EFECTIVO', cuentaBancariaId: '', tarjetaId: '', observaciones: '', comprobantes: [] as File[]
});
export const emptyTransfer = () => ({
    fecha: todayDateInput(), moneda: 'ARS' as Moneda, monto: '', cuentaOrigenId: '',
    cuentaDestinoId: '', concepto: '', observaciones: ''
});

type Submission =
    | { type: 'movimiento'; data: ReturnType<typeof emptyMovement> }
    | { type: 'transferencia'; data: ReturnType<typeof emptyTransfer> };
type Pending = Submission & { key: string; files: string[] };

export function useCashSubmission(userId?: number) {
    const storageKey = 'pc-cash:' + userId;
    const [pending, setPending] = useState<Pending | null>(() => {
        try { return JSON.parse(sessionStorage.getItem(storageKey) || 'null'); }
        catch { return null; }
    });
    const [busy, setBusy] = useState(false);
    const active = useRef(false);

    const clear = () => {
        sessionStorage.removeItem(storageKey);
        setPending(null);
    };

    // A negative lookup can race a commit. Keep the same key until the API
    // confirms success or definitively rejects the operation.
    const verify = async (cancel = false) => {
        if (!pending || active.current) return;
        active.current = true;
        setBusy(true);
        try {
            const result = await (cancel ? cajachicaService.cancelPending : cajachicaService.verify)(pending.type, pending.key);
            if (result.registrada === true || result.cancelada === true) {
                clear();
                return result.registrada ? 'saved' : 'cancelled';
            }
            if (cancel || result.registrada !== false) throw new Error('Estado de envío desconocido');
            return 'unknown';
        } finally {
            active.current = false;
            setBusy(false);
        }
    };

    const submit = async (submission: Submission) => {
        if (active.current || (pending && pending.type !== submission.type)) return;
        const key = pending?.key ?? crypto.randomUUID();
        const files = submission.type === 'movimiento' ? submission.data.comprobantes.map(file => file.name) : [];
        const attempt = { ...submission, key, files };
        // Keep files only in memory. A committed attempt can be verified
        // without uploading anything, even when the tab has been reloaded.
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(attempt, (field, value) => field === 'comprobantes' ? [] : value));
        } catch {
            throw new Error('No se pudo guardar el identificador del envío. Habilitá el almacenamiento del navegador para continuar.');
        }
        active.current = true;
        setBusy(true);
        try {
            if (submission.type === 'movimiento') {
                const data = submission.data;
                await cajachicaService.create({
                    ...data, tipo: data.tipo as 'INGRESO' | 'EGRESO', monto: Number(data.monto),
                    cuentaBancariaId: data.metodoPago === 'TRANSFERENCIA' && data.cuentaBancariaId ? Number(data.cuentaBancariaId) : undefined,
                    tarjetaId: data.metodoPago === 'TARJETA_CREDITO' && data.tarjetaId ? Number(data.tarjetaId) : undefined
                }, key);
            } else {
                const data = submission.data;
                await cajachicaService.transferirEntreCuentas({
                    ...data, monto: Number(data.monto), cuentaOrigenId: Number(data.cuentaOrigenId), cuentaDestinoId: Number(data.cuentaDestinoId)
                }, key);
            }
            clear();
            return 'saved';
        } catch (error) {
            if (!pending && error instanceof ApiError && [400, 404, 409, 422].includes(error.status) && error.code
                && !error.code.startsWith('IDEMPOTENCY_')) {
                clear();
                throw error;
            }
            setPending(attempt);
            return 'pending';
        } finally {
            active.current = false;
            setBusy(false);
        }
    };
    return { submit, pending, verify, busy };
}
