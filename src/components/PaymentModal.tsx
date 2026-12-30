import RecentOperations from './RecentOperations';
import type { Liquidacion } from '../services/liquidaciones.service';
import PaymentContext from './PaymentContext';
import FinancialRetryNotice from './FinancialRetryNotice';
import CurrencyAmounts from './CurrencyAmounts';
import { useState, Fragment, useEffect, useRef } from "react";
import { Dialog, Transition } from "@headlessui/react";
import { XMarkIcon, BanknotesIcon, CalendarIcon, CreditCardIcon, ChatBubbleBottomCenterTextIcon } from "@heroicons/react/24/outline";
import NumericInput from "./NumericInput";
import { PAYMENT_METHOD_OPTIONS, type MetodoPago } from "../services/pagos.service";
import { formatCurrency, MONEDA_LABELS, type Moneda , formatCurrencyWithCents } from "../utils/currency";
import FormError, { useFormError } from "./FormError";
import AppSelect from "./AppSelect";
import { formatMonthYear, todayDateInput } from "../utils/date";
import { cuentasBancariasService, type CuentaBancaria } from "../services/cuentas-bancarias.service";

interface PaymentModalProps {
    liquidacion: Liquidacion;
    ownerCollection?: boolean;
    operationScope?: string;
    operationEndpoint?: string;
    payerLabel?: string;
    isOpen: boolean;
    onClose: () => void;
    onSave: (p: { monto: number, montoAlquiler?: number, moneda: Moneda, fechaPago: string, metodoPago: MetodoPago, cuentaBancariaId?: number, comprobante?: string, observaciones?: string, cuotasImputadas?: Array<{ cuotaId: number; monto: number }> }) => Promise<boolean>;
    suggestedAmount?: number;
    moneda?: Moneda;
    targetLabel?: string;
    otherDebtAmount?: number;
    otherDebtAmounts?: Array<{ moneda: Moneda; monto: number }>;
    agreedMethod?: MetodoPago | null;
    installments?: Array<{ id: number; numeroCuota: number; concepto: string; saldo: number; total: number }>;
    currencyBalances?: Array<{ moneda: Moneda; saldo: number }>;
    rentPeriods?: Array<{ periodo: string; saldo: number }>;
    rentBalance?: number;
}

