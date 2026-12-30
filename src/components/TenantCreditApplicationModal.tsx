import { useFinancialSubmit } from '../features/liquidations/useFinancialSubmit';
import { pendingFinancialRequest } from '../services/financial-retry';
import FinancialRetryNotice from './FinancialRetryNotice';
import NumericInput from './NumericInput';
import { formatNumber } from '../utils/number';
import { formatMonthYear } from '../utils/date';
import { Fragment, useState } from 'react';
import { Dialog, Transition } from '@headlessui/react';
import { formatCurrencyWithCents, type Moneda } from '../utils/currency';

export default function TenantCreditApplicationModal({
  isOpen, onClose, onApply, creditId, saldo, moneda, debtTargets
}: {
  isOpen: boolean;
  onClose: () => void;
  onApply: (data: { creditId: number; liquidacionDestinoId: number; monto: number }) => Promise<void>;
  creditId: number;
  saldo: number;
  moneda: Moneda;
  debtTargets: Array<{ id: number; periodo: string; deuda: number }>;
}) {
  const [targetId, setTargetId] = useState('');
  const target = debtTargets.find(item => item.id === Number(targetId));
  const maximum = Math.min(saldo, target?.deuda || 0);
  const [amount, setAmount] = useState('');
  const [valid, setValid] = useState(true);
  const endpoint = `/liquidaciones/creditos-inquilino/${creditId}/aplicar`;
  const { busy, submit: apply } = useFinancialSubmit(onApply);
  const pending = pendingFinancialRequest(endpoint);
  const remaining = (balance: number) => formatCurrencyWithCents((Math.round(balance * 100) - Math.round(Number(amount) * 100)) / 100, moneda);
  const canApply = valid && !!target && Number(amount) > 0 && Number(amount) <= maximum && !pending && !busy;

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const value = Number(amount);
    if (!canApply || !target) return;
    void apply({ creditId, liquidacionDestinoId: target.id, monto: value });
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[70]" onClose={() => !busy && onClose()}>
        <div className="ui-backdrop-enter fixed inset-0 bg-black/30" />
        <div className="fixed inset-0 grid min-h-0 grid-rows-[minmax(0,1fr)] place-items-center overflow-hidden p-4">
          <Dialog.Panel className="ui-modal-enter modal-scroll max-h-full w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <Dialog.Title className="text-xl font-semibold text-gray-950">Aplicar saldo a favor</Dialog.Title>
            <p className="mt-1 text-sm text-gray-600">Disponible: {moneda} {saldo.toLocaleString('es-AR', { minimumFractionDigits: 2 })}. No genera un nuevo movimiento de caja.</p>
            <FinancialRetryNotice endpoint={endpoint} moneda={moneda} disabled={busy} onRetry={body => void apply({ ...JSON.parse(body), creditId })} />
            <form onSubmit={submit} className="mt-5 space-y-4">
              <label className="block text-sm font-bold">Liquidación pendiente
                <select required disabled={busy || !!pending} value={targetId} onChange={event => { setTargetId(event.target.value); setAmount(''); setValid(true); }} className="mt-1 w-full rounded-lg border p-2">
                  <option value="">Seleccionar liquidación</option>
                  {debtTargets.map(targetItem => <option key={targetItem.id} value={targetItem.id}>Período {formatMonthYear(targetItem.periodo)} · pendiente {moneda} {targetItem.deuda.toLocaleString('es-AR', { minimumFractionDigits: 2 })}</option>)}
                </select>
              </label>
              <div>
                <label htmlFor="credit-amount" className="block text-sm font-bold">Importe a compensar</label>
                <NumericInput id="credit-amount" key={targetId} required disabled={!target || busy || !!pending} min="0.01" max={maximum} placeholder={formatNumber(maximum)} value={amount} onValidityChange={setValid} onChange={value => setAmount(String(value))} className="mt-1 w-full rounded-lg border p-2" />
              </div>
              {canApply && target && <div aria-live="polite" className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-950">
                <p>Deuda después de compensar <strong>{remaining(target.deuda)}</strong></p>
                <p>Saldo a favor restante <strong>{remaining(saldo)}</strong></p>
              </div>}
              <div className="flex flex-wrap justify-end gap-3">
                <button type="button" disabled={busy} onClick={onClose} className="rounded-lg px-4 py-2 font-bold">Cancelar</button>
                <button disabled={!canApply} className="rounded-lg bg-indigo-600 px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:bg-gray-400">Aplicar saldo</button>
              </div>
            </form>
          </Dialog.Panel>
        </div>
      </Dialog>
    </Transition>
  );
}
