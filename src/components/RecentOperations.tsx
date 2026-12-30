import { useState } from 'react';
import api from '../services/api';
import { formatCurrencyWithCents, type Moneda } from '../utils/currency';
import { formatDate, formatDateTime } from '../utils/date';

interface Posting {
    id: number;
    fecha: string;
    fechaCreacion: string;
    monto: string;
    moneda: Moneda;
    concepto?: string;
    tipo?: 'INGRESO' | 'EGRESO';
    anuladoEn?: string | null;
    revertido?: boolean;
}

export default function RecentOperations({ endpoint, label }: { endpoint: string; label: string }) {
    const [rows, setRows] = useState<Posting[]>();
    const [error, setError] = useState(false);
    const [loading, setLoading] = useState(false);
    const load = async () => {
        if (loading) return;
        setLoading(true);
        setError(false);
        setRows(undefined);
        try {
            const postings = await api.get<Posting[]>(endpoint, { cache: 'no-store' });
            if (!Array.isArray(postings)) throw new Error();
            setRows(postings);
        } catch {
            setError(true);
        } finally {
            setLoading(false);
        }
    };

    return <details className="rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800"
        onToggle={event => { if (event.currentTarget.open) void load(); }}>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold text-indigo-800">{label}</summary>
        <div className="space-y-2 pb-3" aria-live="polite">
            {loading && <p>Consultando registros…</p>}
            {error && <p role="alert">No se pudo verificar. Revisá el historial antes de repetir el envío.</p>}
            {rows && <p className="text-xs">Hasta cinco registros de tu usuario, incluidos los que hiciste en otro dispositivo.</p>}
            {rows?.length === 0 && <p>Sin registros para esta consulta.</p>}
            {rows?.map(row => <div key={row.id} className="border-t border-slate-100 pt-2 [overflow-wrap:anywhere]">
                <p className="font-semibold tabular-nums">#{row.id} · {row.tipo === 'EGRESO' ? 'Egreso · ' : row.tipo === 'INGRESO' ? 'Ingreso · ' : ''}
                    {row.moneda} {formatCurrencyWithCents(row.monto, row.moneda)}</p>
                <p>{formatDate(row.fecha)} {row.concepto}</p>
                <p className="text-xs text-slate-600">Registrado el {formatDateTime(row.fechaCreacion)}</p>
                {(row.anuladoEn || row.revertido) && <strong className="text-red-800">{row.anuladoEn ? 'Anulado' : 'Revertido'}</strong>}
            </div>)}
            <button type="button" className="ui-button ui-button-secondary" disabled={loading} onClick={load}>Volver a consultar</button>
        </div>
    </details>;
}