export default function PaymentModal({ liquidacion, ownerCollection, operationEndpoint = "/pagos", payerLabel = "Cobro del inquilino", operationScope, isOpen, onClose, onSave, suggestedAmount, moneda = "ARS", targetLabel, otherDebtAmount = 0, otherDebtAmounts, agreedMethod, installments = [], currencyBalances, rentPeriods, rentBalance }: PaymentModalProps) {
    const { error: formError, setError: setFormError, formRef } = useFormError();
    const [submitting, setSubmitting] = useState(false);
    const sending = useRef(false);
    const [monto, setMonto] = useState("");
    const [rentAmount, setRentAmount] = useState('');
    const [invalidAmounts, setInvalidAmounts] = useState<string[]>([]);
    const [rentRevision, setRentRevision] = useState(0);
    // NumericInput keeps the last valid value while an entry is incomplete.
    // Do not present that old value as the current distribution.
    const checkAmount = (field: string) => (valid: boolean) => setInvalidAmounts(current => {
        if (valid) return current.includes(field) ? current.filter(item => item !== field) : current;
        return current.includes(field) ? current : [...current, field];
    });
    const [fechaPago, setFechaPago] = useState(() => todayDateInput());
    const [metodoPago, setMetodoPago] = useState<MetodoPago>("EFECTIVO");
    const [observaciones, setObservaciones] = useState("");
    const [comprobante, setComprobante] = useState("");
    const [quotaAmounts, setQuotaAmounts] = useState<Record<number, string>>({});
    const [cuentas, setCuentas] = useState<CuentaBancaria[]>([]);
    const [cuentaBancariaId, setCuentaBancariaId] = useState("");
    const [monedaPago, setMonedaPago] = useState<Moneda>(moneda);
    const availableCurrencies = (currencyBalances?.filter(balance => balance.saldo > 0) || [{ moneda, saldo: suggestedAmount || 0 }]);
    const activeBalance = availableCurrencies.find(balance => balance.moneda === monedaPago)?.saldo || 0;

    const assigningRent = rentBalance !== undefined && monedaPago === moneda;
    const quotaCents = Object.values(quotaAmounts).reduce((sum, value) => sum + Math.round(Number(value) * 100), 0);
    const rentCents = assigningRent ? Math.round(Number(rentAmount) * 100) : 0;
    const otherCents = Math.round(Number(monto) * 100) - rentCents - quotaCents;
    const canApplyAll = assigningRent && Number(monto) > 0 && Number(monto) <= rentBalance
        && Number(monto) <= activeBalance && quotaCents === 0
        && invalidAmounts.every(field => field === 'rent');

    useEffect(() => {
        if (isOpen) {
            const preferred = availableCurrencies.find(balance => balance.moneda === moneda) || availableCurrencies[0];
            setMonedaPago(preferred?.moneda || moneda);
            setMonto(preferred?.saldo ? preferred.saldo.toString() : '');
            setRentAmount('');
            setQuotaAmounts({});
            setInvalidAmounts([]);
        }
    }, [isOpen, moneda, suggestedAmount, currencyBalances]);
    useEffect(() => { if (isOpen && agreedMethod) setMetodoPago(agreedMethod); }, [isOpen, agreedMethod]);
    useEffect(() => { if (isOpen) cuentasBancariasService.getAll().then(setCuentas).catch(() => setCuentas([])); }, [isOpen]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (sending.current) return;
        const amount = Number(monto);
        setFormError("");
        if (!Number.isFinite(amount) || amount <= 0) return setFormError("El monto debe ser mayor a cero.");
        if (amount > activeBalance) return setFormError(`El monto no puede superar ${formatCurrency(activeBalance, monedaPago)}.`);
        if (metodoPago !== 'EFECTIVO' && !cuentaBancariaId) return setFormError('Seleccioná la cuenta bancaria donde ingresó el pago.');
        const cuotasImputadas = Object.entries(quotaAmounts).filter(([, value]) => Number(value) > 0).map(([cuotaId, value]) => ({ cuotaId: Number(cuotaId), monto: Number(value) }));
        if (cuotasImputadas.reduce((total, item) => total + item.monto, 0) > amount + 0.001) return setFormError('La suma asignada a cuotas supera el importe recibido.');
        if (cuotasImputadas.some(item => item.monto > (installments.find(cuota => cuota.id === item.cuotaId)?.saldo || 0))) return setFormError('Una cuota supera su saldo pendiente.');
        if (assigningRent && (rentAmount === '' || !Number.isFinite(Number(rentAmount)) || Number(rentAmount) < 0 || Number(rentAmount) > rentBalance || otherCents < 0)) return setFormError('Indicá la parte de alquiler sin superar su saldo ni el dinero recibido.');
        await savePayment({
            monto: amount,
            ...(rentBalance !== undefined ? { montoAlquiler: monedaPago === moneda ? Number(rentAmount) : 0 } : {}),
            moneda: monedaPago,
            fechaPago,
            metodoPago,
            cuentaBancariaId: cuentaBancariaId ? Number(cuentaBancariaId) : undefined,
            comprobante: comprobante.trim() || undefined,
            cuotasImputadas,
            observaciones: observaciones || undefined
        });
    };

    const savePayment = async (payment: Parameters<typeof onSave>[0]) => {
        if (sending.current) return;
        sending.current = true; setSubmitting(true);
        try {
        const saved = await onSave(payment);
        if (!saved) return;
        // Reset
        setMonto("");
        setObservaciones("");
        setComprobante("");
        setQuotaAmounts({});
        } finally { sending.current = false; setSubmitting(false); }
    };

    return (
        <Transition appear show={isOpen} as={Fragment}>
            <Dialog as="div" className="relative z-[60]" onClose={submitting ? () => undefined : onClose}>
                <Transition.Child
                    as={Fragment}
                    enter="ui-modal-enter-transition"
                    enterFrom="opacity-0"
                    enterTo="opacity-100"
                    leave="ui-modal-leave-transition"
                    leaveFrom="opacity-100"
                    leaveTo="opacity-0"
                >
                    <div className="fixed inset-0 bg-black/30 backdrop-blur-sm" />
                </Transition.Child>

                <div className="fixed inset-0 overflow-hidden">
                    <div className="flex h-full min-h-0 items-end justify-center text-center sm:items-center sm:p-4">
                        <Transition.Child
                            as={Fragment}
                            enter="ui-modal-enter-transition"
                            enterFrom="opacity-0 scale-[0.98]"
                            enterTo="opacity-100 scale-100"
                            leave="ui-modal-leave-transition"
                            leaveFrom="opacity-100 scale-100"
                            leaveTo="opacity-0 scale-[0.98]"
                        >
                            <Dialog.Panel className="flex max-h-[100dvh] w-full max-w-md sm:max-w-xl transform flex-col overflow-hidden rounded-t-xl border border-gray-100 bg-white text-left align-middle shadow-2xl transition-all sm:max-h-[90dvh] sm:rounded-xl">
                                <div className="flex shrink-0 items-start justify-between gap-3 border-b border-gray-100 px-4 py-2 sm:py-4">
                                    <div>
                                        <Dialog.Title as="h3" className="text-lg font-semibold leading-6 text-gray-900 tracking-tight">
                                            Registrar pago
                                        </Dialog.Title>
                                        <p className="text-content-muted text-sm mt-1 font-normal">{payerLabel}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={onClose} disabled={submitting}
                                        aria-label="Cerrar ventana"
                                        className="flex h-[var(--ui-control-height)] w-[var(--ui-control-height)] shrink-0 items-center justify-center rounded-xl text-gray-600 transition-all hover:bg-gray-100 hover:text-gray-900 focus:outline-none"
                                    >
                                        <XMarkIcon className="w-6 h-6" />
                                    </button>
                                </div>

                                <PaymentContext liquidacion={liquidacion} currency={monedaPago} isOwner={ownerCollection} cumulative={Boolean(rentPeriods)} balance={activeBalance} />
                                <form id="tenant-payment-form" ref={formRef} onSubmit={handleSubmit} className="modal-scroll flex-1 space-y-4 p-4">
                                    <fieldset disabled={submitting} className="contents">
                                    <FinancialRetryNotice endpoint={operationEndpoint} scope={operationScope} disabled={submitting} onRetry={body => void savePayment(JSON.parse(body))} />
                                    {!rentPeriods && !ownerCollection && <RecentOperations endpoint={'/liquidaciones/' + liquidacion.id + '/cobros-recientes'} label="Mis cobros de esta liquidación" />}
                                    <FormError message={formError} />
                                    {/* Amount Input */}
	                                    <div className="ui-form-section">
                                        {availableCurrencies.length > 1 && (
                                            <label htmlFor="tenant-payment-currency" className="mb-3 block text-xs font-semibold  text-indigo-600">Moneda
                                                <AppSelect
                                                    id="tenant-payment-currency"
                                                    ariaLabel="Moneda del cobro"
                                                    value={monedaPago}
                                                    onChange={value => {
                                                        const nextCurrency = value as Moneda;
                                                        setMonedaPago(nextCurrency);
                                                        setMonto((availableCurrencies.find(balance => balance.moneda === nextCurrency)?.saldo || '').toString());
                                                        setCuentaBancariaId('');
                                                        setQuotaAmounts({});
                                                        setInvalidAmounts([]);
                                                        setRentAmount('');
                                                    }}
                                                    options={availableCurrencies.map(balance => ({ value: balance.moneda, label: `${balance.moneda} — ${MONEDA_LABELS[balance.moneda]} · saldo ${formatCurrency(balance.saldo, balance.moneda)}` }))}
                                                    className="mt-1"
                                                />
                                            </label>
                                        )}
                                        {activeBalance > 0 && (
                                            <p className="text-xs font-bold text-indigo-700 mb-3">
                                                Saldo sugerido: {formatCurrency(activeBalance, monedaPago)}
                                            </p>
                                        )}
	                                        {targetLabel && (
	                                            <div className="mb-4 rounded-xl border border-indigo-200 bg-white p-3 text-sm text-indigo-950">
	                                                <p className="font-bold">Este pago se aplicará únicamente a {targetLabel}.</p>
	                                                <p className="mt-1 text-xs text-indigo-700">{rentPeriods ? 'Se cancela primero el alquiler más antiguo. Las expensas y otros gastos quedan separados.' : 'No se imputará automáticamente a liquidaciones anteriores.'}</p>
	                                                {(otherDebtAmounts?.some(item => item.monto > 0) ?? otherDebtAmount > 0) && (
	                                                    <p className="mt-2 text-xs font-semibold text-amber-800">
                                                        El contrato además registra deuda en otros períodos: <CurrencyAmounts amounts={otherDebtAmounts?.filter(item => item.monto > 0) || [{ moneda, monto: otherDebtAmount }]} />
	                                                    </p>
	                                                )}
	                                            </div>
	                                        )}
	                                        <label htmlFor="tenant-payment-amount" className="block text-xs font-semibold text-indigo-600  mb-2">
                                            Monto Entregado
                                        </label>
                                        <NumericInput
                                            id="tenant-payment-amount"
                                            key={monedaPago}
                                            onValidityChange={checkAmount('total')}
                                            required
                                            min="0.01"
                                            max={activeBalance}
                                            placeholder="0.00"
                                            className="block w-full pl-12 pr-4 py-2.5 text-xl font-semibold text-indigo-900 bg-white border-2 border-transparent focus:border-indigo-500 focus:ring-0 rounded-md transition-colors"
                                            value={monto}
                                            onChange={(val) => setMonto(val.toString())}
                                            icon={<BanknotesIcon className="w-6 h-6 text-status-accent" />}
                                        />
                                        {!invalidAmounts.includes('total') && Number(monto) > 0 && Number(monto) <= activeBalance && <p className="mt-2 text-sm font-semibold" aria-live="polite">Saldo después del cobro: {formatCurrencyWithCents((Math.round(activeBalance * 100) - Math.round(Number(monto) * 100)) / 100, monedaPago)}</p>}
                                    </div>

                                    {assigningRent && <div>
                                        <label htmlFor="rent-part" className="block text-sm font-semibold">Parte de este pago correspondiente al alquiler</label>
                                        <NumericInput key={rentRevision} id="rent-part" required min="0" max={rentBalance}
                                            value={rentAmount} onChange={value => setRentAmount(String(value))}
                                            onValidityChange={checkAmount('rent')} className="ui-field mt-1" />
                                        {canApplyAll && <button type="button" className="ui-button ui-button-secondary mt-2 w-full" onClick={() => {
                                            setRentAmount(monto);
                                            setRentRevision(value => value + 1);
                                            checkAmount('rent')(true);
                                        }}>Aplicar todo al alquiler</button>}
                                        <p className="mt-1 text-xs text-gray-600">Saldo de alquiler {formatCurrencyWithCents(rentBalance, moneda)}. Usá 0 si todo el cobro corresponde a otros conceptos.</p>
                                    </div>}
                                    {rentPeriods && <div aria-label="Distribución del abono de alquiler" className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                                        <p className="font-semibold">Así se aplicará el abono</p>
                                        {(() => {
                                            let remaining = Math.max(0, Math.round((Number(monto) || 0) * 100));
                                            return rentPeriods.filter(p => p.saldo > 0).map(p => {
                                                const allocated = Math.min(remaining, Math.round(p.saldo * 100));
                                                remaining = Math.max(0, remaining - allocated);
                                                return allocated > 0 ? <p key={p.periodo} className="mt-1 flex justify-between gap-2"><span className="capitalize">{formatMonthYear(p.periodo)}</span><strong>{formatCurrencyWithCents(allocated / 100, moneda)}</strong></p> : null;
                                            });
                                        })()}
                                    </div>}

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        {/* Date Input */}
                                        <div>
                                            <label htmlFor="tenant-payment-date" className="block text-xs font-semibold text-gray-600  mb-2">
                                                Fecha
                                            </label>
                                            <div className="relative">
                                                <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                                                    <CalendarIcon className="w-4 h-4 text-gray-600" />
                                                </div>
                                                <input
                                                    id="tenant-payment-date"
                                                    type="date"
                                                    required
                                                    max={todayDateInput()}
                                                    className="block w-full pl-9 pr-3 py-2.5 text-sm font-bold text-gray-900 bg-gray-50 border border-transparent focus:border-indigo-500 focus:ring-0 rounded-xl transition-all"
                                                    value={fechaPago}
                                                    onChange={(e) => setFechaPago(e.target.value)}
                                                />
                                            </div>
                                        </div>

                                        {/* Method Selection */}
                                        <div>
                                            <label htmlFor="tenant-payment-method" className="block text-xs font-semibold text-gray-600  mb-2">
                                                Método
                                            </label>
                                            <AppSelect
                                                id="tenant-payment-method"
                                                ariaLabel="Método de pago"
                                                value={metodoPago}
                                                onChange={(value) => setMetodoPago(value as MetodoPago)}
                                                icon={<CreditCardIcon className="h-4 w-4" />}
                                                options={PAYMENT_METHOD_OPTIONS}
                                                buttonClassName="border-transparent bg-gray-50 font-bold"
                                            />
                                        </div>
                                    </div>

                                    {metodoPago !== 'EFECTIVO' && <div>
                                        <label htmlFor="tenant-payment-bank" className="mb-2 block text-xs font-semibold  text-gray-600">Cuenta donde ingresó *</label>
                                        <AppSelect id="tenant-payment-bank" required ariaLabel="Cuenta bancaria" value={cuentaBancariaId} onChange={setCuentaBancariaId} options={[{ value: '', label: 'Seleccionar cuenta' }, ...cuentas.filter(c => c.moneda === monedaPago).map(c => ({ value: String(c.id), label: `${c.banco} — ${c.nombre}` }))]} buttonClassName="border-transparent bg-gray-50 font-bold" />
                                    </div>}

                                    {installments.length > 0 && monedaPago === moneda && <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                                        <p className="font-bold text-blue-950">Imputar a cuotas</p>
                                        <p className="mt-1 text-xs text-blue-900">Indicá cuánto del cobro corresponde a cada cuota. El resto queda aplicado a los demás conceptos de la liquidación.</p>
                                        <div className="mt-3 space-y-2">
                                            {installments.filter(cuota => cuota.saldo > 0).map(cuota => <div key={cuota.id}
                                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2 text-sm">
                                                <label htmlFor={'quota-' + cuota.id}>{cuota.concepto} · cuota {cuota.numeroCuota} · saldo {formatCurrencyWithCents(cuota.saldo, moneda)}</label>
                                                <NumericInput id={'quota-' + cuota.id} min="0" max={cuota.saldo}
                                                    aria-label={`Importe para cuota ${cuota.numeroCuota} de ${cuota.concepto}`}
                                                    value={quotaAmounts[cuota.id] || ''} onValidityChange={checkAmount(String(cuota.id))}
                                                    onChange={value => setQuotaAmounts(current => ({ ...current, [cuota.id]: String(value) }))}
                                                    className="ui-field text-right" placeholder="0,00" />
                                            </div>)}
                                        </div>
                                    </div>}

                                    {rentBalance !== undefined && Number(monto) > 0 && <section aria-label="Distribución del cobro" aria-live="polite" className="rounded-xl bg-slate-50 p-3 text-sm tabular-nums">
                                        <h4 className="font-semibold">Distribución del cobro · {monedaPago}</h4>
                                        {invalidAmounts.length > 0 ? <p>Completá los importes válidos para ver el reparto.</p>
                                            : assigningRent && rentAmount === '' ? <p>Indicá cuánto corresponde al alquiler para ver el reparto.</p>
                                            : otherCents < 0 || (assigningRent && Number(rentAmount) > rentBalance)
                                                ? <p className="text-red-800">Revisá los importes. Superan el cobro o el saldo del alquiler.</p>
                                                : <dl className="mt-2 space-y-1">
                                                    {[['Alquiler', rentCents], ['Cuotas', quotaCents], ['Expensas y otros', otherCents]].map(([label, cents]) =>
                                                        <div key={label} className="flex flex-wrap justify-between gap-x-2"><dt>{label}</dt><dd className="font-semibold">{formatCurrencyWithCents(Number(cents) / 100, monedaPago)}</dd></div>)}
                                                </dl>}
                                    </section>}

                                    {/* Observations */}
                                    <div>
                                        <label htmlFor="tenant-payment-reference" className="block text-xs font-semibold text-gray-600  mb-2">Referencia o comprobante</label>
                                        <input id="tenant-payment-reference" value={comprobante} maxLength={120} onChange={event => setComprobante(event.target.value)} className="mb-3 min-h-[var(--ui-control-height)] w-full rounded-xl border border-gray-300 px-3 text-sm" placeholder="N.º de transferencia, cheque o recibo" />
                                        <label htmlFor="tenant-payment-observations" className="block text-xs font-semibold text-gray-600  mb-2">
                                            Observaciones (opcional)
                                        </label>
                                        <div className="relative">
                                            <div className="absolute top-3 left-3 pointer-events-none">
                                                <ChatBubbleBottomCenterTextIcon className="w-4 h-4 text-gray-600" />
                                            </div>
                                            <textarea
                                                id="tenant-payment-observations"
                                                rows={2}
                                                placeholder="Ej: Número de comprobante, quien entregó el dinero..."
                                                className="block w-full pl-9 pr-4 py-3 text-sm font-medium text-gray-900 bg-gray-50 border border-transparent focus:border-indigo-500 focus:ring-0 rounded-xl transition-all"
                                                value={observaciones}
                                                onChange={(e) => setObservaciones(e.target.value)}
                                            />
                                        </div>
                                    </div>

                                </fieldset>
                                </form>
                                <div className="ui-dialog-footer">
                                    <button
                                        type="submit" form="tenant-payment-form" disabled={submitting}
                                        className="ui-button ui-button-primary flex-1"
                                    >
                                        {submitting ? "Registrando…" : "Confirmar Ingreso de Pago"}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={onClose} disabled={submitting}
                                        className="ui-button ui-button-secondary"
                                    >
                                        Cancelar
                                    </button>
                                </div>
                            </Dialog.Panel>
                        </Transition.Child>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
