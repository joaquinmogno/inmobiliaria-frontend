import { useState } from 'react';
import type { useCashSummary } from '../hooks/useCashSummary';
import { formatCurrency, type Moneda } from '../utils/currency';
import { formatMonthYear } from '../utils/date';

type Props = ReturnType<typeof useCashSummary> & { selectedPeriod: string };

export default function CashBalances({ meta, summaryFailed, refreshSummary, selectedPeriod }: Props) {
    const [showBalances, setShowBalances] = useState(false);
    const [selectedYear, selectedMonth] = selectedPeriod.split('-');
    return <>
        {summaryFailed && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-red-50 p-3 text-sm text-red-900">
            <p>No se pudieron cargar los saldos de {formatMonthYear(selectedPeriod)}.</p>
            <button type="button" className="ui-button ui-button-secondary" onClick={refreshSummary}>Reintentar</button>
        </div>}
        {meta === undefined && <p role="status" className="sr-only">Cargando saldos…</p>}
        <button type="button" aria-expanded={showBalances} aria-controls="cash-balances" onClick={() => setShowBalances(open => !open)}
            className="ui-button ui-button-secondary w-full justify-between sm:hidden">
            Saldos de {formatMonthYear(selectedPeriod)}<span aria-hidden="true">{showBalances ? '−' : '+'}</span>
        </button>
        <div id="cash-balances" className={(showBalances ? 'grid' : 'hidden') + ' grid-cols-1 gap-3 sm:grid sm:grid-cols-2'} aria-label="Saldos por moneda" aria-busy={meta === undefined}>
            {(['ARS', 'USD'] as Moneda[]).map(moneda => {
                const totals = meta?.totalesPorMoneda?.[moneda];
                const money = (amount: number | undefined) => amount === undefined ? '—' : formatCurrency(amount, moneda);
                return <section key={moneda} aria-label={`Caja ${moneda}`} className="ui-panel min-w-0 p-3 tabular-nums">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="text-sm font-semibold text-indigo-800">{moneda}</h2>
                        <p className="text-xs text-gray-600">Saldo acumulado al cierre · {String(selectedMonth).padStart(2, '0')}/{selectedYear}: <strong className="text-gray-950">{money(totals?.balance)}</strong></p>
                    </div>
                    <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-1 text-sm min-[375px]:grid-cols-2 max-[374px]:[&>div]:flex max-[374px]:[&>div]:flex-wrap max-[374px]:[&>div]:justify-between">
                        <div><dt className="text-xs text-gray-600">Efectivo: </dt><dd className="font-medium text-slate-900">{money(totals?.balanceCaja)}</dd></div>
                        <div><dt className="text-xs text-gray-600">Banco: </dt><dd className="font-medium text-slate-900">{money(totals?.balanceBanco)}</dd></div>
                        <div><dt className="text-xs text-gray-600">Ingresos del mes: </dt><dd className="font-medium text-slate-900">{money(totals?.totalIngresos)}</dd></div>
                        <div><dt className="text-xs text-gray-600">Egresos del mes: </dt><dd className="font-medium text-slate-900">{money(totals?.totalEgresos)}</dd></div>
                        <div><dt className="text-xs text-gray-600">Gastos con tarjeta del mes: </dt><dd className="font-medium text-slate-900">{money(totals?.gastosTarjeta)}</dd></div>
                    </dl>
                    <p className="mt-1 text-xs text-gray-600">Excedente de cobros sobre pagos a dueños · mes: <strong>{money(totals?.fondosEnCustodia)}</strong></p>
                </section>;
            })}
        </div>
    </>;
}
