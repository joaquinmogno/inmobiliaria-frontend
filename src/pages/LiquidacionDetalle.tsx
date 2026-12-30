import { pendingFinancialRequest } from '../services/financial-retry';
import { useMobileLayout } from '../hooks/useMobileLayout';
import RentPrepaymentPanel from '../features/liquidations/RentPrepaymentPanel';
import RentAccountPanel from '../features/liquidations/RentAccountPanel';
import OwnerCollections from '../features/liquidations/OwnerCollections';
import { installmentOutstanding } from '../utils/installments';
import CurrencyAmounts from '../components/CurrencyAmounts';
import LoadingState from '../components/LoadingState';
import { useEffect, useState } from "react";
import { Menu, MenuButton, MenuItem, MenuItems } from "@headlessui/react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { toast } from "react-hot-toast";
import { liquidacionesService, liquidationNoteRecipientLabels, settlementStatusLabel, type ContractLiquidationTimeline } from "../services/liquidaciones.service";
import {
    ChevronLeftIcon,
    ChevronDownIcon,
    PlusIcon,
    TrashIcon,
    PrinterIcon,
    CheckIcon,
    BanknotesIcon,
    DocumentChartBarIcon,
    BuildingOfficeIcon,
    DocumentTextIcon,
    PencilSquareIcon
} from "@heroicons/react/24/outline";
import MovimientoModal from "../components/MovimientoModal";
import ConfirmationModal from "../components/ConfirmationModal";
import PaymentModal from "../components/PaymentModal";
import OwnerPaymentModal from "../components/OwnerPaymentModal";
import ReversalModal from "../components/ReversalModal";
import LiquidationAdjustmentModal from "../components/LiquidationAdjustmentModal";
import TenantCreditApplicationModal from "../components/TenantCreditApplicationModal";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../utils/permissions";
import AuditTrail from "../components/AuditTrail";
import { formatCurrency as formatMoney, type Moneda , formatCurrencyWithCents } from "../utils/currency";
import { formatDate, formatDateTime, formatMonthYear } from "../utils/date";
import {
    getOwnerNetAmount,
    getCurrencySummaries,
    getPeriodCurrencySummaries,
    getTenantRemainingBalance,
    isLiquidationEditable
} from "../features/liquidations/liquidation-detail.model";
import { useLiquidationDetailController } from "../features/liquidations/useLiquidationDetailController";
import LiquidationContractModal from "../components/LiquidationContractModal";
import LiquidationSummary from "../features/liquidations/LiquidationSummary";
import LiquidationTermsModal from "../features/liquidations/LiquidationTermsModal";
import LiquidationNoteModal from "../features/liquidations/LiquidationNoteModal";
import ContractInternalNote from "../features/liquidations/ContractInternalNote";

const ownerMovementStatus = {
    VIGENTE: { label: 'Vigente', className: 'bg-emerald-100 text-emerald-800' },
    REVERTIDO: { label: 'Revertido', className: 'bg-amber-100 text-amber-800' },
    ANULADO: { label: 'Anulado', className: 'bg-red-100 text-red-800' },
    REVERSION: { label: 'Reversión', className: 'bg-indigo-100 text-indigo-800' }
} as const;

