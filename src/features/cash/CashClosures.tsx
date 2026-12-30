import { useEffect, useMemo, useState } from 'react';
import { toast } from 'react-hot-toast';
import CashClosingDialog from '../../components/CashClosingDialog';
import ReversalModal from '../../components/ReversalModal';
import { ApiError } from '../../services/api';
import { cajachicaService, type CierreCaja, type CuentaCaja, type CajaChicaSummary } from '../../services/cajachica.service';
import type { CuentaBancaria } from '../../services/cuentas-bancarias.service';
import { formatCurrency, type Moneda } from '../../utils/currency';
import { formatDateTime, formatMonthYear } from '../../utils/date';

type CashClosingTarget = { cuenta: CuentaCaja; moneda: Moneda; label: string; cuentaBancariaId?: number };

const CASH_CLOSING_TARGETS: CashClosingTarget[] = [
    { cuenta: 'CAJA', moneda: 'ARS', label: 'Caja ARS' },
    { cuenta: 'CAJA', moneda: 'USD', label: 'Caja USD' }
];

interface Props {
    selectedPeriod: string;
    meta?: CajaChicaSummary | null;
    cuentasBancarias: CuentaBancaria[];
    canCloseCash: boolean;
    canReopenCash: boolean;
    locked: boolean;
    refreshSummary: () => void;
}

function amountOf(value: unknown) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return undefined;
    const number = Number(value);
    return Number.isFinite(number) ? number : undefined;
}

function validClosing(item: CierreCaja) {
    return item && Number.isInteger(item.id) && item.id > 0 && Number.isInteger(item.version) && item.version > 0
        && typeof item.periodo === 'string' && /^\d{4}-(0[1-9]|1[0-2])-01(?:T|$)/.test(item.periodo)
        && ['CAJA', 'BANCO'].includes(item.cuenta) && ['ARS', 'USD'].includes(item.moneda)
        && (item.cuentaBancariaId == null || (item.cuenta === 'BANCO' && Number.isInteger(item.cuentaBancariaId) && item.cuentaBancariaId > 0))
        && ['CERRADO', 'REABIERTO'].includes(item.estado) && typeof item.cerradoPor?.nombreCompleto === 'string'
        && amountOf(item.saldoDeclarado) !== undefined && amountOf(item.diferencia) !== undefined
        && Number.isFinite(Date.parse(item.cerradoEn))
        && Array.isArray(item.eventos) && item.eventos.every(event => event?.usuario?.nombreCompleto);
}

