import LiquidationStates from './LiquidationStates';
import { PencilSquareIcon } from '@heroicons/react/24/outline';
import type { ReactNode } from 'react';
import { getLiquidationContext, getContractUpdateNotice, getLiquidationStatusLabel } from './liquidation-detail.model';
import { settlementStatusLabel, type Liquidacion } from '../../services/liquidaciones.service';
import { formatCurrency } from '../../utils/currency';
import { formatDate, formatMonthYear, toDateInputValue } from '../../utils/date';
import type { RentAccount } from '../../services/pagos.service';

export type CurrencySummary = NonNullable<Liquidacion['resumenMonedas']>[number];

interface Props {
    mobileActions?: ReactNode;
    liquidacion: Liquidacion;
    summaries: CurrencySummary[];
    canEdit: boolean;
    onEditRent: () => void;
    onEditFees: () => void;
    rentAccount?: RentAccount | null;
}

export default function LiquidationSummary({ mobileActions, liquidacion, summaries, canEdit, onEditRent, onEditFees, rentAccount }: Props) {
    const contract = liquidacion.contrato;
    const nextUpdate = toDateInputValue(contract?.fechaProximaActualizacion);
    const contractEnd = toDateInputValue(contract?.fechaFin);
    const updateNotice = getContractUpdateNotice(contract);
    const rentPeriod = rentAccount?.periodos.find(p => p.id === liquidacion.id);
    const { address, owner, tenant } = getLiquidationContext(liquidacion);
    const moneyClass = 'mt-1 break-words text-lg font-semibold tracking-tight tabular-nums [overflow-wrap:anywhere]';
    const cardClass = 'min-w-0 rounded-md border border-slate-200 p-3';

    return <section data-testid="liquidation-document" aria-labelledby="liquidation-title" className="ui-panel min-w-0 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 id="liquidation-title" className="ui-title">
                Resumen de liquidación <span className="capitalize">· {formatMonthYear(liquidacion.periodo)}</span>
            </h1>
            <span className={`rounded-full px-3 py-1 text-xs font-bold ${liquidacion.estado === 'BORRADOR' ? 'bg-amber-100 text-amber-900' : liquidacion.estado === 'CONFIRMADA' ? 'bg-emerald-100 text-slate-950' : 'bg-gray-100 text-gray-700'}`}>
                Documento: {getLiquidationStatusLabel(liquidacion.estado)} · N° {String(liquidacion.id).padStart(6, '0')}
            </span>
        </div>
        <LiquidationStates ownerAccount={Number(liquidacion.montoAlquilerAnticipado) > 0} documentState={liquidacion.estado} tenantState={liquidacion.estadoCobroInquilino} ownerState={liquidacion.estadoPagoPropietario} closedAt={liquidacion.fechaLiquidacion} closedById={liquidacion.cerradoPorId ?? liquidacion.cerradoPor?.id} className="mt-2" />
        <dl className="mt-3 grid gap-2 sm:gap-4 border-y border-slate-100 py-3 text-sm sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_auto]">
            <div className="min-w-0"><dt className="text-xs font-bold text-gray-600">Inmueble</dt><dd data-testid="liquidation-fact-value" className="break-words font-semibold text-gray-950">{address}</dd></div>
            <div className="min-w-0"><dt className="text-xs font-bold text-gray-600">Propietario</dt><dd data-testid="liquidation-fact-value" className="break-words font-bold text-gray-900">{owner}</dd></div>
            <div className="min-w-0"><dt className="text-xs font-bold text-gray-600">Inquilino</dt><dd data-testid="liquidation-fact-value" className="break-words font-bold text-gray-900">{tenant}</dd></div>
            <div><dt className="text-xs font-bold text-gray-600">Vencimiento de pago</dt><dd className="font-bold text-gray-900">{formatDate(liquidacion.fechaVencimiento)}</dd></div>
        </dl>
        {mobileActions && <div className="mt-3 space-y-3 print:hidden">
            {summaries.map(item => <div key={item.moneda} className="rounded-lg bg-slate-50 p-2 text-sm tabular-nums">
                <p className="font-semibold text-slate-800">Saldos · {item.moneda}</p>
                <div className="flex flex-wrap justify-between gap-x-2">Inquilino <strong>{formatCurrency(item.saldoInquilino, item.moneda)}</strong></div>
                <div className="flex flex-wrap justify-between gap-x-2">Propietario <strong>{formatCurrency(item.saldoPropietario, item.moneda)}</strong></div>
            </div>)}
            {mobileActions}
        </div>}
        <div className="mt-3 grid grid-cols-1 gap-3 min-[400px]:grid-cols-2 xl:grid-cols-5">
            <div data-testid="liquidation-summary-card" className={cardClass}>
                <h2 className="text-xs font-bold text-gray-600">Alquiler mensual</h2>
                <p data-testid="liquidation-summary-amount" className={`${moneyClass} text-gray-950`}>{formatCurrency(Number(liquidacion.montoAlquilerBase), liquidacion.moneda)}</p>
                {canEdit && <button type="button" onClick={onEditRent} className="ui-button ui-button-secondary mt-2 px-2 text-xs"><PencilSquareIcon className="h-4 w-4" />Editar alquiler</button>}
                {liquidacion.alquilerExcepcional && <p className="mt-2 text-xs text-gray-600">Importe manual de este período</p>}
            </div>
            <div data-testid="liquidation-summary-card" className={cardClass}>
                <h2 className="text-xs font-bold text-gray-600">Alquiler cobrado</h2>
                <p data-testid="rent-collected" className={`${moneyClass} text-gray-950`}>{rentPeriod?.revisar ? 'Por discriminar' : rentPeriod ? formatCurrency(rentPeriod.cobrado || 0, liquidacion.moneda) : liquidacion.estado === 'BORRADOR' ? formatCurrency(0, liquidacion.moneda) : 'Sin datos'}</p>
                <p className="mt-2 text-xs text-gray-600">Aplicado al alquiler de este mes{rentPeriod?.anticipo ? ` · Anticipo aparte: ${formatCurrency(rentPeriod.anticipo, liquidacion.moneda)}` : ''}</p>
            </div>
            <div data-testid="liquidation-summary-card" className={cardClass}>
                <h2 className="text-xs font-bold text-gray-600">Honorarios {liquidacion.porcentajeHonorarios != null ? `${liquidacion.porcentajeHonorarios}%` : '(fijos)'}</h2>
                <p data-testid="liquidation-summary-amount" className={`${moneyClass} text-indigo-700`}>{formatCurrency(Number(liquidacion.montoHonorarios), liquidacion.moneda)}</p>
                {canEdit && <button type="button" onClick={onEditFees} className="ui-button ui-button-secondary mt-2 px-2 text-xs"><PencilSquareIcon className="h-4 w-4" />Editar honorarios</button>}
                <p className="mt-2 text-xs text-gray-600">{liquidacion.porcentajeHonorarios != null ? 'Sobre el alquiler completo' : 'Importe acordado'} · paga {liquidacion.pagaHonorarios === 'PROPIETARIO' ? 'propietario' : 'inquilino'}</p>
            </div>
            <div data-testid="liquidation-summary-card" className={cardClass}>
                <h2 className="text-xs font-bold text-gray-600">Total a cobrar al inquilino</h2>
                {summaries.map(summary => <p data-testid="liquidation-summary-amount" key={summary.moneda} className={`${moneyClass} text-gray-950`}>{formatCurrency(Math.max(0, summary.netoACobrar - (summary.alquilerAnticipado || 0)), summary.moneda)}</p>)}
                {summaries.map(summary => {
                    const other = summary.netoACobrar - (summary.moneda === liquidacion.moneda ? Number(liquidacion.montoAlquilerBase) + (liquidacion.pagaHonorarios === 'INQUILINO' ? Number(liquidacion.montoHonorarios) : 0) : 0);
                    return other !== 0 ? <p key={summary.moneda} className="mt-2 text-xs text-gray-600">Otros conceptos netos: {formatCurrency(other, summary.moneda)}</p> : null;
                })}
            </div>
            <div data-testid="liquidation-summary-card" className={`${cardClass} bg-slate-50`}>
                <h2 className="text-xs font-bold text-slate-700">Neto propietario</h2>
                {summaries.map(summary => <p data-testid="liquidation-summary-amount" key={summary.moneda} className={`${moneyClass} text-slate-950`}>{formatCurrency(summary.importeAEntregarPropietario ?? summary.montoPropietario, summary.moneda)}</p>)}
            </div>
        </div>
        <dl data-testid="liquidation-contract-dates" className="mt-3 grid gap-3 border-t border-slate-100 pt-3 text-sm sm:grid-cols-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <dt className="text-xs font-bold text-gray-600">Fecha de próxima actualización</dt>
                <dd className="flex flex-wrap items-center gap-2 font-semibold text-gray-950">
                    {contract?.requiereActualizacion === false ? 'No programada' : nextUpdate ? <time dateTime={nextUpdate}>{formatDate(nextUpdate)}</time> : 'No informada'}
                    {updateNotice && <span className="rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">{updateNotice}</span>}
                </dd>
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <dt className="text-xs font-bold text-gray-600">Fecha de finalización del contrato</dt>
                <dd className="font-semibold text-gray-950">{contractEnd ? <time dateTime={contractEnd}>{formatDate(contractEnd)}</time> : 'No informada'}</dd>
            </div>
        </dl>
        {Number(liquidacion.montoAlquilerAnticipado) > 0 && <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
            <p className="font-semibold">Alquiler cubierto por anticipo: {formatCurrency(Number(liquidacion.montoAlquilerAnticipado), liquidacion.moneda)}</p>
            <p>Recibido por el propietario{liquidacion.anticipoAlquiler ? ` el ${formatDate(liquidacion.anticipoAlquiler.fechaPago)}` : ''}. Los honorarios se cobran por separado. Los demás conceptos conservan sus saldos.</p>
        </div>}
        {liquidacion.estado === 'CONFIRMADA' && <div data-testid="liquidation-lifecycle" className="mt-3 grid gap-3 border-t border-gray-100 pt-3 text-xs sm:grid-cols-2">
            <div><p className="font-bold text-indigo-800">Cobro inquilino · {settlementStatusLabel(liquidacion.estadoCobroInquilino)}</p>{summaries.map(summary => <p key={summary.moneda} className="mt-1 text-gray-700">Cobrado {formatCurrency(summary.cobradoInquilino, summary.moneda)} · Saldo <strong>{formatCurrency(summary.saldoInquilino, summary.moneda)}</strong></p>)}</div>
            <div><p className="font-bold text-orange-800">Cuenta propietario · {settlementStatusLabel(liquidacion.estadoPagoPropietario)}</p>{summaries.map(summary => <p key={summary.moneda} className="mt-1 text-gray-700">Entregado {formatCurrency(summary.pagadoPropietario, summary.moneda)} · Saldo <strong>{formatCurrency(summary.saldoPropietario, summary.moneda)}</strong>{summary.capitalPropioExpuesto > 0 && <span className="block font-bold text-rose-800">Capital propio expuesto: {formatCurrency(summary.capitalPropioExpuesto, summary.moneda)}</span>}</p>)}</div>
        </div>}
    </section>;
}
