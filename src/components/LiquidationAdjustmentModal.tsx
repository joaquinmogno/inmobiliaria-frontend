import { useFinancialSubmit } from '../features/liquidations/useFinancialSubmit';
import { pendingFinancialRequest } from '../services/financial-retry';
import FinancialRetryNotice from './FinancialRetryNotice';
import NumericInput from './NumericInput';
import { Fragment, useEffect, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { formatCurrencyWithCents } from '../utils/currency';
import { adjustmentPreview, type CurrencySummary } from '../features/liquidations/adjustment-preview';
import { OUTGOING_PAYMENT_METHOD_OPTIONS, type OutgoingPaymentMethod } from '../services/credit-cards.service';
import CreditCardSelector from './CreditCardSelector';
import { todayDateInput, formatMonthYear } from '../utils/date';
import { cuentasBancariasService, type CuentaBancaria } from '../services/cuentas-bancarias.service';

type CreditDestination = 'DEVOLUCION' | 'SALDO_A_FAVOR' | 'COMPENSACION';

type AdjustmentPayload = {
  expectedVersion?: number;
  tipo: 'CREDITO' | 'DEBITO';
  concepto: string;
  motivo: string;
  montoInquilino: number;
  montoPropietario: number;
  destinoCredito?: CreditDestination;
  liquidacionDestinoId?: number;
  fechaDevolucion?: string;
  metodoDevolucion?: OutgoingPaymentMethod;
  tarjetaIdDevolucion?: number;
  cuentaBancariaIdDevolucion?: number;
  observacionesDevolucion?: string;
};

export default function LiquidationAdjustmentModal({
  isOpen, onClose, onSave, liquidacionId, version, summary, debtTargets
}: {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: AdjustmentPayload) => Promise<void>;
  liquidacionId: number;
  version?: number;
  summary: CurrencySummary;
  debtTargets: Array<{ id: number; periodo: string; deuda: number }>;
}) {
  const [tipo, setTipo] = useState<'CREDITO' | 'DEBITO'>('CREDITO');
  const [concepto, setConcepto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [montoInquilino, setMontoInquilino] = useState('');
  const [montoPropietario, setMontoPropietario] = useState('');
  const [destinoCredito, setDestinoCredito] = useState<CreditDestination>('SALDO_A_FAVOR');
  const [liquidacionDestinoId, setLiquidacionDestinoId] = useState('');
  const [fechaDevolucion, setFechaDevolucion] = useState(() => todayDateInput());
  const [metodoDevolucion, setMetodoDevolucion] = useState<OutgoingPaymentMethod>('EFECTIVO');
  const [tarjetaIdDevolucion, setTarjetaIdDevolucion] = useState('');
  const requiresBank = ['TRANSFERENCIA', 'CHEQUE'].includes(metodoDevolucion);
  const [observacionesDevolucion, setObservacionesDevolucion] = useState('');
  const [cuentaBancariaIdDevolucion, setCuentaBancariaIdDevolucion] = useState('');
  const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    void cuentasBancariasService.getAll().then(setCuentasBancarias).catch(() => setCuentasBancarias([]));
  }, [isOpen]);

  const [validTenant, setValidTenant] = useState(true);
  const [validOwner, setValidOwner] = useState(true);
  const { busy, submit: save } = useFinancialSubmit(onSave);
  const endpoint = `/liquidaciones/${liquidacionId}/ajustes`;
  const pending = pendingFinancialRequest(endpoint);
  const moneda = summary.moneda;
  const money = (value: number) => formatCurrencyWithCents(value, moneda);
  const tenantAmount = Number(montoInquilino);
  const ownerAmount = Number(montoPropietario);
  const hasAmounts = validTenant && validOwner && (tenantAmount > 0 || ownerAmount > 0);
  const preview = adjustmentPreview(summary, tipo, tenantAmount, ownerAmount);
  const excess = hasAmounts && !preview.error ? preview.excess : 0;
  const compensationTargets = debtTargets.filter(target => target.deuda >= excess);
  const compensation = compensationTargets.find(target => target.id === Number(liquidacionDestinoId));
  const missingDestination = excess > 0 && (
    (destinoCredito === 'COMPENSACION' && !compensation) ||
    (destinoCredito === 'DEVOLUCION' && (requiresBank ? !cuentaBancariaIdDevolucion : metodoDevolucion === 'TARJETA_CREDITO' && !tarjetaIdDevolucion))
  );
  const canSave = hasAmounts && !preview.error && !missingDestination && !pending && !busy;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSave) return;
    const data: AdjustmentPayload = {
      expectedVersion: version,
      tipo,
      concepto,
      motivo,
      montoInquilino: tenantAmount,
      montoPropietario: ownerAmount
    };
    if (excess > 0) {
      data.destinoCredito = destinoCredito;
      if (destinoCredito === 'COMPENSACION') data.liquidacionDestinoId = Number(liquidacionDestinoId);
      if (destinoCredito === 'DEVOLUCION') {
        data.fechaDevolucion = fechaDevolucion;
        data.metodoDevolucion = metodoDevolucion;
        if (metodoDevolucion === 'TARJETA_CREDITO') data.tarjetaIdDevolucion = Number(tarjetaIdDevolucion);
        if (requiresBank) data.cuentaBancariaIdDevolucion = Number(cuentaBancariaIdDevolucion);
        data.observacionesDevolucion = observacionesDevolucion || undefined;
      }
    }
    void save(data);
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[70]" onClose={() => !busy && onClose()}>
        <div className="ui-backdrop-enter fixed inset-0 bg-black/30" />
        <div className="fixed inset-0 overflow-hidden p-4">
          <div className="flex h-full min-h-0 items-center justify-center">
            <Dialog.Panel className="ui-modal-enter modal-scroll max-h-full w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
              <Dialog.Title className="text-xl font-semibold text-gray-950">Emitir ajuste de liquidación</Dialog.Title>
              <p className="mt-1 text-sm text-gray-600">El ajuste conserva su motivo e historial. Si reduce una liquidación ya cobrada, definí cómo se resuelve el excedente.</p>
              <FinancialRetryNotice endpoint={endpoint} moneda={moneda} disabled={busy} onRetry={body => void save(JSON.parse(body))} />
              <form onSubmit={submit} className="mt-5 space-y-4">
                <fieldset disabled={busy || !!pending} className="min-w-0 space-y-4">
                  <label className="block text-sm font-bold">Tipo
                    <select value={tipo} onChange={event => setTipo(event.target.value as 'CREDITO' | 'DEBITO')} className="mt-1 w-full rounded-lg border p-2">
                      <option value="CREDITO">Nota de crédito — reduce saldo</option>
                      <option value="DEBITO">Nota de débito — aumenta saldo</option>
                    </select>
                  </label>
                  <label className="block text-sm font-bold">Concepto
                    <input required maxLength={255} value={concepto} onChange={event => setConcepto(event.target.value)} className="mt-1 w-full rounded-lg border p-2" />
                  </label>
                  <fieldset className="grid gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:grid-cols-2">
                    <legend className="px-1 text-sm font-semibold text-gray-900">Importes documentados ({moneda})</legend>
                    <p className="sm:col-span-2 text-xs text-gray-600">Informá una o ambas partes. Los importes siempre son positivos: la nota de crédito reduce y la de débito aumenta los saldos.</p>
                    <div className="min-w-0">
                      <label htmlFor="adjustment-inquilino" className="block text-sm font-bold">Inquilino</label>
                      <NumericInput id="adjustment-inquilino" min="0" value={montoInquilino} onChange={value => setMontoInquilino(String(value))} onValidityChange={setValidTenant} placeholder="0,00" className="mt-1 w-full rounded-lg border bg-white p-2" />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor="adjustment-propietario" className="block text-sm font-bold">Propietario</label>
                      <NumericInput id="adjustment-propietario" min="0" value={montoPropietario} onChange={value => setMontoPropietario(String(value))} onValidityChange={setValidOwner} placeholder="0,00" className="mt-1 w-full rounded-lg border bg-white p-2" />
                    </div>
                  </fieldset>
                  <label className="block text-sm font-bold">Motivo
                    <textarea required minLength={5} maxLength={1000} value={motivo} onChange={event => setMotivo(event.target.value)} className="mt-1 w-full rounded-lg border p-2" />
                  </label>

                  {hasAmounts && <section aria-live="polite" className="space-y-1 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-950 tabular-nums">
                    <h3 className="font-bold">Saldos antes y después · {moneda}</h3>
                    {preview.error ? <p role="alert" className="text-red-800">{preview.error}</p> : <>
                      <p>Deuda del inquilino <strong>{money(summary.saldoInquilino)} → {money(preview.tenantBalance)}</strong></p>
                      <p>A entregar al propietario <strong>{money(summary.saldoPropietario)} → {money(preview.ownerBalance)}</strong></p>
                      {!!summary.alquilerAnticipado && <p>A cobrar al propietario <strong>{money(summary.saldoACobrarPropietario || 0)} → {money(preview.ownerReceivable)}</strong></p>}
                      {preview.released > 0 && <p>Se restituyen {money(preview.released)} al saldo a favor original.</p>}
                    </>}
                  </section>}
                  {excess > 0 && (
                    <fieldset className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                      <legend className="px-1 text-sm font-semibold text-amber-950">El inquilino quedará con {moneda} {excess.toLocaleString('es-AR', { minimumFractionDigits: 2 })} a favor</legend>
                      <p className="text-xs text-amber-900">El importe ya fue cobrado. Elegí su destino para que no quede una diferencia sin resolver.</p>
                      <label className="block text-sm font-bold">Resolver como
                        <select value={destinoCredito} onChange={event => { setDestinoCredito(event.target.value as CreditDestination); setLiquidacionDestinoId(''); }} className="mt-1 w-full rounded-lg border bg-white p-2">
                          <option value="SALDO_A_FAVOR">Saldo a favor para una próxima liquidación</option>
                          <option value="DEVOLUCION">Devolución al inquilino</option>
                          <option value="COMPENSACION" disabled={compensationTargets.length === 0}>Compensar otra liquidación pendiente</option>
                        </select>
                      </label>
                      {destinoCredito === 'COMPENSACION' && (
                        <label className="block text-sm font-bold">Liquidación a compensar
                          <select required value={liquidacionDestinoId} onChange={event => setLiquidacionDestinoId(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2">
                            <option value="">Seleccionar liquidación</option>
                            {compensationTargets.map(target => <option key={target.id} value={target.id}>Período {formatMonthYear(target.periodo)} · pendiente {moneda} {target.deuda.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</option>)}
                          </select>
                        </label>
                      )}
                      {destinoCredito === 'COMPENSACION' && compensation && <p className="text-sm">Deuda de destino {money(compensation.deuda)} → {money((Math.round(compensation.deuda * 100) - Math.round(excess * 100)) / 100)}</p>}
                      {destinoCredito === 'DEVOLUCION' && <>
                        <div className="grid grid-cols-2 gap-3">
                          <label className="block text-sm font-bold">Fecha
                            <input required type="date" max={todayDateInput()} value={fechaDevolucion} onChange={event => setFechaDevolucion(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2" />
                          </label>
                          <label className="block text-sm font-bold">Medio
                            <select value={metodoDevolucion} onChange={event => { setMetodoDevolucion(event.target.value as OutgoingPaymentMethod); if (event.target.value === 'EFECTIVO') setCuentaBancariaIdDevolucion(''); }} className="mt-1 w-full rounded-lg border bg-white p-2">
                              {OUTGOING_PAYMENT_METHOD_OPTIONS.map(method => <option key={method.value} value={method.value}>{method.label}</option>)}
                            </select>
                          </label>
                        </div>
                        {metodoDevolucion === 'TARJETA_CREDITO' && <CreditCardSelector scope="CAJA" value={tarjetaIdDevolucion} onChange={setTarjetaIdDevolucion} />}
                        {requiresBank && <label className="block text-sm font-bold">Cuenta bancaria de origen
                          <select required value={cuentaBancariaIdDevolucion} onChange={event => setCuentaBancariaIdDevolucion(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2">
                            <option value="">Seleccionar cuenta</option>
                            {cuentasBancarias.filter(cuenta => cuenta.moneda === moneda).map(cuenta => <option key={cuenta.id} value={cuenta.id}>{cuenta.banco} — {cuenta.nombre}</option>)}
                          </select>
                        </label>}
                        <label className="block text-sm font-bold">Referencia u observación
                          <input maxLength={1000} value={observacionesDevolucion} onChange={event => setObservacionesDevolucion(event.target.value)} className="mt-1 w-full rounded-lg border bg-white p-2" />
                        </label>
                      </>}
                    </fieldset>
                  )}
                </fieldset>
                <div className="flex flex-wrap justify-end gap-3">
                  <button type="button" disabled={busy} onClick={onClose} className="rounded-lg px-4 py-2 font-bold">Cancelar</button>
                  <button disabled={!canSave} className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-400">{busy ? 'Procesando…' : 'Emitir ajuste'}</button>
                </div>
              </form>
            </Dialog.Panel>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
