import NumericInput from '../../components/NumericInput';
import { useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import PaymentModal from '../../components/PaymentModal';
import FinancialRetryNotice from '../../components/FinancialRetryNotice';
import ReversalModal from '../../components/ReversalModal';
import { pagosService, type RentAccount, type RentAccountPeriod } from '../../services/pagos.service';
import type { Liquidacion } from '../../services/liquidaciones.service';
import { formatCurrencyWithCents } from '../../utils/currency';
import { formatDate, formatMonthYear } from '../../utils/date';

function AllocationForm({ period, viewedId, onChanged }: { period: RentAccountPeriod; viewedId: number; onChanged: () => Promise<void> }) {
    const parts = period.partidas.filter(p => !p.anulado);
    const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(parts.map(p => [`${p.tipo}:${p.id}`, p.alquiler == null ? '' : String(p.alquiler)])));
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const endpoint = `/pagos/cuenta-alquiler/${period.id}/imputaciones`;
    const save = async (data: Parameters<typeof pagosService.imputarAlquiler>[1]) => {
        setBusy(true); setError('');
        try { await pagosService.imputarAlquiler(period.id, data); toast.success('Imputaciones de alquiler guardadas'); await onChanged(); }
        catch (e) { setError(e instanceof Error ? e.message : 'No se pudo guardar la imputación'); }
        finally { setBusy(false); }
    };
    return <form className="mt-3 space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3" onSubmit={event => {
        event.preventDefault();
        const allocations = parts.map(p => ({ tipo: p.tipo, id: p.id, montoAlquiler: Number(values[`${p.tipo}:${p.id}`]) }));
        if (parts.some(p => values[`${p.tipo}:${p.id}`] === '' || !Number.isFinite(Number(values[`${p.tipo}:${p.id}`])))) { setError('Indicá cuánto corresponde al alquiler en cada importe; usá 0 si es otro concepto.'); return; }
        void save({ version: period.version, motivo: reason, partidas: allocations, liquidacionConsultaId: viewedId === period.id ? undefined : viewedId });
    }}>
        <p className="text-sm">Indicá la parte de alquiler de cada importe. El resto corresponde a otros conceptos. Esta revisión conserva los cobros y la caja existentes.</p>
        <FinancialRetryNotice endpoint={endpoint} disabled={busy} onRetry={body => void save(JSON.parse(body))} />
        {error && <p role="alert" className="text-sm font-semibold text-red-800">{error}</p>}
        <fieldset disabled={busy} className="space-y-3">
            {parts.map(p => <label key={`${p.tipo}:${p.id}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="min-w-0">{p.descripcion} · {formatDate(p.fecha)} · {formatCurrencyWithCents(p.maximoAlquiler, period.moneda)} disponibles para imputar</span>
                <span className="flex items-center gap-2">Alquiler<NumericInput aria-label={`Alquiler de ${p.tipo.toLowerCase()} ${p.id}`} className="w-32 rounded border border-gray-300 bg-white p-2" min="0" max={p.maximoAlquiler} required value={values[`${p.tipo}:${p.id}`] ?? ''} onChange={value => setValues(current => ({ ...current, [`${p.tipo}:${p.id}`]: String(value) }))} /></span>
            </label>)}
            <label className="block text-sm">Motivo de la imputación<input required minLength={5} maxLength={1000} value={reason} onChange={event => setReason(event.target.value)} className="mt-1 w-full rounded border border-gray-300 bg-white p-2" /></label>
            <button className="ui-button ui-button-secondary" type="submit">{busy ? 'Guardando…' : 'Guardar imputaciones'}</button>
        </fieldset>
    </form>;
}

export default function RentAccountPanel({ account, error, liquidacion, canCollect, canReverse, onChanged }: {
    account: RentAccount | null; error: string | null; liquidacion: Liquidacion; canCollect: boolean; canReverse: boolean; onChanged: () => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [review, setReview] = useState<number | null>(null);
    const [reversal, setReversal] = useState<number | null>(null);
    const [result, setResult] = useState<Array<{ pagoId: number; periodo: string; monto: number }> | null>(null);
    const balances = useMemo(() => account ? [{ moneda: account.moneda, saldo: account.totalPendiente || 0 }] : [], [account]);
    const money = (value: number | null) => value == null ? 'Por discriminar' : formatCurrencyWithCents(value, account?.moneda || liquidacion.moneda);
    if (!account) return error ? <section className="ui-panel p-4" aria-label="Deuda de alquiler"><p role="alert" className="text-sm text-red-800">{error}</p><button type="button" className="ui-button ui-button-secondary mt-2" onClick={() => void onChanged()}>Reintentar consulta de alquiler</button></section> : null;
    if (account.borrador && account.periodos.length === 0) return null;
    return <section data-testid="rent-account" className="ui-panel min-w-0 p-4" aria-labelledby="rent-account-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="rent-account-title" className="font-semibold text-gray-950">Deuda de alquiler</h2>
            {canCollect && liquidacion.estado !== 'ANULADA' && !account.revisar && (account.totalPendiente || 0) > 0 && <button type="button" className="ui-button ui-button-primary" onClick={() => setOpen(true)}>Registrar abono de alquiler</button>}
        </div>
        <dl className="mt-3 grid gap-3 text-sm min-[460px]:grid-cols-3">
            {[['Deuda de meses anteriores', account.deudaAnterior], ['Saldo de alquiler de este mes', account.saldoMes], ['Total de alquiler pendiente', account.totalPendiente]].map(([label, value]) => <div key={String(label)}><dt className="text-xs text-gray-600">{label}</dt><dd className="mt-1 break-words text-lg font-semibold tabular-nums">{money(value as number | null)}</dd></div>)}
        </dl>
        {account.borrador && <p className="mt-2 text-xs text-gray-600">El alquiler de este borrador se incorporará al saldo al confirmar la liquidación.</p>}
        {account.revisar && <p role="status" className="mt-2 text-sm font-semibold text-amber-900">Hay importes que necesitan separar alquiler de otros conceptos. Revisalos en el detalle para conocer y cobrar el saldo exacto.</p>}
        <details open={account.revisar || undefined} className="mt-3 border-t border-slate-100 pt-2">
            <summary className="cursor-pointer py-2 text-sm font-semibold text-indigo-800">Ver meses, abonos e imputaciones</summary>
            {account.periodos.length === 0 && <p className="text-sm text-gray-600">Todavía no hay alquileres confirmados hasta este período.</p>}
            {account.periodos.map(period => <div key={`${period.id}:${period.version}`} className="mt-2 rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold capitalize">{formatMonthYear(period.periodo)}</h3><strong>{period.revisar ? 'Revisar imputaciones' : (period.saldo || 0) > 0 ? `Pendiente ${money(period.saldo)}` : 'Saldado'}</strong></div>
                <p className="mt-1 text-xs text-gray-600">Vencimiento: {formatDate(period.vencimiento)}{period.canceladoEn && ` · Saldado el ${formatDate(period.canceladoEn)}`}</p>
                {period.anticipo > 0 && <p className="mt-1">Cubierto por anticipo: {money(period.anticipo)}</p>}
                {period.credito > 0 && <p className="mt-1">Crédito aplicado al alquiler: {money(period.credito)}</p>}
                {period.partidas.filter(p => p.tipo === 'PAGO').map(p => <div key={p.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"><span>{formatDate(p.fecha)} · Cobro {money(p.monto)} · Alquiler {money(p.alquiler)}{p.anulado && ' · Anulado'}</span>{!p.anulado && canReverse && <button type="button" className="text-sm font-semibold text-red-800 underline" onClick={() => setReversal(p.id)}>Anular abono #{p.id}</button>}</div>)}
                {canCollect && period.partidas.some(p => !p.anulado) && <button type="button" className="mt-2 py-1 text-sm font-semibold text-indigo-800 underline" onClick={() => setReview(review === period.id ? null : period.id)}>{review === period.id ? 'Cerrar revisión' : 'Revisar imputaciones'}</button>}
                {review === period.id && <AllocationForm period={period} viewedId={account.liquidacionId} onChanged={async () => { setReview(null); await onChanged(); }} />}
            </div>)}
        </details>
        {result && <div role="status" className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm"><p className="font-semibold">Abono registrado</p>{result.map(p => <p key={p.pagoId}>#{p.pagoId} · <span className="capitalize">{formatMonthYear(p.periodo)}</span>: {money(p.monto)}</p>)}</div>}
        <PaymentModal liquidacion={liquidacion} isOpen={open} onClose={() => setOpen(false)} payerLabel="Abono de alquiler · deuda acumulada" operationScope={`contrato-${account.contratoId}`} moneda={account.moneda} currencyBalances={balances} targetLabel={`los alquileres pendientes hasta ${formatMonthYear(account.periodo)}`} rentPeriods={account.periodos.filter(p => !p.revisar && (p.saldo || 0) > 0).map(p => ({ periodo: p.periodo, saldo: p.saldo || 0 }))} agreedMethod={liquidacion.contrato?.modalidadCobroInquilino} onSave={async payment => {
            try {
                const original = payment as typeof payment & { huellaCuenta?: string };
                const saved = await pagosService.registrarPago({ ...payment, contratoId: account.contratoId, aplicacion: 'ALQUILER_ACUMULADO', hastaLiquidacionId: account.liquidacionId, huellaCuenta: original.huellaCuenta || account.huella });
                setResult(saved.distribucion || null); setOpen(false); await onChanged(); return true;
            } catch (e) { toast.error(e instanceof Error ? e.message : 'No se pudo registrar el abono'); await onChanged(); return false; }
        }} />
        <ReversalModal isOpen={reversal != null} onClose={() => setReversal(null)} title="Anular abono de alquiler" description="El cobro seguirá en el historial y su importe volverá a quedar pendiente en el mes al que fue aplicado." onConfirm={async motivo => {
            if (!reversal) return;
            await pagosService.anular(reversal, motivo, liquidacion.estado === 'CONFIRMADA' ? account.liquidacionId : undefined); setReversal(null); setResult(null); await onChanged();
        }} />
    </section>;
}
