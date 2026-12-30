import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { useState, type FormEvent } from 'react';
import { formatCurrencyWithCents, type Moneda } from '../utils/currency';
import { formatMonthYear } from '../utils/date';
import { formatNumber, parseNumber } from '../utils/number';

interface Props {
    label: string;
    period: string;
    currency: Moneda;
    balance: number;
    onClose: () => void;
    onConfirm: (amount: number, reason?: string) => Promise<void>;
}

export default function CashClosingDialog({ label, period, currency, balance, onClose, onConfirm }: Props) {
    const [amount, setAmount] = useState(() => formatNumber(balance));
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const parsed = parseNumber(amount);
    const difference = parsed.value === undefined ? undefined
        : (Math.round(parsed.value * 100) - Math.round(balance * 100)) / 100;
    const valid = parsed.value !== undefined && (difference === 0 || !!reason.trim());
    const money = (value: number) => formatCurrencyWithCents(value, currency);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (busy || !valid || parsed.value === undefined) return;
        setBusy(true);
        setError('');
        try {
            await onConfirm(parsed.value, difference ? reason.trim() : undefined);
            onClose();
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No se pudo cerrar la cuenta.');
        } finally { setBusy(false); }
    };

    return <Dialog open onClose={() => !busy && onClose()} className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
        <DialogPanel data-modal-panel className="flex max-h-[100dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-h-[90dvh] sm:rounded-2xl">
            <form id="cash-closing-form" onSubmit={submit} className="modal-scroll flex-1 space-y-4 p-5 text-sm">
                <div>
                    <DialogTitle className="text-lg font-bold break-words">Cerrar {label}</DialogTitle>
                    <p>{formatMonthYear(period)} · {currency}</p>
                </div>
                <p>Saldo de sistema <strong>{money(balance)}</strong></p>
                <div>
                    <label htmlFor="closing-amount" className="block font-medium">Saldo contado o declarado</label>
                    <div className="mt-1 flex gap-2">
                        <input id="closing-amount" required type="text" inputMode="decimal" autoComplete="off" placeholder="1.000,50"
                            value={amount} onChange={event => setAmount(event.target.value)} disabled={busy}
                            aria-invalid={!!parsed.error} aria-describedby="closing-preview"
                            className="min-h-11 min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-base" />
                        <button type="button" aria-label="Cambiar signo del saldo" disabled={busy}
                            onClick={() => setAmount(value => value.startsWith('-') ? value.slice(1) : '-' + value)}
                            className="min-h-11 min-w-11 rounded-lg border border-gray-300 text-lg font-bold">±</button>
                    </div>
                </div>
                <div id="closing-preview" aria-live="polite" className="space-y-1 rounded-lg bg-slate-50 p-3 tabular-nums">
                    {parsed.value === undefined || difference === undefined
                        ? <p className="text-red-800">{parsed.error}</p>
                        : <><p>Importe declarado <strong>{money(parsed.value)}</strong></p><p>Diferencia <strong>{money(difference)}</strong></p></>}
                </div>
                {!!difference && <label className="block font-medium">Motivo de la diferencia
                    <textarea required maxLength={1000} value={reason} disabled={busy} onChange={event => setReason(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-base" />
                </label>}
                <p>El cierre bloquea los movimientos de esta cuenta y moneda durante el período elegido.</p>
                {error && <p role="alert" className="text-red-800">{error}</p>}
            </form>
            <div className="ui-dialog-footer">
                <button type="button" disabled={busy} onClick={onClose} className="ui-button ui-button-secondary flex-1">Cancelar</button>
                <button type="submit" form="cash-closing-form" disabled={busy || !valid} className="ui-button ui-button-primary flex-1 disabled:opacity-50">{busy ? 'Cerrando…' : 'Confirmar cierre'}</button>
            </div>
        </DialogPanel>
    </Dialog>;
}