export default function CashClosures({ selectedPeriod, meta, cuentasBancarias, canCloseCash, canReopenCash, locked, refreshSummary }: Props) {
    const [closingTarget, setClosingTarget] = useState<{ target: CashClosingTarget; period: string; balance: number; version: number }>();
    const [reopening, setReopening] = useState<{ target: CashClosingTarget; closing: CierreCaja }>();
    const [revision, setRevision] = useState(0);
    const request = useMemo(() => ({ selectedPeriod, revision }), [selectedPeriod, revision]);
    const [result, setResult] = useState<{ request: typeof request; data: CierreCaja[] | null }>();
    const reload = () => setRevision(n => n + 1);
    useEffect(() => {
        let active = true;
        cajachicaService.getCierres().then(data => {
            if (active) setResult({ request, data: Array.isArray(data) && data.every(validClosing) ? data : null });
        }).catch(() => { if (active) setResult({ request, data: null }); });
        return () => { active = false; };
    }, [request]);
    const current = result?.request === request ? result.data : undefined;
    const known = Array.isArray(current);
    const failed = current === null;
    const status = failed ? 'Estado no disponible' : 'Consultando…';
    const cierres = current ?? [];

    const change = async (write: () => Promise<unknown>, message: string) => {
        try {
            await write();
            toast.success(message);
        } catch (error) {
            if (error instanceof ApiError && error.status < 500 && ![404, 409].includes(error.status)) throw error;
            toast.error('No se confirmó el cambio. Revisá el estado actualizado antes de repetirlo.');
        }
        setReopening(undefined);
        setClosingTarget(undefined);
        reload();
        refreshSummary();
    };

    const getCashClosing = (target: CashClosingTarget) => cierres.find(cierre => (
        cierre.periodo.slice(0, 10) === selectedPeriod
        && cierre.cuenta === target.cuenta
        && cierre.moneda === target.moneda
        && (target.cuenta === 'CAJA' ? !cierre.cuentaBancariaId : cierre.cuentaBancariaId === target.cuentaBancariaId)
    ));

    const getLedgerBalance = (target: CashClosingTarget) => {
        const ledger = meta?.saldoAlCierre?.[target.moneda];
        if (!ledger) return undefined;
        if (target.cuentaBancariaId) {
            // An active bank account without any movements has no ledger entry.
            if (!ledger.cuentasBancarias) return undefined;
            const account = ledger.cuentasBancarias[String(target.cuentaBancariaId)];
            return account === undefined ? 0 : amountOf(account?.saldo);
        }
        const amount = ledger.cuentas?.[target.cuenta]?.saldo;
        return amountOf(amount);
    };

    const closingTargets: CashClosingTarget[] = [
        ...CASH_CLOSING_TARGETS,
        ...cuentasBancarias.map(cuenta => ({
            cuenta: 'BANCO' as const,
            moneda: cuenta.moneda,
            cuentaBancariaId: cuenta.id,
            label: `${cuenta.banco} — ${cuenta.nombre} ${cuenta.moneda}`
        })),
        ...cierres
            .filter(cierre => cierre.periodo.slice(0, 10) === selectedPeriod && cierre.cuenta === 'BANCO' && !cierre.cuentaBancariaId)
            .map(cierre => ({ cuenta: 'BANCO' as const, moneda: cierre.moneda, label: `Banco general (cierre histórico) ${cierre.moneda}` }))
    ];

    return <>
            <details aria-labelledby="cash-closing-title" className="ui-panel group p-3">
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-gray-900">
                    <span id="cash-closing-title">Cierres por cuenta y moneda</span><span className="hidden group-open:inline sm:inline"> · Período {formatMonthYear(selectedPeriod)}</span>
                    {known ? <span className="ml-2 hidden flex-wrap gap-2 font-normal group-open:inline-flex sm:inline-flex text-slate-600">{closingTargets.length} cuentas / monedas · {closingTargets.filter(target => getCashClosing(target)?.estado === 'CERRADO').length} cerradas · {closingTargets.filter(target => getCashClosing(target)?.estado === 'REABIERTO').length} reabiertas · {closingTargets.filter(target => !getCashClosing(target)).length} abiertas</span>
                        : <span role="status" className="ml-2 text-amber-800">{status}</span>}
                </summary>
                {failed && <div role="alert" className="mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
                    No se pudieron consultar los cierres. Las acciones quedan bloqueadas hasta verificar el estado.
                    <button type="button" className="ui-button ui-button-secondary" onClick={reload}>Reintentar cierres</button>
                </div>}
                <p className="mt-3 text-sm text-gray-600">Cada conciliación bloquea únicamente los movimientos de esa cuenta, moneda y período.</p>
                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    {closingTargets.map(target => {
                        const closing = getCashClosing(target);
                        const isClosed = closing?.estado === 'CERRADO';
                        const stateLabel = !known ? status : isClosed ? 'Cerrado' : closing?.estado === 'REABIERTO' ? 'Reabierto' : 'Abierto';
                        const stateTone = isClosed
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                            : closing?.estado === 'REABIERTO'
                                ? 'border-amber-200 bg-amber-50 text-amber-950'
                                : 'border-gray-200 bg-gray-50 text-gray-800';
                        const saldoSistema = getLedgerBalance(target);
                        return <article key={`${target.cuenta}-${target.cuentaBancariaId || 'caja'}-${target.moneda}`} className={`min-w-0 rounded-xl border p-4 ${stateTone}`}>
                            <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                    <h3 className="break-words font-semibold">{target.label}</h3>
                                    <p className="mt-1 text-xs font-bold uppercase tracking-wide">{stateLabel}</p>
                                </div>
                                {!known ? null : isClosed ? <span className="rounded-full bg-white/70 px-2 py-1 text-[10px] font-semibold uppercase">Bloqueado</span> : <span className="rounded-full bg-white/70 px-2 py-1 text-[10px] font-semibold uppercase">Operable</span>}
                            </div>
                            <p className="mt-4 text-xs font-bold uppercase tracking-wide">Saldo de sistema</p>
                            <p className="mt-1 text-lg font-semibold">{saldoSistema === undefined ? '—' : formatCurrency(saldoSistema, target.moneda)}</p>
                            {closing && <>
                                <p className="mt-3 text-xs">Declarado {formatCurrency(Number(closing.saldoDeclarado), target.moneda)} · diferencia {formatCurrency(Number(closing.diferencia), target.moneda)}</p>
                                <p className="mt-1 text-xs">V{closing.version} · {formatDateTime(closing.cerradoEn)} · {closing.cerradoPor.nombreCompleto}</p>
                                {closing.estado === 'REABIERTO' && <p className="mt-1 text-xs font-semibold">Reabierto: {closing.motivoReapertura || 'sin motivo informado'}</p>}
                            </>}
                            <div className="mt-4 flex flex-wrap gap-2">
                                {canCloseCash && !isClosed && (target.cuenta === 'CAJA' || target.cuentaBancariaId) && <button type="button" disabled={!known || saldoSistema === undefined || locked}
                                    onClick={() => saldoSistema !== undefined && setClosingTarget({ target, period: selectedPeriod, balance: saldoSistema, version: closing?.version ?? 0 })}
                                    className="disabled:opacity-50 min-h-11 rounded-lg border border-indigo-300 bg-white px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-50">Cerrar</button>}
                                {canReopenCash && isClosed && closing && <button type="button" disabled={locked} onClick={() => setReopening({ target, closing })} className="min-h-11 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100">Reabrir</button>}
                                {closing && <details className="min-w-0 basis-full text-xs text-gray-800"><summary className="flex min-h-11 cursor-pointer items-center rounded-lg border border-gray-300 bg-white px-3 font-bold hover:bg-gray-50">Historial ({closing.eventos.length})</summary><ol className="mt-1 break-words space-y-1 rounded-lg border border-gray-200 bg-white p-3 shadow-lg">{closing.eventos.map(evento => <li key={evento.id}><span className="font-bold">V{evento.version} · {evento.tipo === 'CIERRE' ? 'Cierre' : 'Reapertura'}</span> · {formatDateTime(evento.fechaCreacion)} · {evento.usuario.nombreCompleto}{evento.motivo ? ` · ${evento.motivo}` : ''}</li>)}</ol></details>}
                            </div>
                        </article>;
                    })}
                </div>
            </details>
        {known && !locked && closingTarget && canCloseCash && meta && closingTarget.period === selectedPeriod && <CashClosingDialog
            label={closingTarget.target.label} period={selectedPeriod} currency={closingTarget.target.moneda}
            balance={closingTarget.balance} onClose={() => setClosingTarget(undefined)}
            onConfirm={(saldoDeclarado, motivoDiferencia) => {
                const { cuenta, cuentaBancariaId, moneda, label } = closingTarget.target;
                return change(() => cajachicaService.cerrarPeriodo({
                    periodo: selectedPeriod, cuenta, cuentaBancariaId, moneda, saldoDeclarado, motivoDiferencia, version: closingTarget.version
                }), label + ' cerrado para el período seleccionado');
            }}
        />}
        {known && !locked && canReopenCash && reopening && reopening.closing.periodo.slice(0, 10) === selectedPeriod &&
            <ReversalModal isOpen action="reopen" title={'Reabrir ' + reopening.target.label} onClose={() => setReopening(undefined)}
                description={'Período ' + formatMonthYear(selectedPeriod) + '. Esta acción quedará auditada.'}
                onConfirm={motivo => change(
                    () => cajachicaService.reabrirPeriodo(reopening.closing.id, motivo, reopening.closing.version),
                    reopening.target.label + ' reabierto. Podés registrar la corrección y cerrarlo nuevamente.'
                )} />}
    </>;
}
