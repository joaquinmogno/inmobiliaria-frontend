import NumericInput from '../../components/NumericInput';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../utils/permissions';
import { formatCurrencyWithCents, type Moneda } from '../../utils/currency';
import { formatDate, formatMonthYear, todayDateInput } from '../../utils/date';
import { rentPrepaymentService, type RentPrepayment } from '../../services/rent-prepayment.service';
import ReversalModal from '../../components/ReversalModal';
import FinancialRetryNotice from '../../components/FinancialRetryNotice';

export default function RentPrepaymentPanel({ contractId, moneda, montoMensual, periodo, onChanged }: {
    contractId: number; moneda: Moneda; montoMensual: number; periodo?: string; onChanged: () => Promise<void>;
}) {
    const { user } = useAuth();
    const canEdit = hasPermission(user, 'liquidaciones.editar') && hasPermission(user, 'pagos.crear');
    const [rows, setRows] = useState<RentPrepayment[]>([]);
    const [loading, setLoading] = useState(true);
    const [form, setForm] = useState(false);
    const [from, setFrom] = useState((periodo || todayDateInput()).slice(0, 7));
    const [months, setMonths] = useState('6');
    const [amountValid, setAmountValid] = useState(true);
    const [amount, setAmount] = useState(String(montoMensual));
    const [date, setDate] = useState(todayDateInput());
    const [reference, setReference] = useState('');
    const [received, setReceived] = useState(false);
    const [busy, setBusy] = useState(false);
    const sending = useRef(false);
    const [error, setError] = useState('');
    const [toCancel, setToCancel] = useState<number | null>(null);
    const endpoint = `/liquidaciones/contrato/${contractId}/anticipos`;
    useEffect(() => {
        let active = true;
        rentPrepaymentService.list(contractId).then(value => { if (active) setRows(value); }).catch(e => { if (active) setError(e.message); }).finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [contractId]);
    const refresh = async () => { setRows(await rentPrepaymentService.list(contractId)); await onChanged(); };
    const submit = async (data: Parameters<typeof rentPrepaymentService.create>[1]) => {
        if (sending.current) return;
        sending.current = true; setBusy(true); setError('');
        try {
            await rentPrepaymentService.create(contractId, data);
            setForm(false); setReceived(false); await refresh(); toast.success('Anticipo registrado. Los meses cubiertos se aplican sin movimientos de caja.');
        } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo registrar el anticipo'); }
        finally { sending.current = false; setBusy(false); }
    };
    return <details className="ui-panel p-4" data-testid="rent-prepayment-panel">
        <summary className="cursor-pointer font-semibold text-indigo-900">Alquileres anticipados recibidos por el propietario</summary>
        <p className="mt-3 text-sm text-gray-700">Cubre únicamente el alquiler de los meses indicados. La administración y los gastos se liquidan cada mes. Este registro documenta dinero que el propietario ya recibió.</p>
        {loading && <p className="mt-2 text-sm">Cargando anticipos…</p>}
        {rows.map(row => <div key={row.id} className="mt-3 rounded-lg border border-indigo-100 p-3 text-sm">
            <p className="font-semibold">{formatMonthYear(row.periodoDesde)} a {formatMonthYear(row.periodoHasta)} · {formatCurrencyWithCents(Number(row.montoTotal), row.moneda)}{row.anuladoEn ? ' · Anulado' : ''}</p>
            <p>{formatCurrencyWithCents(Number(row.montoMensual), row.moneda)} por mes · Recibido por {row.propietarioNombre} el {formatDate(row.fechaPago)}</p>
            <p className="break-words text-gray-600">{row.observaciones}</p>
            {row.motivoAnulacion && <p className="text-red-800">{row.motivoAnulacion}</p>}
            {canEdit && hasPermission(user, 'pagos.eliminar') && !row.anuladoEn && <button type="button" onClick={() => setToCancel(row.id)} className="mt-2 text-sm font-semibold text-red-800">Anular anticipo</button>}
        </div>)}
        {canEdit && !form && <button type="button" onClick={() => setForm(true)} className="ui-button ui-button-secondary mt-3">Registrar alquiler anticipado</button>}
        {form && <form onSubmit={event => { event.preventDefault(); void submit({ periodoDesde: `${from}-01`, meses: Number(months), montoMensual: Number(amount), moneda, fechaPago: date, observaciones: reference.trim(), recibidoPorPropietario: true }); }} className="mt-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-semibold">Primer mes cubierto<input type="month" required value={from} onChange={e => setFrom(e.target.value)} className="ui-field mt-1 w-full" /></label>
                <label className="text-sm font-semibold">Cantidad de meses<input type="number" required min="1" max="60" step="1" value={months} onChange={e => setMonths(e.target.value)} className="ui-field mt-1 w-full" /></label>
                <label className="text-sm font-semibold">Importe mensual cubierto ({moneda})<NumericInput required min="0.01" value={amount} onChange={value => setAmount(String(value))} onValidityChange={setAmountValid} className="ui-field mt-1 w-full" /></label>
                <label className="text-sm font-semibold">Fecha del pago anticipado<input type="date" required max={todayDateInput()} value={date} onChange={e => setDate(e.target.value)} className="ui-field mt-1 w-full" /></label>
            </div>
            <label className="block text-sm font-semibold">Referencia o aclaración<textarea required maxLength={1000} value={reference} onChange={e => setReference(e.target.value)} className="ui-field mt-1 w-full" placeholder="Por ejemplo: transferencia recibida por el propietario, comprobante…" /></label>
            <p className="font-semibold text-indigo-900">Total anticipado: {amountValid && Number(months) > 0 ? formatCurrencyWithCents(Math.round(Number(amount) * 100) * Number(months) / 100, moneda) : '—'}</p>
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={received} onChange={e => setReceived(e.target.checked)} className="mt-1" />El propietario ya recibió este importe. Los honorarios se cobrarán por separado cada mes.</label>
            <FinancialRetryNotice endpoint={endpoint} disabled={busy} onRetry={body => void submit(JSON.parse(body))} />
            <div className="flex flex-wrap gap-2"><button disabled={busy || !received} className="ui-button ui-button-primary">{busy ? 'Guardando…' : 'Guardar anticipo'}</button><button type="button" disabled={busy} onClick={() => setForm(false)} className="ui-button ui-button-secondary">Cancelar</button></div>
        </form>}
        {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
        <ReversalModal isOpen={toCancel !== null} title="Anular alquiler anticipado" description="Se restituirán los saldos de los meses cubiertos. Los períodos con cobros, pagos o ajustes deben revisarse antes." onClose={() => setToCancel(null)} onConfirm={async motivo => { if (toCancel) { await rentPrepaymentService.cancel(toCancel, motivo); await refresh(); } }} />
    </details>;
}
