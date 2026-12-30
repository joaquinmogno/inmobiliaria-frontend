import { useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { hasPermission } from '../../utils/permissions';
import { formatCurrencyWithCents } from '../../utils/currency';
import { formatDate } from '../../utils/date';
import type { Liquidacion } from '../../services/liquidaciones.service';
import { rentPrepaymentService } from '../../services/rent-prepayment.service';
import PaymentModal from '../../components/PaymentModal';
import ReversalModal from '../../components/ReversalModal';
import { getCurrencySummaries } from './liquidation-detail.model';

export default function OwnerCollections({ liquidacion, onChanged }: { liquidacion: Liquidacion; onChanged: () => Promise<void> }) {
    const { user } = useAuth();
    const [open, setOpen] = useState(false);
    const [reversal, setReversal] = useState<number | null>(null);
    const summaries = useMemo(() => getCurrencySummaries(liquidacion), [liquidacion]);
    const balances = useMemo(() => summaries.map(s => ({ moneda: s.moneda, saldo: s.saldoACobrarPropietario || 0 })), [summaries]);
    if (!Number(liquidacion.montoAlquilerAnticipado)) return null;
    return <section className="ui-panel border-indigo-200 bg-indigo-50/40 p-4" data-testid="owner-collections">
        <h2 className="font-semibold text-indigo-950">Administración y gastos a cobrar al propietario</h2>
        <p className="mt-1 text-sm text-gray-700">El alquiler ya fue recibido por el propietario. Los cobros que registres acá ingresan a caja y cancelan este saldo.</p>
        <div className="mt-3 flex flex-wrap gap-4">{summaries.map(s => <div key={s.moneda}>
            <p className="text-xs text-gray-600">Pendiente del propietario ({s.moneda})</p><p className="text-xl font-semibold text-indigo-900">{formatCurrencyWithCents(s.saldoACobrarPropietario || 0, s.moneda)}</p>
            <p className="text-sm text-gray-600">Cobrado: {formatCurrencyWithCents(s.cobradoPropietario || 0, s.moneda)}</p>
        </div>)}</div>
        {liquidacion.estado === 'BORRADOR' && <p className="mt-3 text-sm text-gray-700">Confirmá la liquidación para registrar el cobro al propietario.</p>}
        {liquidacion.estado === 'CONFIRMADA' && balances.some(b => b.saldo > 0) && hasPermission(user, 'pagos.crear') && <button type="button" onClick={() => setOpen(true)} className="ui-button ui-button-primary mt-3">Registrar cobro al propietario</button>}
        {(liquidacion.cobrosPropietario || []).map(row => <div key={row.id} className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-indigo-100 pt-3 text-sm">
            <div><p>{formatDate(row.fechaPago)} · {formatCurrencyWithCents(Number(row.monto), row.moneda)} · {row.movimientoCaja.metodoPago}{row.anuladoEn ? ' · Anulado' : ''}</p>
                {row.movimientoCaja.comprobante && <p>Referencia: {row.movimientoCaja.comprobante}</p>}{row.movimientoCaja.observaciones && <p>{row.movimientoCaja.observaciones}</p>}{row.motivoAnulacion && <p className="text-red-800">{row.motivoAnulacion}</p>}</div>
            {!row.anuladoEn && hasPermission(user, 'pagos.eliminar') && <button type="button" className="font-semibold text-red-800" onClick={() => setReversal(row.id)}>Anular cobro</button>}
        </div>)}
        <PaymentModal liquidacion={liquidacion} ownerCollection isOpen={open} onClose={() => setOpen(false)} operationEndpoint={`/liquidaciones/${liquidacion.id}/cobros-propietario`} payerLabel="Cobro al propietario · administración y gastos" moneda={liquidacion.moneda} currencyBalances={balances} targetLabel={`los honorarios y gastos del propietario en esta liquidación`} onSave={async payment => {
            try {
                const { cuotasImputadas: _cuotas, ...data } = payment;
                await rentPrepaymentService.collect(liquidacion.id, data); setOpen(false); await onChanged(); toast.success('Cobro al propietario registrado en caja'); return true;
            } catch (e) { toast.error(e instanceof Error ? e.message : 'No se pudo registrar el cobro'); return false; }
        }} />
        <ReversalModal isOpen={reversal !== null} onClose={() => setReversal(null)} title="Anular cobro al propietario" description="Se revertirá el ingreso de caja y volverá a quedar pendiente el saldo del propietario." onConfirm={async motivo => { if (reversal) { await rentPrepaymentService.reverseCollection(liquidacion.id, reversal, motivo); await onChanged(); } }} />
    </section>;
}