export default function LiquidacionDetalle() {
    const mobile = useMobileLayout();
    const navigate = useNavigate();
    const location = useLocation();
    const { user } = useAuth();
    const canEditLiquidations = hasPermission(user, "liquidaciones.editar");
    const canEditContracts = hasPermission(user, "contratos.editar");
    const canViewContracts = hasPermission(user, "contratos.ver");
    const canRenewContracts = hasPermission(user, "contratos.crear");
    const canConfirmLiquidations = hasPermission(user, "liquidaciones.confirmar");
    const canPayOwners = hasPermission(user, "liquidaciones.pagar_propietario");
    const canAdvanceOwnerFunds = hasPermission(user, "liquidaciones.adelantar_propietario");
    const canAdjustLiquidations = hasPermission(user, "liquidaciones.ajustar");
    const canReverseOwnerPayments = hasPermission(user, "liquidaciones.anular_pago_propietario");
    const canDeleteLiquidations = hasPermission(user, "liquidaciones.eliminar");
    const canCreatePayments = hasPermission(user, "pagos.crear");
    const canReverseTenantPayments = hasPermission(user, "pagos.eliminar");
    const { id } = useParams<{ id: string }>();
    const [ownerPaymentTab, setOwnerPaymentTab] = useState<'RESUMEN' | 'MOVIMIENTOS'>('RESUMEN');
    const [timeline, setTimeline] = useState<ContractLiquidationTimeline | null>(null);
    const [showContract, setShowContract] = useState(false);
    const [termsMode, setTermsMode] = useState<'ALQUILER' | 'HONORARIOS' | null>(null);
    const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
    const {
        loadLiquidation, liquidacion, isLoading, isLoadingAudit, deudaResumen, cuentaAlquiler, cuentaAlquilerError,
        isMovimientoModalOpen, setIsMovimientoModalOpen,
        confirmError,
        movimientoAEliminar, setMovimientoAEliminar,
        isPaymentModalOpen, setIsPaymentModalOpen,
        isOwnerPaymentModalOpen, setIsOwnerPaymentModalOpen,
        ownerPaymentToReverse, setOwnerPaymentToReverse,
        isDeleteModalOpen, setIsDeleteModalOpen,
        isAdjustmentModalOpen, setIsAdjustmentModalOpen,
        creditToApply, setCreditToApply,
        tenantPaymentToReverse, setTenantPaymentToReverse,
        loadAuditPage, handleAddMovimiento, handleSaveNote, handleSaveInternalNote, handleDeleteMovimiento, handleConfirmar,
        handleSavePayment, handleUpdateHonorarios, handleUpdateAlquiler, handleCreateAdjustment, handleApplyTenantCredit, handleSaveOwnerPayment, handleReverseOwnerPayment, handleReverseTenantPayment, handleDelete, goToList
    } = useLiquidationDetailController(id);

    useEffect(() => {
        if (!liquidacion?.contratoId) return;
        let active = true;
        void liquidacionesService.getContractTimeline(liquidacion.contratoId).then(value => { if (active) setTimeline(value); }).catch(() => {});
        return () => { active = false; };
    }, [liquidacion?.contratoId]);

    useEffect(() => {
        if (isLoading || location.hash !== '#comprobantes') return;
        const frame = window.requestAnimationFrame(() => {
            const section = document.getElementById('liquidation-vouchers') as HTMLDetailsElement | null;
            if (!section) return;
            section.open = true;
            section.scrollIntoView({ block: 'start' });
            section.querySelector('summary')?.focus({ preventScroll: true });
        });
        return () => window.cancelAnimationFrame(frame);
    }, [isLoading, location.hash, id]);

    const formatCurrency = (monto: number, moneda: Moneda = liquidacion?.moneda || "ARS") => formatMoney(monto, moneda);

    const formatPeriod = (dateStr: string) => {
        return formatMonthYear(dateStr);
    };

    if (isLoading) return <LoadingState label="Cargando liquidación…" />;

    if (!liquidacion) return (
        <div className="text-center py-20">
            <div className="bg-red-50 text-status-danger p-4 rounded-xl inline-block mb-4">
                <DocumentChartBarIcon className="w-12 h-12" />
            </div>
            <h3 className="text-xl font-bold text-gray-900">No se encontró la liquidación</h3>
            <button
                onClick={goToList}
                className="mt-4 text-indigo-600 font-bold hover:underline"
            >
                Volver a la lista
            </button>
        </div>
    );

    const ingresos = liquidacion.movimientos?.filter(m => m.tipo === 'INGRESO') || [];
    const descuentos = liquidacion.movimientos?.filter(m => m.tipo === 'DESCUENTO') || [];
    const ownerPaymentHistory = liquidacion.historialPagosPropietario || [];
    const currencySummaries = getCurrencySummaries(liquidacion);
    const contractCurrencySummary = currencySummaries.find(summary => summary.moneda === liquidacion.moneda) || currencySummaries[0];
    const creditTargets = deudaResumen?.detalle?.filter(row => row.id !== liquidacion.id && row.moneda === liquidacion.moneda && row.deuda > 0) || [];
    const ownerPaid = contractCurrencySummary.pagadoPropietario;
    const ownerTotal = contractCurrencySummary.importeAEntregarPropietario ?? contractCurrencySummary.montoPropietario;
    const ownerRemaining = Math.max(0, ownerTotal - ownerPaid);
    const tenantCollectionPending = ['PENDIENTE', 'PARCIAL'].includes(liquidacion.estadoCobroInquilino);
    const ownerPaymentPending = currencySummaries.some(summary => summary.saldoPropietario > 0);
    const earlierPeriods = timeline?.periodos.filter(item => item.periodo < liquidacion.periodo && item.liquidacionId).reverse() || [];
    const finalMonth = Boolean(liquidacion.contrato?.fechaEntregaLlaves && liquidacion.contrato.fechaEntregaLlaves.slice(0, 7) === liquidacion.periodo.slice(0, 7));
    const rentUpdateDue = Boolean(!finalMonth && liquidacion.contrato?.requiereActualizacion
        && liquidacion.contrato.fechaProximaActualizacion
        && liquidacion.contrato.fechaProximaActualizacion.slice(0, 7) <= liquidacion.periodo.slice(0, 7));
    const confirmIssues = [
        !liquidacion.contrato?.inquilinos.find(item => item.esPrincipal) ? 'Falta definir un inquilino principal.' : null,
        !liquidacion.contrato?.propietarios.find(item => item.esPrincipal) ? 'Falta definir un propietario principal.' : null,
        Number(liquidacion.montoAlquilerBase) <= 0 ? 'El alquiler debe ser mayor que cero.' : null,
        !finalMonth && liquidacion.contrato?.requiereActualizacion && !liquidacion.contrato.fechaProximaActualizacion ? 'Falta definir la fecha de próxima actualización del alquiler.' : null,
        finalMonth && !liquidacion.alquilerExcepcional ? 'Revisá y guardá el importe manual de los días hasta la entrega de llaves antes de confirmar.' : null,
        rentUpdateDue ? canEditContracts
            ? 'La actualización del alquiler está pendiente: cargá el nuevo importe y guardalo para los próximos meses antes de confirmar.'
            : 'La actualización del alquiler está pendiente: necesitás que alguien con permiso de edición de contratos cargue el nuevo importe antes de confirmar.' : null,
        Number(liquidacion.netoACobrar) <= 0 ? 'El total a cobrar debe ser mayor que cero.' : null,
        !Number(liquidacion.montoAlquilerAnticipado) && Number(liquidacion.montoPropietario) < 0 ? 'El total del propietario no puede ser negativo.' : null
    ].filter((message): message is string => Boolean(message));

    // Los importes quedan congelados al confirmar; luego sólo avanza el flujo de cobro/pago.
    const esEditable = isLiquidationEditable(liquidacion.estado);
    const canEditNote = canEditLiquidations && liquidacion.estado !== 'ANULADA';
    const latestVoucherVersion = Math.max(0, ...(liquidacion.comprobantes || []).map(voucher => voucher.version)) || undefined;

    const actions = (
                <div data-testid="liquidation-primary-actions" className="ui-page-actions min-w-0 lg:ml-auto">
                    {canAdjustLiquidations && pendingFinancialRequest(`/liquidaciones/${liquidacion.id}/ajustes`) && (
                        <button type="button" className="ui-button ui-button-secondary" onClick={() => setIsAdjustmentModalOpen(true)}>Revisar ajuste pendiente</button>
                    )}
                    {canConfirmLiquidations && liquidacion.estado === 'BORRADOR' && (
                        <button
                            onClick={() => void handleConfirmar()}
                            className="ui-button ui-button-primary"
                        >
                            <CheckIcon className="w-5 h-5" />
                            Confirmar liquidación
                        </button>
                    )}
                    {liquidacion.estado === 'BORRADOR' && <button type="button" onClick={() => { toast.success('Borrador guardado'); navigate(`/liquidaciones/contrato/${liquidacion.contratoId}?periodo=${liquidacion.periodo.slice(0, 7)}`); }} className="ui-button ui-button-secondary">Guardar borrador</button>}
                    {canCreatePayments && liquidacion.estado === 'CONFIRMADA' && tenantCollectionPending && (
                        <button
                            onClick={() => setIsPaymentModalOpen(true)}
                            className="ui-button ui-button-primary"
                        >
                            <BanknotesIcon className="w-5 h-5" />
                            Registrar pago del inquilino
                        </button>
                    )}
                    {canPayOwners && liquidacion.estado === 'CONFIRMADA' && ownerPaymentPending && (
                        <button
                            onClick={() => setIsOwnerPaymentModalOpen(true)}
                            className={`ui-button ${canCreatePayments && tenantCollectionPending ? 'ui-button-secondary' : 'ui-button-primary'}`}
                        >
                            <BuildingOfficeIcon className="w-5 h-5" />
                            Pagar a {liquidacion.propietarioNombre || liquidacion.propietarioPago?.nombreCompleto || liquidacion.contrato?.propietarios.find(owner => owner.esPrincipal)?.persona.nombreCompleto || 'propietario'}
                        </button>
                    )}
                    <button type="button" className="ui-button ui-button-secondary" onClick={() => {
                        const section = document.getElementById('liquidation-vouchers') as HTMLDetailsElement | null;
                        if (section) { section.open = true; section.scrollIntoView({ block: 'start' }); section.querySelector('summary')?.focus({ preventScroll: true }); }
                        else navigate(`#comprobantes`);
                    }}><DocumentTextIcon className="h-4 w-4" />Comprobantes</button>
                    <Menu as="div" className="relative">
                        <MenuButton className="ui-button ui-button-secondary w-full sm:w-auto">Más opciones <ChevronDownIcon className="h-4 w-4" /></MenuButton>
                        <MenuItems transition className="ui-popover absolute right-0 z-30 mt-2 grid w-72 max-w-[calc(100vw-2rem)] gap-2 rounded-2xl border border-gray-200 bg-white p-3 shadow-xl focus:outline-none">
                    {canViewContracts && <MenuItem as="button" type="button" onClick={() => setShowContract(true)} className="flex min-h-[var(--ui-control-height)] items-center justify-center gap-2 rounded-xl border border-indigo-300 bg-white px-4 py-2.5 text-sm font-bold text-indigo-800">VER CONTRATO</MenuItem>}
                    {canRenewContracts && ['FINALIZADO', 'RESCINDIDO'].includes(liquidacion.contrato?.estado || '') && <MenuItem as="button" type="button" onClick={() => navigate('/contratos', { state: { renewContractId: liquidacion.contratoId } })} className="flex min-h-[var(--ui-control-height)] items-center justify-center rounded-xl bg-violet-700 px-4 py-2.5 text-sm font-bold text-white">RENOVAR CONTRATO</MenuItem>}
                    {canAdjustLiquidations && liquidacion.estado === 'CONFIRMADA' && <MenuItem as="button" onClick={() => setIsAdjustmentModalOpen(true)} className="flex min-h-[var(--ui-control-height)] items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-white px-4 py-2.5 text-sm font-bold text-indigo-700 hover:bg-indigo-50">Emitir ajuste</MenuItem>}
                    {canReverseOwnerPayments && ownerPaymentHistory.some(movement => movement.tipo === 'PAGO' && movement.estado === 'VIGENTE') && (
                        <MenuItem as="button"
                            onClick={() => setOwnerPaymentToReverse(ownerPaymentHistory.find(movement => movement.tipo === 'PAGO' && movement.estado === 'VIGENTE')?.pagoPropietarioId || null)}
                            className="flex min-h-[var(--ui-control-height)] items-center justify-center rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-bold text-red-700 transition-all hover:bg-red-50"
                        >
                            Anular pago al propietario
                        </MenuItem>
                    )}
                    <MenuItem as="button"
                        onClick={() => void liquidacionesService.downloadPdf(Number(id), latestVoucherVersion).catch(error => toast.error(error instanceof Error ? error.message : 'No se pudo abrir el PDF'))}
                        className="flex min-h-[var(--ui-control-height)] items-center justify-center gap-2 bg-white text-gray-700 border border-gray-200 px-4 py-2.5 rounded-xl hover:bg-gray-50 transition-all font-bold text-sm cursor-pointer"
                        title="Comprobante para el inquilino"
                    >
                        <PrinterIcon className="w-5 h-5" />
                        Comprobante del inquilino
                    </MenuItem>
                    <MenuItem as="button"
                        onClick={() => void liquidacionesService.downloadPdfPropietario(Number(id), latestVoucherVersion).catch(error => toast.error(error instanceof Error ? error.message : 'No se pudo abrir el PDF'))}
                        className="flex min-h-[var(--ui-control-height)] items-center justify-center gap-2 bg-white text-gray-700 border border-gray-200 px-4 py-2.5 rounded-xl hover:bg-gray-50 transition-all font-bold text-sm cursor-pointer"
                        title="Liquidación para el propietario con honorarios"
                    >
                        <DocumentChartBarIcon className="w-5 h-5" />
                        Liquidación del propietario
                    </MenuItem>                        </MenuItems>
                    </Menu>
                </div>
    );
    return (
        <div className="ui-page pb-8">
            {/* Top Navigation & Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                <button
                    onClick={goToList}
                    className="ui-button ui-button-ghost self-start"
                >
                    <ChevronLeftIcon className="w-4 h-4" />
                    Volver
                </button>
                {!mobile && actions}
            </div>

            <LiquidationSummary mobileActions={mobile && actions} liquidacion={liquidacion} summaries={currencySummaries} canEdit={esEditable && canEditLiquidations} onEditRent={() => setTermsMode('ALQUILER')} onEditFees={() => setTermsMode('HONORARIOS')} rentAccount={cuentaAlquiler} />
            <RentAccountPanel key={liquidacion.id} account={cuentaAlquiler} error={cuentaAlquilerError} liquidacion={liquidacion} canCollect={canCreatePayments} canReverse={canReverseTenantPayments} onChanged={() => loadLiquidation(false)} />
            <OwnerCollections liquidacion={liquidacion} onChanged={loadLiquidation} />

            <ContractInternalNote key={liquidacion.contratoId} note={liquidacion.notaInternaContrato} canEdit={canEditLiquidations} onSave={handleSaveInternalNote} />

            {((liquidacion.estado === 'BORRADOR' && confirmIssues.length > 0) || confirmError) && <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900"><p className="font-semibold">{liquidacion.estado === 'BORRADOR' ? 'Revisá antes de confirmar' : 'Revisá el estado actualizado'}</p>{liquidacion.estado === 'BORRADOR' && confirmIssues.map(message => <p key={message}>• {message}</p>)}{confirmError && <p>• {confirmError}</p>}</div>}

            <section aria-labelledby="liquidation-concepts-title" className="ui-panel p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="liquidation-concepts-title" className="text-base font-semibold text-gray-900">Conceptos y cálculo detallado</h2>
                    <div className="flex flex-wrap items-center gap-2">
                        {canEditNote && <button type="button" onClick={() => setIsNoteModalOpen(true)} className="ui-button ui-button-ghost"><DocumentTextIcon className="h-5 w-5" />Nota para liquidación</button>}
                        {esEditable && canEditLiquidations && <button type="button" onClick={() => setIsMovimientoModalOpen(true)} className="ui-button ui-button-secondary"><PlusIcon className="h-5 w-5" />Agregar movimiento</button>}
                    </div>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-5 lg:grid-cols-2">
                {/* Ingresos Column */}
                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                            <div className="h-2 w-2 rounded-full bg-emerald-600" />
                            Ingresos
                        </h3>

                    </div>
                    <div className="space-y-2 lg:hidden">
                        {ingresos.map(m => <article key={m.id} className="border-b border-slate-100 py-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-sm font-bold text-gray-900">{m.concepto}</p>{m.observaciones && <p className="mt-1 break-words text-xs text-gray-700">{m.observaciones}</p>}</div><p className="shrink-0 text-sm font-semibold text-gray-950">{formatCurrency(m.monto, m.moneda)}</p></div>{esEditable && canEditLiquidations && <button type="button" onClick={() => setMovimientoAEliminar(m.id)} data-danger-trigger="true" className="mt-3 min-h-[var(--ui-control-height)] rounded-xl border border-red-300 px-3 text-sm font-bold text-red-800">Eliminar concepto</button>}</article>)}
                        {ingresos.length === 0 && <p className="border-b border-slate-100 py-4 text-sm text-gray-700">No hay ingresos registrados.</p>}
                    </div>
                    <div className="hidden overflow-x-auto border-y border-slate-100 lg:block">
                        <table className="tabular-nums w-full table-fixed">
                            <thead>
                                <tr className="bg-gray-50/50 border-b border-gray-100">
                                    <th className="text-left py-2 px-3 text-xs font-semibold text-gray-600 uppercase tracking-widest">Concepto</th>
                                    <th className="text-right py-2 px-3 text-xs font-semibold text-gray-600 uppercase tracking-widest">Monto</th>
                                    {esEditable && canEditLiquidations && <th className="w-10"><span className="sr-only">Acciones</span></th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {ingresos.map(m => (
                                    <tr key={m.id} className="group transition-colors hover:bg-green-50/30">
                                        <td className="py-2 px-3">
                                            <p className="break-words text-sm font-bold text-gray-900 [overflow-wrap:anywhere]">{m.concepto}</p>
                                            {m.observaciones && <p className="mt-0.5 break-words text-xs text-gray-600 [overflow-wrap:anywhere]">{m.observaciones}</p>}
                                        </td>
                                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-gray-900 text-sm">
                                            {formatCurrency(m.monto, m.moneda)}
                                        </td>
                                        {esEditable && canEditLiquidations && (
                                            <td className="pr-2">
                                                <button
                                                    onClick={() => setMovimientoAEliminar(m.id)}
                                                    data-danger-trigger="true"
                                                    className="destructive-icon-action flex h-[var(--ui-control-height)] w-[var(--ui-control-height)] items-center justify-center rounded-lg transition-colors sm:opacity-70 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                                                    aria-label="Eliminar movimiento"
                                                >
                                                    <TrashIcon className="w-4 h-4" />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                                {ingresos.length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="py-6 text-center text-sm text-gray-600 italic">No hay ingresos registrados</td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot className="bg-green-50/50">
                                {currencySummaries.filter(summary => summary.totalIngresos > 0).map(summary => <tr key={summary.moneda}>
                                    <td className="py-2 px-3 text-xs font-semibold text-green-800 uppercase tracking-widest">Subtotal ingresos · {summary.moneda}</td>
                                    <td className="py-2 px-3 text-right font-semibold text-green-800 text-base">{formatCurrency(summary.totalIngresos, summary.moneda)}</td>
                                    {esEditable && canEditLiquidations && <td></td>}
                                </tr>)}
                            </tfoot>
                        </table>
                    </div>
                </div>

                {/* Descuentos Column */}
                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                            <div className="h-2 w-2 rounded-full bg-red-600" />
                            Egresos / Descuentos
                        </h3>
                    </div>
                    <div className="space-y-2 lg:hidden">
                        {descuentos.map(m => <article key={m.id} className="border-b border-slate-100 py-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="break-words text-sm font-bold text-gray-900">{m.concepto}</p>{m.observaciones && <p className="mt-1 break-words text-xs text-gray-700">{m.observaciones}</p>}</div><p className="shrink-0 text-sm font-semibold text-red-800">({formatCurrency(m.monto, m.moneda)})</p></div>{esEditable && canEditLiquidations && <button type="button" onClick={() => setMovimientoAEliminar(m.id)} data-danger-trigger="true" className="mt-3 min-h-[var(--ui-control-height)] rounded-xl border border-red-300 px-3 text-sm font-bold text-red-800">Eliminar concepto</button>}</article>)}
                        {descuentos.length === 0 && <p className="border-b border-slate-100 py-4 text-sm text-gray-700">No hay descuentos registrados.</p>}
                    </div>
                    <div className="hidden overflow-x-auto border-y border-slate-100 lg:block">
                        <table className="tabular-nums w-full table-fixed">
                            <thead>
                                <tr className="bg-gray-50/50 border-b border-gray-100">
                                    <th className="text-left py-2 px-3 text-xs font-semibold text-gray-600 uppercase tracking-widest">Concepto</th>
                                    <th className="text-right py-2 px-3 text-xs font-semibold text-gray-600 uppercase tracking-widest">Monto</th>
                                    {esEditable && canEditLiquidations && <th className="w-10"><span className="sr-only">Acciones</span></th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {descuentos.map(m => (
                                    <tr key={m.id} className="group transition-colors hover:bg-red-50/30">
                                        <td className="py-2 px-3">
                                            <p className="break-words text-sm font-bold text-gray-900 [overflow-wrap:anywhere]">{m.concepto}</p>
                                            {m.observaciones && <p className="mt-0.5 break-words text-xs text-gray-600 [overflow-wrap:anywhere]">{m.observaciones}</p>}
                                        </td>
                                        <td className="py-2 px-3 text-right tabular-nums font-semibold text-status-danger text-sm">
                                            ({formatCurrency(m.monto, m.moneda)})
                                        </td>
                                        {esEditable && canEditLiquidations && (
                                            <td className="pr-2">
                                                <button
                                                    onClick={() => setMovimientoAEliminar(m.id)}
                                                    data-danger-trigger="true"
                                                    className="destructive-icon-action flex h-[var(--ui-control-height)] w-[var(--ui-control-height)] items-center justify-center rounded-lg transition-colors sm:opacity-70 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
                                                    aria-label="Eliminar movimiento"
                                                >
                                                    <TrashIcon className="w-4 h-4" />
                                                </button>
                                            </td>
                                        )}
                                    </tr>
                                ))}
                                {descuentos.length === 0 && (
                                    <tr>
                                        <td colSpan={3} className="py-6 text-center text-sm text-gray-600 italic">No hay descuentos registrados</td>
                                    </tr>
                                )}
                            </tbody>
                            <tfoot className="bg-red-50/50">
                                {currencySummaries.filter(summary => summary.totalDescuentos > 0).map(summary => <tr key={summary.moneda}>
                                    <td className="py-2 px-3 text-xs font-semibold text-red-800 uppercase tracking-widest">Subtotal descuentos · {summary.moneda}</td>
                                    <td className="py-2 px-3 text-right font-semibold text-red-800 text-base">({formatCurrency(summary.totalDescuentos, summary.moneda)})</td>
                                    {esEditable && canEditLiquidations && <td></td>}
                                </tr>)}
                            </tfoot>
                        </table>
                    </div>
                </div>
                </div>
            </section>

            <RentPrepaymentPanel contractId={liquidacion.contratoId} moneda={liquidacion.moneda} montoMensual={Number(liquidacion.montoAlquilerBase)} periodo={liquidacion.periodo} onChanged={loadLiquidation} />

            {liquidacion.notaLiquidacion && <section aria-labelledby="liquidation-note-title" className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="liquidation-note-title" className="flex items-center gap-2 font-semibold text-indigo-950"><DocumentTextIcon className="h-5 w-5" />Aclaraciones</h2>
                    {canEditNote && <button type="button" onClick={() => setIsNoteModalOpen(true)} className="inline-flex min-h-[var(--ui-control-height)] items-center gap-2 rounded-xl px-3 text-sm font-bold text-indigo-800 hover:bg-indigo-100 print:hidden"><PencilSquareIcon className="h-5 w-5" />Editar nota</button>}
                </div>
                <p className="mt-2 whitespace-pre-wrap break-words text-sm text-gray-900 [overflow-wrap:anywhere]">{liquidacion.notaLiquidacion}</p>
                <p className="mt-3 text-xs font-semibold text-indigo-800">PDF: {liquidationNoteRecipientLabels[liquidacion.destinatarioNotaLiquidacion || 'AMBOS']}</p>
            </section>}

            <details className="ui-panel p-4">
                <summary className="flex min-h-[var(--ui-control-height)] cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-gray-950"><span>Cobros de inquilinos</span><span className="text-xs font-semibold text-indigo-800">{settlementStatusLabel(liquidacion.estadoCobroInquilino)} · {liquidacion.pagos?.length || 0} cobros <ChevronDownIcon className="ml-2 inline h-4 w-4" /></span></summary>
            {(liquidacion.pagos?.length || 0) > 0 && (
                <div className="mt-3 space-y-4">
                    <div className="space-y-2 lg:hidden">
                        {liquidacion.pagos?.map(p => <article key={p.id} className="border-b border-slate-100 py-4"><div className="flex items-start justify-between gap-3"><div><p className="font-bold text-gray-950">{formatDate(p.fechaPago)} · {p.metodoPago.toLocaleLowerCase()}</p><p className="mt-1 break-words text-sm text-gray-700">{p.comprobante || p.observaciones || 'Sin referencia'} · {p.movimientoCaja?.cuentaBancaria ? `${p.movimientoCaja.cuentaBancaria.banco} · ${p.movimientoCaja.cuentaBancaria.nombre}` : p.movimientoCaja?.cuenta || 'Caja'} · registró {p.creadoPor?.nombreCompleto || 'Sistema'}</p>{p.imputacionesCuotas?.map(item => <p key={item.cuotaId} className="text-xs text-blue-800">{item.cuota.plan.concepto} · cuota {item.cuota.numeroCuota}: {formatCurrency(Number(item.monto), p.moneda)}</p>)}</div><p className="shrink-0 font-semibold text-green-800">{formatCurrency(Number(p.monto), p.moneda)}</p></div>{canReverseTenantPayments && liquidacion.estado === 'CONFIRMADA' && <button type="button" data-danger-trigger="true" onClick={() => setTenantPaymentToReverse(p.id)} className="mt-3 min-h-[var(--ui-control-height)] rounded-xl border border-red-300 px-3 text-sm font-bold text-red-800">Anular cobro</button>}</article>)}
                    </div>
                    <div className="hidden overflow-x-auto border-y border-slate-100 lg:block">
                        <table className="tabular-nums w-full min-w-[48rem]">
                            <thead>
                                <tr className="bg-gray-50/50 border-b border-gray-100">
                                    <th className="text-left py-4 px-6 text-xs font-semibold text-gray-600 uppercase tracking-widest">Fecha</th>
                                    <th className="text-left py-4 px-6 text-xs font-semibold text-gray-600 uppercase tracking-widest">Método</th>
                                    <th className="text-left py-4 px-6 text-xs font-semibold text-gray-600 uppercase tracking-widest">Detalle</th>
                                    <th className="text-left py-4 px-6 text-xs font-semibold text-gray-600 uppercase tracking-widest">Registró</th>
                                    <th className="text-right py-4 px-6 text-xs font-semibold text-gray-600 uppercase tracking-widest">Monto</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-50">
                                {liquidacion.pagos?.map(p => (
                                    <tr key={p.id} className="transition-colors hover:bg-indigo-50/20">
                                        <td className="py-4 px-6 text-sm font-bold text-gray-900">
                                            {formatDate(p.fechaPago)}
                                        </td>
                                        <td className="py-4 px-6">
                                            <span className="bg-indigo-50 text-indigo-700 px-2 py-1 rounded text-xs font-semibold tracking-widest uppercase">
                                                {p.metodoPago}
                                            </span>
                                        </td>
                                        <td className="break-words py-4 px-6 text-sm font-medium text-content-muted [overflow-wrap:anywhere]">
                                            <p>{p.comprobante || p.observaciones || 'Sin referencia'}</p>
                                            <p className="mt-1 text-xs text-gray-600">{p.movimientoCaja?.cuentaBancaria ? `${p.movimientoCaja.cuentaBancaria.banco} · ${p.movimientoCaja.cuentaBancaria.nombre}` : p.movimientoCaja?.cuenta || 'Caja'}</p>
                                            {p.imputacionesCuotas?.map(item => <p key={item.cuotaId} className="mt-1 text-xs text-blue-800">{item.cuota.plan.concepto} · cuota {item.cuota.numeroCuota}: {formatCurrency(Number(item.monto))}</p>)}
                                            {canReverseTenantPayments && liquidacion.estado === 'CONFIRMADA' && <button type="button" data-danger-trigger="true" onClick={() => setTenantPaymentToReverse(p.id)} className="mt-2 block rounded-lg border border-red-300 px-3 py-2 text-xs font-bold text-red-800 hover:bg-red-50">Anular cobro</button>}
                                        </td>
                                        <td className="break-words py-4 px-6 text-sm font-medium text-content-muted [overflow-wrap:anywhere]">
                                            {p.creadoPor?.nombreCompleto || "Sistema"}
                                        </td>
                                        <td className="py-4 px-6 text-right tabular-nums font-semibold text-status-success text-sm">
                                            {formatCurrency(Number(p.monto), p.moneda)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot className="bg-indigo-50/30">
                                <tr>
                                    <td colSpan={4} className="py-4 px-6 text-xs font-semibold text-indigo-800 uppercase tracking-widest">Total Percibido</td>
                                    <td className="py-4 px-6 text-right font-semibold text-indigo-800 text-base">
                                        {currencySummaries.map(summary => <span key={summary.moneda} className="block">{formatCurrency(summary.cobradoInquilino, summary.moneda)}</span>)}
                                    </td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>

                    {/* Remaining Liquidation Debt */}
                    {liquidacion.estado === 'CONFIRMADA' && tenantCollectionPending && (
                        <div className="flex justify-end pr-6">
                            <div className="text-right">
                                <p className="text-xs font-semibold text-gray-600 uppercase tracking-widest mb-1">Saldo Remanente Inquilino</p>
                                <p className="break-words text-xl font-semibold text-status-danger [overflow-wrap:anywhere]">
                                    {currencySummaries.map(summary => <span key={summary.moneda} className="block">{formatCurrency(summary.saldoInquilino, summary.moneda)}</span>)}
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            )}

                {!(liquidacion.pagos?.length) && <p className="py-3 text-sm text-gray-600">Todavía no hay cobros registrados en esta liquidación.</p>}
            </details>

            <details className="ui-panel p-4" aria-labelledby="owner-payment-history-title">
                <summary className="flex min-h-[var(--ui-control-height)] cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-gray-950"><span id="owner-payment-history-title">Pagos al propietario</span><span className="text-xs font-semibold text-orange-800">{settlementStatusLabel(liquidacion.estadoPagoPropietario)} · {ownerPaymentHistory.length} movimientos <ChevronDownIcon className="ml-2 inline h-4 w-4" /></span></summary>
                <div className="mt-4 flex w-full gap-1 rounded-xl bg-orange-100/70 p-1 sm:w-fit" role="tablist" aria-label="Pagos al propietario">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={ownerPaymentTab === 'RESUMEN'}
                        onClick={() => setOwnerPaymentTab('RESUMEN')}
                        className={`min-h-10 rounded-lg px-3 text-sm font-bold transition ${ownerPaymentTab === 'RESUMEN' ? 'bg-white text-orange-950 shadow-sm' : 'text-orange-800 hover:bg-white/60'}`}
                    >
                        Resumen
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={ownerPaymentTab === 'MOVIMIENTOS'}
                        onClick={() => setOwnerPaymentTab('MOVIMIENTOS')}
                        className={`min-h-10 rounded-lg px-3 text-sm font-bold transition ${ownerPaymentTab === 'MOVIMIENTOS' ? 'bg-white text-orange-950 shadow-sm' : 'text-orange-800 hover:bg-white/60'}`}
                    >
                        Movimientos al propietario
                    </button>
                </div>

                {ownerPaymentTab === 'RESUMEN' ? (
                    <div role="tabpanel" className="ui-content-enter mt-4 grid gap-3 md:grid-cols-2">
                        {currencySummaries.filter(summary => summary.montoPropietario > 0 || summary.pagadoPropietario > 0).map(summary => (
                            <div key={summary.moneda} className="rounded-2xl border border-orange-100 bg-white p-4">
                                <p className="text-xs font-semibold uppercase tracking-wide text-orange-800">{summary.moneda} · pagos al propietario</p>
                                <dl className="mt-3 grid min-w-0 grid-cols-1 gap-2 tabular-nums [&>div]:flex [&>div]:flex-wrap [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-x-2 [&_dd]:ml-auto [&_dd]:text-right [&_dd]:[overflow-wrap:anywhere]">
                                    <div><dt className="text-xs font-bold text-gray-600">Neto a entregar</dt><dd className="mt-1 font-semibold text-gray-950">{formatCurrency(summary.importeAEntregarPropietario ?? summary.montoPropietario, summary.moneda)}</dd></div>
                                    <div><dt className="text-xs font-bold text-gray-600">Entregado</dt><dd className="mt-1 font-semibold text-orange-700">{formatCurrency(summary.pagadoPropietario, summary.moneda)}</dd></div>
                                    <div><dt className="text-xs font-bold text-gray-600">Saldo</dt><dd className={`mt-1 font-semibold ${summary.saldoPropietario > 0 ? 'text-status-danger' : 'text-status-success'}`}>{formatCurrency(summary.saldoPropietario, summary.moneda)}</dd></div>
                                </dl>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div role="tabpanel" className="ui-content-enter mt-4">
                        {ownerPaymentHistory.length === 0 ? (
                            <div className="rounded-2xl border border-dashed border-orange-200 bg-white p-6 text-center text-sm text-gray-700">
                                Todavía no hay entregas ni reversiones al propietario para esta liquidación.
                            </div>
                        ) : (
                            <>
                                <div className="space-y-3 lg:hidden">
                                    {ownerPaymentHistory.map(movement => {
                                        const status = ownerMovementStatus[movement.estado];
                                        const isReversal = movement.tipo === 'REVERSION';
                                        return (
                                            <article key={movement.id} className="rounded-2xl border border-orange-100 bg-white p-4">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div>
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <p className="font-semibold text-gray-950">{isReversal ? 'Reversión de pago' : 'Pago al propietario'}</p>
                                                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span>
                                                        </div>
                                                        <p className="mt-1 text-xs text-gray-600">{formatDate(movement.fecha)} · {movement.metodoPago === 'TARJETA_CREDITO' ? 'Tarjeta de crédito' : movement.metodoPago} · {movement.tarjetaDescripcion || movement.cuenta}</p>
                                                    </div>
                                                    <p className={`shrink-0 font-semibold ${isReversal ? 'text-status-success' : 'text-orange-700'}`}>{isReversal ? '+' : '-'}{formatCurrency(movement.monto, movement.moneda || liquidacion.moneda)}</p>
                                                </div>
                                                <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-orange-50/60 p-3 text-xs">
                                                    <div><dt className="font-bold text-gray-600">Comprobante</dt><dd className="mt-0.5 font-semibold text-gray-900">{movement.comprobante}</dd></div>
                                                    <div><dt className="font-bold text-gray-600">Saldo posterior</dt><dd className="mt-0.5 font-semibold text-gray-900">{formatCurrency(movement.saldoPosterior, movement.moneda || liquidacion.moneda)}</dd></div>
                                                </dl>
                                                <p className="mt-3 text-sm text-gray-700">{movement.observaciones || 'Sin observaciones'} · Registró {movement.creadoPor?.nombreCompleto || 'Sistema'}</p>
                                                {movement.reversionDeId && <p className="mt-2 text-xs font-semibold text-indigo-700">Revierte el asiento #{movement.reversionDeId}.</p>}
                                                {movement.reversionId && <p className="mt-2 text-xs font-semibold text-amber-800">Revertido por el asiento #{movement.reversionId}.</p>}
                                                {movement.montoAdelantoPropio > 0 && <p className="mt-2 text-xs font-semibold text-rose-800">Adelanto propio: {formatCurrency(movement.montoAdelantoPropio, movement.moneda || liquidacion.moneda)}{movement.motivoAdelanto ? ` · ${movement.motivoAdelanto}` : ''}</p>}
                                                {movement.motivoAnulacion && <p className="mt-2 text-xs text-red-700">Motivo de anulación: {movement.motivoAnulacion}</p>}
                                                {canReverseOwnerPayments && movement.tipo === 'PAGO' && movement.estado === 'VIGENTE' && <button type="button" data-danger-trigger="true" onClick={() => setOwnerPaymentToReverse(movement.pagoPropietarioId)} className="mt-3 min-h-10 rounded-xl border border-red-300 px-3 text-xs font-bold text-red-800">Anular esta entrega</button>}
                                            </article>
                                        );
                                    })}
                                </div>
                                <div className="hidden overflow-x-auto rounded-2xl border border-orange-100 bg-white lg:block">
                                    <table className="tabular-nums w-full min-w-[66rem]">
                                        <thead>
                                            <tr className="border-b border-orange-100 bg-orange-50/70">
                                                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">Fecha</th>
                                                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">Operación</th>
                                                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">Medio / cuenta</th>
                                                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">Comprobante</th>
                                                <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-gray-600">Registró / vínculo</th>
                                                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-600">Importe</th>
                                                <th className="px-4 py-3 text-right text-xs font-semibold uppercase tracking-wide text-gray-600">Saldo dueño</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-orange-50">
                                            {ownerPaymentHistory.map(movement => {
                                                const status = ownerMovementStatus[movement.estado];
                                                const isReversal = movement.tipo === 'REVERSION';
                                                return (
                                                    <tr key={movement.id} className="align-top hover:bg-orange-50/30">
                                                        <td className="whitespace-nowrap px-4 py-4 text-sm font-bold text-gray-900">{formatDate(movement.fecha)}</td>
                                                        <td className="px-4 py-4"><p className="text-sm font-bold text-gray-900">{isReversal ? 'Reversión' : 'Pago'}</p><span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-bold ${status.className}`}>{status.label}</span></td>
                                                        <td className="px-4 py-4 text-sm text-gray-700"><p className="font-semibold">{movement.metodoPago === 'TARJETA_CREDITO' ? 'Tarjeta de crédito' : movement.metodoPago}</p><p className="text-xs text-gray-600">{movement.tarjetaDescripcion || movement.cuenta}</p></td>
                                                        <td className="px-4 py-4 text-sm font-bold text-indigo-700">{movement.comprobante}</td>
                                                        <td className="max-w-64 px-4 py-4 text-sm text-gray-700"><p>{movement.creadoPor?.nombreCompleto || 'Sistema'}</p><p className="mt-1 text-xs text-gray-600">{movement.reversionDeId ? `Revierte asiento #${movement.reversionDeId}` : movement.reversionId ? `Revertido por asiento #${movement.reversionId}` : movement.observaciones || 'Sin observaciones'}</p>{movement.montoAdelantoPropio > 0 && <p className="mt-1 text-xs font-bold text-rose-800">Adelanto {formatCurrency(movement.montoAdelantoPropio, movement.moneda || liquidacion.moneda)}</p>}{canReverseOwnerPayments && movement.tipo === 'PAGO' && movement.estado === 'VIGENTE' && <button type="button" data-danger-trigger="true" onClick={() => setOwnerPaymentToReverse(movement.pagoPropietarioId)} className="mt-2 rounded-lg border border-red-300 px-2 py-1 text-xs font-bold text-red-800">Anular</button>}</td>
                                                        <td className={`whitespace-nowrap px-4 py-4 text-right tabular-nums text-sm font-semibold ${isReversal ? 'text-status-success' : 'text-orange-700'}`}>{isReversal ? '+' : '-'}{formatCurrency(movement.monto, movement.moneda || liquidacion.moneda)}</td>
                                                        <td className="whitespace-nowrap px-4 py-4 text-right tabular-nums text-sm font-semibold text-gray-900">{formatCurrency(movement.saldoPosterior, movement.moneda || liquidacion.moneda)}</td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </>
                        )}
                    </div>
                )}
            </details>

            <details className="ui-panel p-4">
                <summary className="flex min-h-[var(--ui-control-height)] cursor-pointer items-center justify-between font-semibold text-gray-950">Datos del contrato y del período <ChevronDownIcon className="h-4 w-4 text-gray-600" /></summary>
                <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                    <div><dt className="text-xs font-bold text-gray-600">Próxima actualización</dt><dd>{liquidacion.contrato?.requiereActualizacion ? formatDate(liquidacion.contrato.fechaProximaActualizacion) : 'No programada'}</dd></div>
                    <div><dt className="text-xs font-bold text-gray-600">Fin de contrato</dt><dd>{formatDate(liquidacion.contrato?.fechaFin)}</dd></div>
                    <div><dt className="text-xs font-bold text-gray-600">Fecha de emisión</dt><dd>{formatDateTime(liquidacion.fechaCreacion)}</dd></div>
                    <div><dt className="text-xs font-bold text-gray-600">Cobro acordado con inquilino</dt><dd>{liquidacion.contrato?.modalidadCobroInquilino || 'Sin acordar'}{liquidacion.contrato?.cuentaCobroAcordada && ` · ${liquidacion.contrato.cuentaCobroAcordada.banco} · ${liquidacion.contrato.cuentaCobroAcordada.nombre}`}</dd></div>
                    <div><dt className="text-xs font-bold text-gray-600">Pago acordado con propietario</dt><dd>{liquidacion.contrato?.modalidadPagoPropietario || 'Sin acordar'}{liquidacion.propietarioPago?.aliasBancario && ` · ${liquidacion.propietarioPago.aliasBancario}`}</dd></div>
                    <div><dt className="text-xs font-bold text-gray-600">Honorarios y conceptos de la inmobiliaria</dt><dd>{currencySummaries.map(summary => <span key={summary.moneda} className="block">{formatCurrency(summary.netoACobrar - summary.montoPropietario, summary.moneda)}</span>)}</dd></div>
                </dl>
                {liquidacion.motivoCambioAlquiler && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950"><strong>{liquidacion.alquilerExcepcional ? 'Alquiler excepcional: ' : 'Actualización del alquiler: '}</strong>{liquidacion.motivoCambioAlquiler}</p>}
            </details>

            {liquidacion.cuotas && liquidacion.cuotas.length > 0 && <details className="rounded-2xl border border-blue-200 bg-blue-50 p-4"><summary className="min-h-[var(--ui-control-height)] cursor-pointer font-semibold text-blue-950">Cuotas incorporadas ({liquidacion.cuotas.length})</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">{liquidacion.cuotas.map(cuota => <div key={cuota.id} className="rounded-lg bg-white p-3 text-sm"><p className="font-bold">{cuota.plan.concepto} · cuota {cuota.numeroCuota}/{cuota.plan._count.cuotas}</p><p>{formatCurrencyWithCents(cuota.monto, cuota.moneda || liquidacion.moneda)} · {cuota.estado.toLowerCase()}</p><p>Saldo propio: {formatCurrencyWithCents(installmentOutstanding(cuota), cuota.moneda || liquidacion.moneda)}</p></div>)}</div></details>}

            {(liquidacion.contrato?.serviciosGastos || []).length > 0 && (
                <details className="rounded-2xl border border-sky-200 bg-sky-50 px-5 py-4">
                    <summary className="cursor-pointer list-none font-semibold text-sky-950 marker:hidden">
                        Servicios y gastos acordados <span className="ml-2 text-xs font-medium text-sky-800">Referencia del contrato</span>
                    </summary>
                    <p className="mt-2 text-sm text-sky-900">No modifica esta liquidación: cargá manualmente sólo los importes reales del período.</p>
                    <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {liquidacion.contrato?.serviciosGastos?.map(serviceExpense => (
                            <li key={serviceExpense.id ?? `${serviceExpense.concepto}-${serviceExpense.responsable}`} className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-2 text-sm">
                                <span className="font-semibold text-gray-900">{serviceExpense.concepto}</span>
                                <span className={`shrink-0 text-xs font-bold ${serviceExpense.responsable === 'INQUILINO' ? 'text-emerald-700' : 'text-violet-700'}`}>
                                    {serviceExpense.responsable === 'INQUILINO' ? 'Inquilino' : 'Propietario'}
                                </span>
                            </li>
                        ))}
                    </ul>
                </details>
            )}

            {deudaResumen && (deudaResumen.porMoneda?.some(item => item.monto > 0) ?? deudaResumen.totalDeuda > 0) && <section data-testid="historical-debt" className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><h2 className="font-semibold text-amber-950">Saldo pendiente de otros períodos: <CurrencyAmounts amounts={deudaResumen.porMoneda?.filter(item => item.monto > 0) || [{ moneda: deudaResumen.moneda, monto: deudaResumen.totalDeuda }]} /></h2><p className="mt-1 text-sm text-amber-900">Se muestra como referencia para decidir cómo cobrarlo. No se agrega dos veces a esta liquidación.</p><div className="mt-3 flex flex-wrap gap-2">{deudaResumen.detalle.map(item => <button key={`${item.id}-${item.moneda}`} type="button" onClick={() => navigate(`/liquidaciones/${item.id}`)} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-left text-xs font-bold text-amber-950">{formatMonthYear(item.periodo)} · debe {formatMoney(item.deuda, item.moneda)} →</button>)}</div></section>}

            <details className="ui-panel p-4" aria-label="Historial de este contrato"><summary className="flex min-h-[var(--ui-control-height)] cursor-pointer items-center justify-between font-semibold text-gray-950">Meses anteriores de esta propiedad <ChevronDownIcon className="h-4 w-4 text-gray-600" /></summary><div className="mt-2"><button type="button" onClick={() => navigate(`/liquidaciones/contrato/${liquidacion.contratoId}?periodo=${liquidacion.periodo.slice(0, 7)}`)} className="text-sm font-bold text-indigo-700">Ver todos los meses →</button></div><div className="mt-3 flex gap-2 overflow-x-auto">{earlierPeriods.length ? earlierPeriods.slice(0, 8).map(item => <button key={item.periodo} type="button" onClick={() => navigate(`/liquidaciones/${item.liquidacionId}`)} className="min-w-40 rounded-lg border border-gray-200 p-2 text-left text-xs hover:bg-indigo-50"><span className="block font-bold capitalize">{formatMonthYear(item.periodo)}</span><span className="block">{item.estado === 'EN_MORA' ? 'En mora' : item.estado.toLowerCase().replaceAll('_', ' ')}</span><span className="block">Saldo <CurrencyAmounts amounts={getPeriodCurrencySummaries(item, liquidacion.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.saldoInquilino }))} /></span><span className="block">{item.ajustes.length} ajuste(s) · {item.cuotas.length} cuota(s)</span></button>) : <p className="text-sm text-gray-600">No hay liquidaciones anteriores.</p>}</div></details>

            {(Boolean(liquidacion.comprobantes?.length) || location.hash === '#comprobantes') && (
                <details id="liquidation-vouchers" data-testid="liquidation-vouchers" className="ui-panel p-4" aria-labelledby="liquidation-vouchers-title">
                    <summary id="liquidation-vouchers-title" className="flex min-h-[var(--ui-control-height)] cursor-pointer items-center justify-between gap-2 font-semibold text-indigo-950">Comprobantes emitidos <span className="text-xs font-semibold">{liquidacion.comprobantes?.length || 0} versiones <ChevronDownIcon className="ml-2 inline h-4 w-4" /></span></summary>
                    <div className="mt-4 space-y-3">
                        {!liquidacion.comprobantes?.length && <p className="text-sm text-gray-600">Todavía no hay comprobantes emitidos para esta liquidación.</p>}
                        {(liquidacion.comprobantes || []).map(comprobante => {
                            const tieneAjustes = comprobante.ajustes.length > 0;
                            const voucherAmounts = comprobante.importesPorMoneda?.length ? comprobante.importesPorMoneda : [comprobante];
                            return (
                                <article key={comprobante.id} className="rounded-md border border-slate-200 bg-white p-3">
                                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                                        <div className="min-w-0">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="font-semibold text-gray-900">Versión {comprobante.version}</h3>
                                                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${tieneAjustes ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>
                                                    {comprobante.evento === 'ALQUILER_ANTICIPADO' ? 'Alquiler cubierto por anticipo' : comprobante.evento === 'ANULACION_ANTICIPO' ? 'Anticipo anulado' : comprobante.evento === 'COBRO_PROPIETARIO' ? 'Cobro al propietario' : comprobante.evento === 'ANULACION_COBRO_PROPIETARIO' ? 'Cobro al propietario anulado' : comprobante.evento === 'NOTA_LIQUIDACION' ? 'Aclaración actualizada' : comprobante.evento === 'AJUSTE' ? `Corregida · ${comprobante.ajustes.length} ajuste${comprobante.ajustes.length === 1 ? '' : 's'}` : comprobante.evento === 'COBRO_INQUILINO' ? 'Cobro registrado' : comprobante.evento === 'PAGO_PROPIETARIO' ? 'Pago al propietario' : comprobante.evento === 'ANULACION_COBRO' ? 'Cobro anulado' : comprobante.evento === 'ANULACION_PAGO_PROPIETARIO' ? 'Entrega anulada' : 'Original confirmada'}
                                                </span>
                                            </div>
                                            <p className="mt-1 text-xs text-content-muted">Emitida el {formatDateTime(comprobante.fechaEmision)} por {comprobante.creadoPor.nombreCompleto}</p>
                                        </div>
                                        <div className="grid grid-cols-2 gap-2 sm:flex">
                                            <button onClick={() => void liquidacionesService.downloadPdf(Number(id), comprobante.version).catch(error => toast.error(error instanceof Error ? error.message : 'No se pudo abrir el PDF'))} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50">Inquilino</button>
                                            <button onClick={() => void liquidacionesService.downloadPdfPropietario(Number(id), comprobante.version).catch(error => toast.error(error instanceof Error ? error.message : 'No se pudo abrir el PDF'))} className="rounded-lg border border-gray-200 px-3 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50">Propietario</button>
                                        </div>
                                    </div>
                                    {comprobante.resumenAnticipo?.length ? <div className="mt-3 space-y-2 text-sm">
                                        <p className="font-semibold text-emerald-800">Alquiler anticipado aplicado: <CurrencyAmounts amounts={comprobante.resumenAnticipo.filter(s => (s.alquilerAnticipado || 0) > 0).map(s => ({ moneda: s.moneda, monto: s.alquilerAnticipado || 0 }))} /></p>
                                        <p>Saldo del inquilino: <CurrencyAmounts amounts={comprobante.resumenAnticipo.map(s => ({ moneda: s.moneda, monto: s.saldoInquilino }))} /></p>
                                        <p>A entregar al propietario: <CurrencyAmounts amounts={comprobante.resumenAnticipo.map(s => ({ moneda: s.moneda, monto: s.saldoPropietario }))} /></p>
                                        <p>A cobrar al propietario: <CurrencyAmounts amounts={comprobante.resumenAnticipo.map(s => ({ moneda: s.moneda, monto: s.saldoACobrarPropietario || 0 }))} /></p>
                                    </div> : (
                                    <div className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                                        <p className="rounded-lg bg-gray-50 px-3 py-2 text-gray-700">Inquilino: <span className="font-bold"><CurrencyAmounts amounts={voucherAmounts.map(amount => ({ moneda: amount.moneda, monto: amount.importeOriginal }))} /></span>{tieneAjustes && <> → <span className="font-bold text-indigo-700"><CurrencyAmounts amounts={voucherAmounts.map(amount => ({ moneda: amount.moneda, monto: amount.importeCorregido }))} /></span></>}</p>
                                        <p className="rounded-lg bg-gray-50 px-3 py-2 text-gray-700">Propietario: <span className="font-bold"><CurrencyAmounts amounts={voucherAmounts.map(amount => ({ moneda: amount.moneda, monto: amount.importePropietarioOriginal }))} /></span>{tieneAjustes && <> → <span className="font-bold text-indigo-700"><CurrencyAmounts amounts={voucherAmounts.map(amount => ({ moneda: amount.moneda, monto: amount.importePropietarioCorregido }))} /></span></>}</p>
                                    </div>
                                    )}
                                    {tieneAjustes && (
                                        <ul className="mt-3 space-y-2 border-t border-gray-100 pt-3">
                                            {comprobante.ajustes.map(ajuste => (
                                                <li key={ajuste.id} className="text-sm text-gray-700">
                                                    <span className="font-bold">{ajuste.tipo === 'CREDITO' ? 'Nota de crédito' : 'Nota de débito'} #{ajuste.id}: {ajuste.concepto}.</span>{' '}
                                                    {ajuste.motivo} · Emitida por {ajuste.creadoPor.nombreCompleto}.
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                </details>
            )}

            {((liquidacion.ajustes?.length || 0) > 0 || (liquidacion.aplicacionesCredito?.length || 0) > 0) && (
                <section className="space-y-3 rounded-xl border border-indigo-100 bg-indigo-50/40 p-5 print:hidden">
                    <div>
                        <h3 className="text-lg font-semibold text-indigo-950">Ajustes y saldos a favor</h3>
                        <p className="text-sm text-indigo-800">Las correcciones conservan el importe, motivo y destino del excedente.</p>
                    </div>
                    <div className="space-y-3">
                        {liquidacion.ajustes?.map(adjustment => {
                            const credit = adjustment.creditoInquilino;
                            return (
                                <article key={adjustment.id} className="rounded-md border border-slate-200 bg-white p-3">
                                    <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                                        <div>
                                            <p className="font-semibold text-gray-950">{adjustment.tipo === 'CREDITO' ? 'Nota de crédito' : 'Nota de débito'} #{adjustment.id} · {adjustment.concepto}</p>
                                            <p className="mt-1 text-sm text-gray-700">{adjustment.motivo}</p>
                                            <p className="mt-1 text-xs font-semibold text-gray-600">{formatDate(adjustment.fechaCreacion)} · {adjustment.creadoPor.nombreCompleto}</p>
                                        </div>
                                        <div className={`text-right ${adjustment.tipo === 'CREDITO' ? 'text-status-success' : 'text-status-danger'}`}>
                                            {Number(adjustment.montoInquilino) > 0 && <p className="font-semibold">Inquilino {adjustment.tipo === 'CREDITO' ? '−' : '+'}{formatCurrency(Number(adjustment.montoInquilino))}</p>}
                                            {Number(adjustment.montoPropietario) > 0 && <p className="mt-1 font-semibold">Propietario {adjustment.tipo === 'CREDITO' ? '−' : '+'}{formatCurrency(Number(adjustment.montoPropietario))}</p>}
                                        </div>
                                    </div>
                                    {credit && (
                                        <div className="mt-3 rounded-xl bg-indigo-50 p-3 text-sm text-indigo-950">
                                            {credit.estado === 'DEVUELTO' && <p><span className="font-semibold">Devuelto:</span> {formatCurrency(Number(credit.montoOriginal))}{credit.movimientoDevolucion ? ` por ${credit.movimientoDevolucion.tarjetaDescripcion || credit.movimientoDevolucion.metodoPago}` : ''}.</p>}
                                            {canAdjustLiquidations && credit.estado === 'APLICADO' && pendingFinancialRequest(`/liquidaciones/creditos-inquilino/${credit.id}/aplicar`) && (
                                                <button type="button" className="ui-button ui-button-secondary" onClick={() => setCreditToApply({ id: credit.id, saldo: 0 })}>Revisar aplicación pendiente</button>
                                            )}
                                            {credit.estado === 'APLICADO' && <p><span className="font-semibold">Compensado totalmente:</span> {formatCurrency(Number(credit.montoOriginal))}.</p>}
                                            {credit.estado === 'DISPONIBLE' && <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center"><p><span className="font-semibold">Saldo a favor disponible:</span> {formatCurrency(Number(credit.saldoPendiente))}.</p>{canAdjustLiquidations && <button type="button" onClick={() => setCreditToApply({ id: credit.id, saldo: Number(credit.saldoPendiente) })} className="rounded-lg border border-indigo-300 bg-white px-3 py-2 text-xs font-bold text-indigo-800 hover:bg-indigo-100">Aplicar a otra liquidación</button>}</div>}
                                            {credit.aplicaciones.length > 0 && <p className="mt-2 text-xs text-indigo-800">Aplicaciones: {credit.aplicaciones.map(application => `${formatCurrency(Number(application.monto))} a ${formatPeriod(application.liquidacion.periodo)}`).join(' · ')}</p>}
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                        {liquidacion.aplicacionesCredito?.map(application => (
                            <article key={`credit-application-${application.id}`} className="rounded-md border border-slate-200 bg-white p-3">
                                <p className="font-semibold text-gray-950">Saldo a favor aplicado · Crédito #{application.creditoInquilinoId}</p>
                                <p className="mt-1 text-sm text-gray-700">Compensación proveniente de la nota de crédito #{application.creditoInquilino.ajusteLiquidacion.id}: {application.creditoInquilino.ajusteLiquidacion.concepto}.</p>
                                <p className="mt-2 font-semibold text-status-success">-{formatCurrency(Number(application.monto))}</p>
                            </article>
                        ))}
                    </div>
                </section>
            )}

            <details className="space-y-4 ui-panel p-4 print:hidden">
                <summary className="flex min-h-[var(--ui-control-height)] cursor-pointer items-center justify-between font-semibold text-gray-950">Auditoría <ChevronDownIcon className="h-4 w-4 text-gray-600" /></summary>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="border-t border-slate-100 py-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-600">Creada por</p>
                        <p className="break-words text-sm font-semibold text-gray-800 [overflow-wrap:anywhere]">{liquidacion.creadoPor?.nombreCompleto || "Sin dato"}</p>
                    </div>
                    <div className="border-t border-slate-100 py-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-600">Cierre administrativo registrado por</p>
                        <p className="break-words text-sm font-semibold text-gray-800 [overflow-wrap:anywhere]">{liquidacion.cerradoPor?.nombreCompleto || "Sin responsable de cierre registrado"}</p>
                    </div>
                    <div className="border-t border-slate-100 py-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-600">Confirmada por</p>
                        <p className="break-words text-sm font-semibold text-gray-800 [overflow-wrap:anywhere]">{liquidacion.confirmadoPor?.nombreCompleto || "Todavía no confirmada"}</p>
                        {liquidacion.fechaConfirmacion && <p className="mt-1 text-xs text-gray-600">{formatDateTime(liquidacion.fechaConfirmacion)}</p>}
                    </div>
                </div>
                <AuditTrail
                    logs={liquidacion.auditLogs}
                    meta={liquidacion.auditMeta}
                    loading={isLoadingAudit}
                    onPageChange={loadAuditPage}
                    emptyText="Esta liquidación todavía no tiene eventos de auditoría."
                />
            </details>

            {canDeleteLiquidations && liquidacion.estado === 'BORRADOR' && (
                <details className="print:hidden rounded-2xl border border-gray-200 bg-white">
                    <summary className="flex min-h-[var(--ui-control-height)] cursor-pointer items-center px-4 text-sm font-bold text-gray-700">Acciones de administración</summary>
                    <div className="border-t border-gray-200 p-4">
                        <p className="text-sm text-gray-700">Si este borrador fue creado por error, podés eliminarlo. Las cuotas vinculadas volverán a quedar disponibles.</p>
                        <button type="button" data-danger-trigger="true" onClick={() => setIsDeleteModalOpen(true)} className="mt-3 min-h-[var(--ui-control-height)] rounded-xl border border-red-300 px-4 text-sm font-bold text-red-800 hover:bg-red-50">Eliminar borrador</button>
                    </div>
                </details>
            )}

            {/* Final Summary Card for Print */}
            <div className="hidden print:block bg-gray-50 p-8 rounded-xl border-2 border-dashed border-gray-200 mt-12">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                    <div>
                        <h4 className="text-sm font-semibold text-gray-600 uppercase tracking-widest mb-1">Resumen Final</h4>
                    </div>
                    <div className="text-right flex items-center gap-8 border-t sm:border-t-0 sm:border-l border-gray-200 sm:pl-8 pt-4 sm:pt-0 w-full sm:w-auto">
                        <div>
                            <p className="text-xs font-semibold text-gray-600 uppercase tracking-widest mb-1">A cobrar al inquilino</p>
                            <p className="text-2xl font-semibold text-gray-900">{formatCurrency(Number(liquidacion.netoACobrar))}</p>
                        </div>
                        <div>
                            <p className="text-xs font-semibold text-gray-600 uppercase tracking-widest mb-1">Neto Dueño (con Hon. Inmob.)</p>
                            <p className="text-2xl font-semibold text-indigo-600">{formatCurrency(getOwnerNetAmount(liquidacion))}</p>
                        </div>
                    </div>
                </div>
            </div>

            {termsMode && esEditable && canEditLiquidations && <LiquidationTermsModal key={`${termsMode}-${liquidacion.id}`} mode={termsMode} liquidacion={liquidacion} canEditContracts={canEditContracts} onClose={() => setTermsMode(null)} onSaveRent={handleUpdateAlquiler} onSaveFees={handleUpdateHonorarios} />}
            {isNoteModalOpen && canEditNote && <LiquidationNoteModal note={liquidacion.notaLiquidacion} recipient={liquidacion.destinatarioNotaLiquidacion} confirmed={liquidacion.estado === 'CONFIRMADA'} onClose={() => setIsNoteModalOpen(false)} onSave={handleSaveNote} />}

            <MovimientoModal
                isOpen={isMovimientoModalOpen}
                onClose={() => setIsMovimientoModalOpen(false)}
                onSave={handleAddMovimiento}
                moneda={liquidacion.moneda}
            />

            <ConfirmationModal
                isOpen={movimientoAEliminar !== null}
                onClose={() => setMovimientoAEliminar(null)}
                onConfirm={() => movimientoAEliminar !== null && void handleDeleteMovimiento(movimientoAEliminar)}
                title="Eliminar movimiento"
                message="¿Confirmás la eliminación de este movimiento? Los totales de la liquidación se recalcularán."
                confirmText="Eliminar"
                type="danger"
            />
            <LiquidationContractModal contractId={showContract ? liquidacion.contratoId : null} onClose={() => setShowContract(false)} />

            <PaymentModal
                liquidacion={liquidacion}
                operationScope={String(liquidacion.id)}
                isOpen={isPaymentModalOpen}
                onClose={() => setIsPaymentModalOpen(false)}
	                onSave={handleSavePayment}
	                suggestedAmount={getTenantRemainingBalance(liquidacion)}
	                moneda={liquidacion.moneda}
	                targetLabel={`la liquidación de ${formatPeriod(liquidacion.periodo)}`}
                otherDebtAmount={deudaResumen?.totalDeuda || 0}
                otherDebtAmounts={deudaResumen?.porMoneda}
                agreedMethod={liquidacion.contrato?.modalidadCobroInquilino || null}
                installments={liquidacion.cuotas?.map(cuota => ({ id: cuota.id, numeroCuota: cuota.numeroCuota, concepto: cuota.plan.concepto, total: Number(cuota.monto), saldo: installmentOutstanding(cuota) })) || []}
                currencyBalances={currencySummaries.map(summary => ({ moneda: summary.moneda, saldo: summary.saldoInquilino }))}
                rentBalance={cuentaAlquiler?.periodos.find(p => p.id === liquidacion.id)?.saldo ?? undefined}
	            />

            <OwnerPaymentModal
                liquidacion={liquidacion}
                operationEndpoint={`/liquidaciones/${liquidacion.id}/pagar-propietario`}
                isOpen={isOwnerPaymentModalOpen}
                onClose={() => setIsOwnerPaymentModalOpen(false)}
	                onSave={handleSaveOwnerPayment}
                suggestedAmount={ownerRemaining}
	                moneda={liquidacion.moneda}
	                owner={liquidacion.propietarioPago || liquidacion.contrato?.propietarios.find(owner => owner.esPrincipal)?.persona || null}
	                disponibleCobrado={Math.max(0, Number(liquidacion.resumenOperativo?.cobradoInquilino || 0) - ownerPaid)}
	                capitalPropioExpuesto={Number(liquidacion.resumenOperativo?.capitalPropioExpuesto || 0)}
	                puedeAdelantar={canAdvanceOwnerFunds}
	                agreedMethod={liquidacion.contrato?.modalidadPagoPropietario || null}
	                currencyBalances={currencySummaries.map(summary => ({ moneda: summary.moneda, saldo: summary.saldoPropietario, cobrado: summary.cobradoInquilino - summary.pagadoPropietario, capitalPropioExpuesto: summary.capitalPropioExpuesto }))}
	            />
            <ReversalModal
                isOpen={ownerPaymentToReverse !== null}
                title="Anular pago al propietario"
                description="Se registrará un ingreso de reversión y la liquidación volverá a quedar pendiente de pago al propietario. La operación original seguirá visible en auditoría."
                onClose={() => setOwnerPaymentToReverse(null)}
                onConfirm={handleReverseOwnerPayment}
            />
            {isAdjustmentModalOpen && <LiquidationAdjustmentModal
                isOpen
                liquidacionId={liquidacion.id}
                version={liquidacion.version}
                onClose={() => setIsAdjustmentModalOpen(false)}
                onSave={handleCreateAdjustment}
                summary={contractCurrencySummary}
                debtTargets={creditTargets}
            />}
            {creditToApply && <TenantCreditApplicationModal
                isOpen
                onClose={() => setCreditToApply(null)}
                onApply={handleApplyTenantCredit}
                creditId={creditToApply.id}
                saldo={creditToApply.saldo}
                moneda={liquidacion.moneda}
                debtTargets={creditTargets}
            />}
            <ReversalModal
                isOpen={tenantPaymentToReverse !== null}
                title="Anular cobro del inquilino"
                description="Se creará un asiento inverso en la misma cuenta y la deuda de esta liquidación se recalculará. El cobro original seguirá visible en auditoría."
                onClose={() => setTenantPaymentToReverse(null)}
                onConfirm={handleReverseTenantPayment}
            />
            <ConfirmationModal
                isOpen={isDeleteModalOpen}
                onClose={() => setIsDeleteModalOpen(false)}
                onConfirm={handleDelete}
                title="Eliminar borrador"
                message="Esta acción elimina el borrador y libera las cuotas asociadas. Las liquidaciones confirmadas nunca pueden eliminarse."
                confirmText="Eliminar borrador"
                type="danger"
            />
        </div>
    );
}
