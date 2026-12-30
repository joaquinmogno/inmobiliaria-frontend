import CashClosingDialog from '../components/CashClosingDialog';
import { emptyMovement, emptyTransfer, useCashSubmission } from '../hooks/useCashSubmission';
import { useCashSummary } from '../hooks/useCashSummary';
import CreditCardSelector from '../components/CreditCardSelector';
import CashPersonalCopy from '../components/CashPersonalCopy';
import CreditCardsModal from '../components/CreditCardsModal';
import { useCreditCards } from '../hooks/useCreditCards';
import { cardLabel, OUTGOING_PAYMENT_METHOD_OPTIONS } from '../services/credit-cards.service';
import ContextHelp from '../components/ContextHelp';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import EmptyState from '../components/EmptyState';
import LoadingState from '../components/LoadingState';
import MovementReceiptModal from '../components/MovementReceiptModal';
import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { cajachicaService, type MovimientoCaja, type CierreCaja, type CuentaCaja, type PersonalMovementCopy } from "../services/cajachica.service";
import NumericInput from "../components/NumericInput";
import { useAuth } from "../context/AuthContext";
import { hasPermission } from "../utils/permissions";
import {
    PlusIcon,
    CurrencyDollarIcon,
    BuildingLibraryIcon,
    HomeIcon,
    UserGroupIcon,
    ChartBarIcon,
    ReceiptPercentIcon,
    NoSymbolIcon,
    ArrowsRightLeftIcon,
    DocumentTextIcon,
    DocumentArrowDownIcon,
    PrinterIcon,
    PaperClipIcon,
    XMarkIcon
} from "@heroicons/react/24/outline";
import { formatCurrency, formatSignedCurrency, type Moneda } from "../utils/currency";
import FilterBar, { persistFilter, readPersistedFilter } from "../components/FilterBar";
import FormError, { useFormError } from "../components/FormError";
import AppSelect from "../components/AppSelect";
import ReversalModal from "../components/ReversalModal";
import ConfirmationModal from "../components/ConfirmationModal";
import { toast } from "react-hot-toast";
import { currentMonthInput, formatDate, formatDateTime, formatMonthYear, todayDateInput } from "../utils/date";
import ActiveFilterChips from "../components/ActiveFilterChips";
import { cuentasBancariasService, type CuentaBancaria } from "../services/cuentas-bancarias.service";
import LocalizedFilePicker from "../components/LocalizedFilePicker";
import { ATTACHMENT_ACCEPT, ATTACHMENT_FORMATS_LABEL, getDocumentActionLabel, isWordDocument, validateAttachmentFile } from "../utils/documentFiles";
import { openAuthenticatedFile } from "../services/api";

// Cheque se conserva para poder consultar registros históricos y otros flujos,
// pero no es una opción de carga manual en caja.
const MANUAL_CASH_PAYMENT_METHOD_OPTIONS = OUTGOING_PAYMENT_METHOD_OPTIONS.filter(method => method.value !== 'CHEQUE');

const parsePeriod = (value: string | null) => {
    const match = value?.match(/^(\d{4})-(0[1-9]|1[0-2])$/);
    return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
};

const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const parseDay = (value: string | null, year: number, month: number) =>
    value && /^([1-9]|[12]\d|3[01])$/.test(value) && Number(value) <= daysInMonth(year, month) ? value : '';

type CashClosingTarget = { cuenta: CuentaCaja; moneda: Moneda; label: string; cuentaBancariaId?: number };

const CASH_CLOSING_TARGETS: CashClosingTarget[] = [
    { cuenta: 'CAJA', moneda: 'ARS', label: 'Caja ARS' },
    { cuenta: 'CAJA', moneda: 'USD', label: 'Caja USD' }
];

export default function CajaChica() {
    const { error: formError, setError: setFormError, reportError, formRef } = useFormError();
    const { user } = useAuth();
    const { cards, refresh: refreshCards, error: cardsError } = useCreditCards('CAJA');
    const [cardsOpen, setCardsOpen] = useState(false);
    const [cardTotals, setCardTotals] = useState<{ month?: number; year?: number; totals: Record<Moneda, number> }>();
    const canCreate = hasPermission(user, "caja_chica.crear");
    const canReport = hasPermission(user, "caja_chica.ver");
    const canVoid = hasPermission(user, "caja_chica.eliminar");
    const canCloseCash = hasPermission(user, "caja_chica.cerrar");
    const canReopenCash = hasPermission(user, "caja_chica.reabrir");
    const [searchParams, setSearchParams] = useSearchParams();
    const urlPeriod = parsePeriod(searchParams.get('periodo'));
    const [movimientos, setMovimientos] = useState<MovimientoCaja[]>([]);
    const copiedMovement = (movementId: number, copy: PersonalMovementCopy) => setMovimientos(current => current.map(movement =>
        movement.id === movementId ? { ...movement, copiasPersonales: [...(movement.copiasPersonales || []).filter(item => item.ambito !== copy.ambito), copy] } : movement
    ));
    const { pending, submit, busy, verify } = useCashSubmission(user?.id);
    const [closingTarget, setClosingTarget] = useState<{ target: CashClosingTarget; period: string; balance: number }>();
    const [total, setTotal] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [searchTerm, setSearchTerm] = useState(() => searchParams.get('q') ?? readPersistedFilter("caja-chica"));
    const [debouncedSearch, setDebouncedSearch] = useState(() => searchParams.get('q') ?? readPersistedFilter("caja-chica"));
    const [currentPage, setCurrentPage] = useState(1);
    const [tipoFilter, setTipoFilter] = useState(() => searchParams.get('tipo') === 'INGRESO' || searchParams.get('tipo') === 'EGRESO' ? searchParams.get('tipo')! : "");
    const [estadoFilter, setEstadoFilter] = useState<'REVERSIONES' | ''>(() => searchParams.get('estado') === 'REVERSIONES' ? 'REVERSIONES' : '');
    const [cuentaFilter, setCuentaFilter] = useState(() => {
        const value = searchParams.get('cuenta') || '';
        return value === 'CAJA' || value === 'BANCO' || value === 'TARJETA' || /^(BANCO|TARJETA):\d+$/.test(value) ? value : '';
    });
    // Default a mes actual
    const [initialYear, initialMonth] = currentMonthInput().split("-").map(Number);
    const [selectedMonth, setSelectedMonth] = useState<number>(urlPeriod?.month ?? initialMonth);
    const [selectedYear, setSelectedYear] = useState<number>(urlPeriod?.year ?? initialYear);
    const [selectedDay, setSelectedDay] = useState(() => parseDay(searchParams.get('dia'), urlPeriod?.year ?? initialYear, urlPeriod?.month ?? initialMonth));
    const listRequest = useRef(0);
    const [loadError, setLoadError] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    const [showReports, setShowReports] = useState(false);
    const [showBalances, setShowBalances] = useState(false);
    const [reportBusy, setReportBusy] = useState('');
    const [selectedMovement, setSelectedMovement] = useState<MovimientoCaja | null>(null);
    const [movementForAttachments, setMovementForAttachments] = useState<MovimientoCaja | null>(null);
    const [receiptMovement, setReceiptMovement] = useState<number | null>(null);
    const [pendingAttachments, setPendingAttachments] = useState<File[]>([]);
    const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);
    const [cierres, setCierres] = useState<CierreCaja[]>([]);

    const [isModalOpen, setIsModalOpen] = useState(false);
    const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
    const [isCreateConfirmationOpen, setIsCreateConfirmationOpen] = useState(false);
    const [cuentasBancarias, setCuentasBancarias] = useState<CuentaBancaria[]>([]);
    const [formData, setFormData] = useState(emptyMovement);
    const [transferData, setTransferData] = useState(emptyTransfer);
    const { meta, summaryFailed, refreshSummary } = useCashSummary(selectedMonth, selectedYear);

    const itemsPerPage = 20;

    useEffect(() => {
        persistFilter("caja-chica", searchTerm);
        const timer = setTimeout(() => { setDebouncedSearch(searchTerm); }, 300);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    useEffect(() => {
        const nextSearch = searchParams.get('q');
        const nextTipo = searchParams.get('tipo');
        const nextEstado = searchParams.get('estado');
        const nextCuenta = searchParams.get('cuenta');
        const nextPeriod = parsePeriod(searchParams.get('periodo'));
        if (nextSearch !== null && nextSearch !== searchTerm) {
            setSearchTerm(nextSearch);
            setDebouncedSearch(nextSearch);
        }
        setTipoFilter(nextTipo === 'INGRESO' || nextTipo === 'EGRESO' ? nextTipo : '');
        setEstadoFilter(nextEstado === 'REVERSIONES' ? 'REVERSIONES' : '');
        setCuentaFilter(nextCuenta === 'CAJA' || nextCuenta === 'BANCO' || nextCuenta === 'TARJETA' || /^(BANCO|TARJETA):\d+$/.test(nextCuenta || '') ? nextCuenta! : '');
        if (nextPeriod) {
            setSelectedMonth(nextPeriod.month);
            setSelectedYear(nextPeriod.year);
        }
        setSelectedDay(parseDay(searchParams.get('dia'), nextPeriod?.year ?? selectedYear, nextPeriod?.month ?? selectedMonth));
    }, [searchParams]);

    useEffect(() => {
        const period = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;
        setSearchParams(current => {
            const next = new URLSearchParams(current);
            const values = { q: searchTerm.trim(), tipo: tipoFilter, estado: estadoFilter, cuenta: cuentaFilter, periodo: period, dia: selectedDay };
            Object.entries(values).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
            return next;
        }, { replace: true });
    }, [searchTerm, tipoFilter, estadoFilter, cuentaFilter, selectedMonth, selectedYear, selectedDay, setSearchParams]);

    useEffect(() => {
        setCurrentPage(1);
    }, [debouncedSearch, tipoFilter, estadoFilter, cuentaFilter, selectedMonth, selectedYear, selectedDay]);

    useEffect(() => {
        refreshData(currentPage, debouncedSearch, tipoFilter, estadoFilter, cuentaFilter, selectedMonth, selectedYear, selectedDay);
    }, [currentPage, debouncedSearch, tipoFilter, estadoFilter, cuentaFilter, selectedMonth, selectedYear, selectedDay]);

    const refreshClosures = async () => {
        try {
            setCierres(await cajachicaService.getCierres());
        } catch (error) {
            console.error("Error loading cash closings:", error);
        }
    };

    useEffect(() => { void refreshClosures(); }, []);

    useEffect(() => {
        cuentasBancariasService.getAll(true).then(setCuentasBancarias).catch(error => {
            console.error('Error loading bank accounts:', error);
        });
    }, []);

    const refreshData = async (page: number, search: string, tipo: string, estado: 'REVERSIONES' | '', cuenta: string, mes?: number, anio?: number, dia?: string) => {
        const request = ++listRequest.current;
        setIsLoading(true); setLoadError('');
        try {
            const response = await cajachicaService.getAll(
                page, 
                itemsPerPage, 
                tipo || undefined, 
                cuenta || undefined, 
                search || undefined,
                mes,
                anio,
                estado || undefined,
                dia ? Number(dia) : undefined
            );
            if (request !== listRequest.current) return;
            setMovimientos(response.data);
            setCardTotals({ month: mes, year: anio, totals: response.gastosTarjetaFiltrados || { ARS: 0, USD: 0 } });
            setTotal(response.meta.total);
            setTotalPages(response.meta.totalPages);
        } catch (error) {
            if (request !== listRequest.current) return;
            setLoadError("No se pudieron cargar los movimientos. Intentá nuevamente.");
        } finally {
            if (request === listRequest.current) setIsLoading(false);
        }
    };

    const formatMovementDate = (dateStr?: string | null) => {
        return formatDate(dateStr);
    };

    const report = async (format: 'excel' | 'pdf' | 'print') => {
        if (reportBusy || isLoading || loadError || searchTerm !== debouncedSearch) return;
        setReportBusy(format);
        const filters = {
            mes: selectedMonth, anio: selectedYear, dia: selectedDay ? Number(selectedDay) : undefined,
            tipo: tipoFilter || undefined, estado: estadoFilter || undefined,
            cuenta: cuentaFilter || undefined, search: searchTerm.trim() || undefined
        };
        try {
            if (format === 'print') await cajachicaService.printPdf(filters);
            else await cajachicaService.export(format, filters);
        } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo generar el reporte'); }
        finally { setReportBusy(''); }
    };
    const reportDisabled = isLoading || !!loadError || !!reportBusy || searchTerm !== debouncedSearch;

    const handleCreate = (e: React.FormEvent) => {
        e.preventDefault();
        setFormError("");
        if (pending?.type === 'movimiento' && pending.files.some((name, index) => formData.comprobantes[index]?.name !== name)) {
            setFormError('Seleccioná los comprobantes del envío pendiente en el orden original. ' + pending.files.join(', '));
            return;
        }
        if (formData.metodoPago === 'TARJETA_CREDITO' && !formData.tarjetaId) { setFormError('Seleccioná la tarjeta de crédito utilizada.'); return; }
        setIsCreateConfirmationOpen(true);
    };

    const afterSave = () => {
        setFormData(emptyMovement());
        setTransferData(emptyTransfer());
        setCurrentPage(1);
        refreshCards();
        refreshSummary();
        if (currentPage === 1) void refreshData(1, debouncedSearch, tipoFilter, estadoFilter, cuentaFilter, selectedMonth, selectedYear, selectedDay);
    };

    const verifyPending = async () => {
        if (!pending) return;
        try {
            const saved = await verify();
            if (saved) {
                afterSave();
                toast.success('La operación ya estaba registrada.');
            } else if (saved === false) {
                const missing = pending.type === 'movimiento' && !pending.data.comprobantes.length && pending.files.length;
                setFormError(missing ? 'Volvé a seleccionar los comprobantes para reintentar con el mismo identificador. ' + pending.files.join(', ')
                    : 'Todavía no se confirmó el envío. Podés reintentar con el mismo identificador.');
                if (pending.type === 'movimiento') {
                    setFormData(pending.data);
                    setIsModalOpen(true);
                } else {
                    setTransferData(pending.data);
                    setIsTransferModalOpen(true);
                }
            }
        } catch {
            toast.error('No se pudo verificar el envío. Volvé a intentarlo cuando tengas conexión.');
        }
    };

    const confirmCreate = async () => {
        try {
            const result = await submit({ type: 'movimiento', data: formData });
            if (!result) return;
            setIsModalOpen(false);
            if (result === 'saved') afterSave();
        } catch (error) {
            reportError(error, 'No se pudo guardar el movimiento');
        }
    };

    const handleTransfer = async (event: React.FormEvent) => {
        event.preventDefault();
        setFormError('');
        if (!transferData.cuentaOrigenId || !transferData.cuentaDestinoId) {
            setFormError('Seleccioná la cuenta de origen y la de destino.');
            return;
        }
        if (transferData.cuentaOrigenId === transferData.cuentaDestinoId) {
            setFormError('La cuenta de destino debe ser distinta de la cuenta de origen.');
            return;
        }
        try {
            const result = await submit({ type: 'transferencia', data: transferData });
            if (!result) return;
            setIsTransferModalOpen(false);
            if (result === 'saved') {
                toast.success('Transferencia interna registrada en ambas cuentas.');
                afterSave();
            }
        } catch (error) {
            reportError(error, 'No se pudo registrar la transferencia interna');
        }
    };

    const paymentMethodLabel = MANUAL_CASH_PAYMENT_METHOD_OPTIONS.find(option => option.value === formData.metodoPago)?.label ?? formData.metodoPago;
    const movementTypeLabel = formData.tipo === 'EGRESO' ? 'un egreso' : 'un ingreso';
    const clearListFilters = () => { setSearchTerm(''); setTipoFilter(''); setEstadoFilter(''); setCuentaFilter(''); setSelectedDay(''); setCurrentPage(1); };
    const clearAllFilters = () => { const [year, month] = currentMonthInput().split('-').map(Number); clearListFilters(); setSelectedYear(year); setSelectedMonth(month); };
    const selectedDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${selectedDay.padStart(2, '0')}`;
    const emptyState = loadError ? <p role="alert" className="p-6 text-sm text-red-800">{loadError}</p> : <EmptyState filtered={Boolean(searchTerm.trim() || tipoFilter || estadoFilter || cuentaFilter || selectedDay)} title={selectedDay ? 'Sin movimientos este día' : 'Sin movimientos este mes'} onClear={clearListFilters} action={canCreate && !pending && !busy ? { label: 'Agregar movimiento', onClick: () => setIsModalOpen(true) } : undefined} />;

    const createConfirmationMessage = `¿Querés registrar ${movementTypeLabel} por ${paymentMethodLabel.toLowerCase()} de ${formatCurrency(Number(formData.monto), formData.moneda)} el día ${formatDate(formData.fecha)}?${formData.comprobantes.length ? ` Se adjuntarán ${formData.comprobantes.length} comprobante(s).` : ''}`;

    const openAttachment = async (path: string) => {
        try {
            const action = await openAuthenticatedFile(path);
            if (action === 'downloaded' && isWordDocument(path)) toast.success('El documento Word se descargó correctamente');
        } catch {
            toast.error('No se pudo abrir el comprobante');
        }
    };

    const removePendingAttachment = (index: number, field: 'new' | 'existing') => {
        if (field === 'new') {
            setFormData(current => ({ ...current, comprobantes: current.comprobantes.filter((_, currentIndex) => currentIndex !== index) }));
            return;
        }
        setPendingAttachments(current => current.filter((_, currentIndex) => currentIndex !== index));
    };

    const uploadPendingAttachments = async () => {
        if (!movementForAttachments || pendingAttachments.length === 0) return;
        setIsUploadingAttachments(true);
        try {
            const response = await cajachicaService.adjuntarComprobantes(movementForAttachments.id, pendingAttachments);
            const updatedMovement = {
                ...movementForAttachments,
                adjuntos: [...(movementForAttachments.adjuntos || []), ...response.data]
            };
            setMovementForAttachments(updatedMovement);
            setMovimientos(current => current.map(movement => movement.id === updatedMovement.id ? {
                ...movement,
                adjuntos: updatedMovement.adjuntos
            } : movement));
            setPendingAttachments([]);
            toast.success(`${response.data.length} comprobante(s) adjuntado(s)`);
        } catch (error) {
            reportError(error, 'No se pudieron adjuntar los comprobantes');
        } finally {
            setIsUploadingAttachments(false);
        }
    };

    const isManualReversible = (movement: MovimientoCaja) => (
        !movement.anuladoEn &&
        !movement.reversionDeId &&
        !movement.pagoId &&
        !movement.liquidacionId &&
        !movement.contratoId &&
        !movement.transferenciaInternaId
    );

    const handleVoid = async (motivo: string) => {
        if (!selectedMovement) return;
        await cajachicaService.anular(selectedMovement.id, motivo);
        toast.success("Movimiento anulado y contrapartida registrada");
        refreshSummary();
        await refreshData(currentPage, debouncedSearch, tipoFilter, estadoFilter, cuentaFilter, selectedMonth, selectedYear, selectedDay);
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
            return Number(ledger.cuentasBancarias[String(target.cuentaBancariaId)]?.saldo ?? 0);
        }
        const amount = ledger.cuentas?.[target.cuenta]?.saldo;
        return amount == null ? undefined : Number(amount);
    };

    const handleReopenPeriod = async (target: CashClosingTarget, closing: CierreCaja) => {
        if (closing.estado !== 'CERRADO') return;
        const motivo = window.prompt(`Motivo para reabrir ${target.label} de ${formatMonthYear(selectedPeriod)}. Esta acción quedará auditada:`);
        if (motivo === null) return;
        if (motivo.trim().length < 5) {
            toast.error('Indicá un motivo de al menos 5 caracteres para reabrir el período.');
            return;
        }
        try {
            await cajachicaService.reabrirPeriodo(closing.id, motivo.trim());
            await refreshClosures();
            toast.success(`${target.label} reabierto. Podés registrar la corrección y cerrarlo nuevamente.`);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo reabrir la caja');
        }
    };

    const selectedPeriod = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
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
    const activeAccountsFor = (moneda: Moneda) => cuentasBancarias.filter(cuenta => cuenta.activa && cuenta.moneda === moneda);
    const accountLabel = (movimiento: MovimientoCaja) => movimiento.tarjetaDescripcion ? movimiento.tarjetaDescripcion : movimiento.cuenta === 'CAJA'
        ? 'Caja'
        : movimiento.cuentaBancaria ? `${movimiento.cuentaBancaria.banco} — ${movimiento.cuentaBancaria.nombre}` : 'Banco histórico';

    return (
        <div className="ui-page pb-4">
            {cardsOpen && <CreditCardsModal scope="CAJA" close={() => setCardsOpen(false)} changed={refreshCards} />}
            <header data-testid="cash-header" className="space-y-3">
            <div className="flex flex-col items-stretch justify-between gap-4 xl:flex-row xl:items-center">
                <div className="flex shrink-0 items-center gap-2">
                    <h1 className="ui-title">Gestión Financiera</h1>
                    <ContextHelp label="Ayuda de gestión financiera"><p>Caja por fecha real de movimiento. Los saldos se muestran al cierre del período elegido.</p><p>Excel, PDF e impresión incluyen todos los movimientos que coinciden con los filtros, aunque el listado tenga varias páginas. Los totales del reporte corresponden a esa selección, separados por moneda.</p></ContextHelp>
                </div>
                <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                    {canCreate && <button type="button" onClick={() => setCardsOpen(true)} className="ui-button ui-button-secondary max-sm:px-1">Tarjetas</button>}
                    {canCreate && <button
                        disabled={busy || !!pending} onClick={() => { setFormError(''); setIsModalOpen(true); }}
                        className="ui-button ui-button-primary col-span-3 max-sm:order-first"
                    >
                        <PlusIcon className="w-5 h-5" />
                        Nuevo Movimiento
                    </button>}
                    {canCreate && <button
                        disabled={busy || !!pending} onClick={() => { setFormError(''); setIsTransferModalOpen(true); }}
                        aria-label="Transferir entre cuentas" className="ui-button ui-button-secondary max-sm:px-1"
                    >
                        <ArrowsRightLeftIcon className="hidden h-5 w-5 sm:block" /> Transferir<span className="hidden sm:inline">entre cuentas</span>
                    </button>}
                    {canReport && <button type="button" aria-expanded={showReports} aria-controls="cash-reports" onClick={() => setShowReports(open => !open)} className="ui-button ui-button-secondary px-1 sm:hidden">Exportar</button>}
                    {canReport && <div id="cash-reports" className={(showReports ? 'grid' : 'hidden') + ' col-span-3 grid-cols-2 gap-2 sm:flex'}>
                        <button type="button" disabled={reportDisabled} onClick={() => void report('excel')} className="ui-button ui-button-secondary"><DocumentArrowDownIcon className="h-5 w-5" aria-hidden="true" />{reportBusy === 'excel' ? 'Generando…' : 'Excel'}</button>
                        <button type="button" disabled={reportDisabled} onClick={() => void report('pdf')} className="ui-button ui-button-secondary"><DocumentArrowDownIcon className="h-5 w-5" aria-hidden="true" />{reportBusy === 'pdf' ? 'Generando…' : 'PDF'}</button>
                        <button type="button" disabled={reportDisabled} onClick={() => void report('print')} className="ui-button ui-button-secondary col-span-2"><PrinterIcon className="h-5 w-5" aria-hidden="true" />Imprimir PDF</button>
                    </div>}
                </div>
            </div>

            {canCreate && pending && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                <p className="min-w-0 break-words">Envío sin confirmar · {pending.type} · {pending.data.concepto} · {formatCurrency(pending.data.monto, pending.data.moneda)}. Verificá el resultado antes de volver a registrar.</p>
                <button type="button" className="ui-button ui-button-secondary" disabled={busy} onClick={verifyPending}>Verificar envío pendiente</button>
            </div>}
            <FilterBar collapsibleOnDesktop toolbar={
                <div className="grid grid-cols-2 gap-2 sm:flex">
                    <AppSelect
                        ariaLabel="Mes"
                        value={String(selectedMonth)}
                        onChange={(value) => { setSelectedMonth(Number(value)); setSelectedDay(''); }}
                        options={["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"].map((label, index) => ({ value: String(index + 1), label }))}
                        className="w-full sm:w-24"
                    />
                    <AppSelect
                        ariaLabel="Año"
                        value={String(selectedYear)}
                        onChange={(value) => { setSelectedYear(Number(value)); setSelectedDay(''); }}
                        options={Array.from(new Set([2024, 2025, 2026, 2027, initialYear - 1, initialYear, initialYear + 1, selectedYear])).sort((a, b) => a - b).map(year => ({ value: String(year), label: String(year) }))}
                        className="w-full sm:w-28"
                    />
                </div>
            } activeFilterCount={[searchTerm, tipoFilter, estadoFilter, cuentaFilter, selectedDay].filter(Boolean).length} context={`${selectedDay ? `Día: ${formatDate(selectedDate)}` : `Período: ${String(selectedMonth).padStart(2, '0')}/${selectedYear}`} · ${estadoFilter ? 'Reversiones y anulados' : 'Todos los estados'}`} query={searchTerm} onQueryChange={setSearchTerm} resultCount={total} resultCountLabel={estadoFilter ? { singular: 'corrección', plural: 'correcciones' } : undefined} placeholder="Buscar concepto..." onClear={clearAllFilters}>
                <div className="flex flex-wrap items-center gap-3">
                    <AppSelect
                        ariaLabel="Día"
                        value={selectedDay}
                        onChange={setSelectedDay}
                        options={[
                            { value: '', label: 'Todos los días' },
                            ...Array.from({ length: daysInMonth(selectedYear, selectedMonth) }, (_, index) => ({ value: String(index + 1), label: `Día ${index + 1}` }))
                        ]}
                        className="w-44"
                    />

                <AppSelect
                    ariaLabel="Tipo de movimiento"
                    value={tipoFilter}
                    onChange={setTipoFilter}
                    options={[
                        { value: "", label: "Todos los tipos" },
                        { value: "INGRESO", label: "Entradas" },
                        { value: "EGRESO", label: "Egresos" }
                    ]}
                    className="w-full sm:w-44"
                />
                <AppSelect
                    ariaLabel="Estado del movimiento"
                    value={estadoFilter}
                    onChange={(value) => setEstadoFilter(value === 'REVERSIONES' ? 'REVERSIONES' : '')}
                    options={[
                        { value: '', label: 'Todos los estados' },
                        { value: 'REVERSIONES', label: 'Reversiones y anulados' }
                    ]}
                    className="w-full sm:w-52"
                />
                <AppSelect
                    ariaLabel="Cuenta o tarjeta"
                    value={cuentaFilter}
                    onChange={setCuentaFilter}
                    options={[
                        { value: "", label: "Todas las cuentas" },
                        { value: "CAJA", label: "Caja" },
                        { value: "BANCO", label: "Todos los bancos" },
                        { value: "TARJETA", label: "Todas las tarjetas" },
                        ...cards.map(card => ({ value: `TARJETA:${card.id}`, label: `${cardLabel(card)}${card.activa ? '' : ' (inactiva)'}` })),
                        ...cuentasBancarias.map(cuenta => ({ value: `BANCO:${cuenta.id}`, label: `${cuenta.banco} — ${cuenta.nombre}${cuenta.activa ? '' : ' (inactiva)'}` }))
                    ]}
                    className="w-full sm:w-44"
                />
                </div>
            </FilterBar>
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
            </header>

            <details aria-labelledby="cash-closing-title" className="ui-panel group p-3">
                <summary className="cursor-pointer text-sm font-semibold text-gray-900">
                    <span id="cash-closing-title">Cierres por cuenta y moneda</span><span className="hidden group-open:inline sm:inline"> · Período {formatMonthYear(selectedPeriod)}</span>
                    <span className="ml-2 hidden flex-wrap gap-2 font-normal group-open:inline-flex sm:inline-flex text-slate-600">{closingTargets.length} cuentas / monedas · {closingTargets.filter(target => getCashClosing(target)?.estado === 'CERRADO').length} cerradas · {closingTargets.filter(target => getCashClosing(target)?.estado === 'REABIERTO').length} reabiertas · {closingTargets.filter(target => !getCashClosing(target)).length} abiertas</span>
                </summary>
                <p className="mt-3 text-sm text-gray-600">Cada conciliación bloquea únicamente los movimientos de esa cuenta, moneda y período.</p>
                <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
                    {closingTargets.map(target => {
                        const closing = getCashClosing(target);
                        const isClosed = closing?.estado === 'CERRADO';
                        const stateLabel = isClosed ? 'Cerrado' : closing?.estado === 'REABIERTO' ? 'Reabierto' : 'Abierto';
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
                                {isClosed ? <span className="rounded-full bg-white/70 px-2 py-1 text-[10px] font-semibold uppercase">Bloqueado</span> : <span className="rounded-full bg-white/70 px-2 py-1 text-[10px] font-semibold uppercase">Operable</span>}
                            </div>
                            <p className="mt-4 text-xs font-bold uppercase tracking-wide">Saldo de sistema</p>
                            <p className="mt-1 text-lg font-semibold">{saldoSistema === undefined ? '—' : formatCurrency(saldoSistema, target.moneda)}</p>
                            {closing && <>
                                <p className="mt-3 text-xs">Declarado {formatCurrency(Number(closing.saldoDeclarado), target.moneda)} · diferencia {formatCurrency(Number(closing.diferencia), target.moneda)}</p>
                                <p className="mt-1 text-xs">V{closing.version} · {formatDateTime(closing.cerradoEn)} · {closing.cerradoPor.nombreCompleto}</p>
                                {closing.estado === 'REABIERTO' && <p className="mt-1 text-xs font-semibold">Reabierto: {closing.motivoReapertura || 'sin motivo informado'}</p>}
                            </>}
                            <div className="mt-4 flex flex-wrap gap-2">
                                {canCloseCash && !isClosed && (target.cuenta === 'CAJA' || target.cuentaBancariaId) && <button type="button" disabled={saldoSistema === undefined || !!pending || busy}
                                    onClick={() => saldoSistema !== undefined && setClosingTarget({ target, period: selectedPeriod, balance: saldoSistema })}
                                    className="disabled:opacity-50 min-h-11 rounded-lg border border-indigo-300 bg-white px-3 text-xs font-semibold text-indigo-800 hover:bg-indigo-50">Cerrar</button>}
                                {canReopenCash && isClosed && closing && <button type="button" onClick={() => void handleReopenPeriod(target, closing)} className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100">Reabrir</button>}
                                {closing && <details className="relative text-xs text-gray-800"><summary className="flex min-h-10 cursor-pointer items-center rounded-lg border border-gray-300 bg-white px-3 font-bold hover:bg-gray-50">Historial ({closing.eventos.length})</summary><ol className="absolute right-0 z-20 mt-1 w-72 space-y-1 rounded-lg border border-gray-200 bg-white p-3 shadow-lg">{closing.eventos.map(evento => <li key={evento.id}><span className="font-bold">V{evento.version} · {evento.tipo === 'CIERRE' ? 'Cierre' : 'Reapertura'}</span> · {formatDateTime(evento.fechaCreacion)} · {evento.usuario.nombreCompleto}{evento.motivo ? ` · ${evento.motivo}` : ''}</li>)}</ol></details>}
                            </div>
                        </article>;
                    })}
                </div>
            </details>



            {estadoFilter && <p className="text-sm text-gray-600">Las correcciones incluyen el movimiento original y su reversión, aunque tengan fechas distintas.</p>}
            {cardsError && <p role="alert" className="text-sm text-red-700">{cardsError}</p>}
            {cuentaFilter.startsWith('TARJETA') && !isLoading && !loadError
                && cardTotals?.month === selectedMonth && cardTotals.year === selectedYear && <p className="ui-panel p-3 text-sm font-semibold" aria-label="Gastos de las tarjetas filtradas">Gastos vigentes de la selección: {formatCurrency(cardTotals.totals.ARS, 'ARS')} · {formatCurrency(cardTotals.totals.USD, 'USD')}</p>}
            <ActiveFilterChips filters={[
                ...(searchTerm ? [{ key: 'q', label: `Búsqueda: ${searchTerm}`, onRemove: () => setSearchTerm('') }] : []),
                ...(tipoFilter ? [{ key: 'tipo', label: `Tipo: ${tipoFilter === 'INGRESO' ? 'Ingresos' : 'Egresos'}`, onRemove: () => setTipoFilter('') }] : []),
                ...(estadoFilter ? [{ key: 'estado', label: 'Reversiones y anulados', onRemove: () => setEstadoFilter('') }] : []),
                ...(selectedDay ? [{ key: 'dia', label: `Día: ${formatDate(selectedDate)}`, onRemove: () => setSelectedDay('') }] : []),
                ...(cuentaFilter ? [{ key: 'cuenta', label: `Cuenta: ${cuentaFilter === 'CAJA' ? 'Caja' : cuentaFilter === 'BANCO' ? 'Todos los bancos' : cuentaFilter.startsWith('TARJETA') ? cards.find(card => `TARJETA:${card.id}` === cuentaFilter) ? cardLabel(cards.find(card => `TARJETA:${card.id}` === cuentaFilter)!) : 'Todas las tarjetas' : cuentasBancarias.find(cuenta => `BANCO:${cuenta.id}` === cuentaFilter) ? `${cuentasBancarias.find(cuenta => `BANCO:${cuenta.id}` === cuentaFilter)!.banco} — ${cuentasBancarias.find(cuenta => `BANCO:${cuenta.id}` === cuentaFilter)!.nombre}` : 'Banco'}`, onRemove: () => setCuentaFilter('') }] : []),
                ...(`${selectedYear}-${String(selectedMonth).padStart(2, '0')}` !== currentMonthInput() ? [{ key: 'periodo', label: `Período: ${String(selectedMonth).padStart(2, '0')}/${selectedYear}`, onRemove: () => { const [year, month] = currentMonthInput().split('-').map(Number); setSelectedYear(year); setSelectedMonth(month); setSelectedDay(''); } }] : [])
            ]} onClearAll={clearAllFilters} />

            {/* Table */}
            <div className="ui-panel overflow-hidden min-h-[300px]">
                <div className="divide-y divide-gray-100 xl:hidden">
                    {isLoading ? (
                        <LoadingState compact label="Cargando movimientos…" />
                    ) : movimientos.length === 0 ? (
                        <div className="text-center">{emptyState}</div>
                    ) : (
                        movimientos.map((mov) => (
                            <article key={mov.id} className={`p-4 ${mov.anuladoEn ? "bg-gray-50" : ""}`}>
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold uppercase tracking-wider text-gray-600">{formatMovementDate(mov.fecha)}</p>
                                        <h3 className="mt-1 text-sm font-semibold leading-snug text-gray-900">{mov.concepto}</h3>
                                        {mov.observaciones && <p className="mt-1 text-xs text-content-muted">{mov.observaciones}</p>}
                                    </div>
                                    <span className={`shrink-0 text-sm font-semibold tabular-nums ${mov.tipo === 'INGRESO' ? 'text-status-success' : 'text-status-danger'}`}>
                                        {formatSignedCurrency(mov.tipo === 'INGRESO' ? Math.abs(Number(mov.monto)) : -Math.abs(Number(mov.monto)), mov.moneda, true)}
                                    </span>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                    <span className={`ui-status border-transparent ${mov.tipo === 'INGRESO' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                        {mov.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'}
                                    </span>
                                    <span className={`ui-status max-w-xs whitespace-normal break-words border-transparent ${mov.cuenta === 'TARJETA' ? 'bg-indigo-100 text-indigo-800' : mov.cuenta === 'BANCO' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
                                        {accountLabel(mov)}
                                    </span>
                                    <span className="text-xs font-medium text-content-muted">{mov.creadoPor?.nombreCompleto || 'Sistema'}</span>
                                </div>
                                <CashPersonalCopy movement={mov} copied={copy => copiedMovement(mov.id, copy)} />
                                {mov.transferenciaInternaId && <p className="mt-2 text-xs font-bold text-indigo-700">Transferencia interna #{mov.transferenciaInternaId}</p>}
                                {!mov.transferenciaInternaId && !mov.reversionDeId && <button type="button" onClick={() => setReceiptMovement(mov.id)} className="mt-3 inline-flex min-h-[var(--ui-control-height)] w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 px-3 py-2 text-sm font-bold text-indigo-800 hover:bg-indigo-50"><DocumentTextIcon className="h-4 w-4" aria-hidden="true" /> Recibo PDF</button>}
                                {((mov.adjuntos?.length || 0) > 0 || (canCreate && !mov.anuladoEn)) && (
                                    <button type="button" onClick={() => { setMovementForAttachments(mov); setPendingAttachments([]); }} className="mt-3 inline-flex min-h-[var(--ui-control-height)] w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-800 hover:bg-indigo-100">
                                        <PaperClipIcon className="h-4 w-4" /> {mov.adjuntos?.length ? `Comprobantes (${mov.adjuntos.length})` : 'Adjuntar comprobantes'}
                                    </button>
                                )}
                                {mov.anuladoEn && (
                                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                                        <p className="font-semibold uppercase tracking-wider">Movimiento anulado</p>
                                        <p className="mt-1">{mov.motivoAnulacion}</p>
                                        <p className="mt-1 text-amber-700">Por {mov.anuladoPor?.nombreCompleto || "Sistema"}</p>
                                    </div>
                                )}
                                {mov.reversionDeId && <p className="mt-2 text-xs font-bold text-indigo-700">Asiento inverso del movimiento #{mov.reversionDeId}</p>}
                                {canVoid && isManualReversible(mov) && (
                                    <button type="button" onClick={() => setSelectedMovement(mov)} data-danger-trigger="true" className="destructive-action mt-3 inline-flex min-h-[var(--ui-control-height)] w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold transition-colors">
                                        <NoSymbolIcon className="h-4 w-4" /> Anular movimiento
                                    </button>
                                )}
                            </article>
                        ))
                    )}
                </div>
                <div className="hidden overflow-x-auto xl:block">
                <table className="ui-table ui-notebook-table tabular-nums divide-y divide-gray-100">
                    <thead className="bg-gray-50/50">
                        <tr>
                            <th scope="col" className="w-[13%] 2xl:w-auto px-6 py-4 text-left text-xs font-semibold text-content-muted uppercase tracking-wider">Fecha</th>
                            <th scope="col" className="w-[24%] 2xl:w-auto px-6 py-4 text-left text-xs font-semibold text-content-muted uppercase tracking-wider">Concepto</th>
                            <th scope="col" className="hidden 2xl:table-cell px-6 py-4 text-left text-xs font-semibold text-content-muted uppercase tracking-wider">Tipo</th>
                            <th scope="col" className="w-[14%] 2xl:w-auto px-6 py-4 text-left text-xs font-semibold text-content-muted uppercase tracking-wider">Cuenta</th>
                            <th scope="col" className="w-[17%] 2xl:w-auto px-6 py-4 text-right text-xs font-semibold text-content-muted uppercase tracking-wider">Monto</th>
                            <th scope="col" className="hidden 2xl:table-cell px-6 py-4 text-left text-xs font-semibold text-content-muted uppercase tracking-wider">Creado por</th>
                            <th scope="col" className="w-[32%] 2xl:w-auto sticky right-0 z-20 bg-gray-50 px-6 py-4 text-right text-xs font-semibold text-content-muted uppercase tracking-wider shadow-[-8px_0_12px_-12px_rgba(15,23,42,0.65)]">Acciones</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-50">
                        {isLoading ? (
                            <tr><td colSpan={7} className="px-6 py-8"><LoadingState compact label="Cargando movimientos…" /></td></tr>
                        ) : movimientos.length === 0 ? (
                            <tr><td colSpan={7} className="text-center">{emptyState}</td></tr>
                        ) : (
                            movimientos.map((mov) => (
                                <tr key={mov.id} className={`transition-colors hover:bg-gray-50/50 ${mov.anuladoEn ? "bg-gray-50" : ""}`}>
                                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600 font-medium">
                                        {formatMovementDate(mov.fecha)}
                                    <span className="mt-1 block text-xs">{mov.anuladoEn ? "Anulado" : "Vigente"}</span></td>
                                    <td className="px-6 py-4">
                                        <div className="text-sm font-semibold text-gray-900">{mov.concepto}</div>
                                        {mov.observaciones && <div className="text-xs text-gray-600 mt-0.5">{mov.observaciones}</div>}
                                        {mov.anuladoEn && <div className="mt-1 text-xs font-bold text-amber-800">Anulado: {mov.motivoAnulacion}</div>}
                                        {mov.reversionDeId && <div className="mt-1 text-xs font-bold text-indigo-700">Reversión de #{mov.reversionDeId}</div>}
                                        {mov.transferenciaInternaId && <div className="mt-1 text-xs font-bold text-indigo-700">Transferencia interna #{mov.transferenciaInternaId}</div>}
                                    <p className="mt-1 text-xs text-gray-600 2xl:hidden">{mov.tipo === "INGRESO" ? "Ingreso" : "Egreso"} · {mov.creadoPor?.nombreCompleto || "Sistema"}</p></td>
                                    <td className="hidden 2xl:table-cell px-6 py-4 whitespace-nowrap">
                                        <span className={`ui-status border-transparent ${mov.tipo === 'INGRESO' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
                                            {mov.tipo === 'INGRESO' ? 'Ingreso' : 'Egreso'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap">
                                        <span className={`ui-status max-w-xs whitespace-normal break-words border-transparent ${mov.cuenta === 'TARJETA' ? 'bg-indigo-100 text-indigo-800' : mov.cuenta === 'BANCO' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>
                                            {mov.cuenta === 'TARJETA' ? `💳 ${accountLabel(mov)}` : mov.cuenta === 'BANCO' ? `🏦 ${accountLabel(mov)}` : '💵 Caja'}
                                        </span>
                                    </td>
                                    <td className="px-6 py-4 whitespace-nowrap text-right">
                                        <span className={`text-sm font-bold tabular-nums ${mov.tipo === 'INGRESO' ? 'text-status-success' : 'text-status-danger'}`}>
	                                            {formatSignedCurrency(mov.tipo === 'INGRESO' ? Math.abs(Number(mov.monto)) : -Math.abs(Number(mov.monto)), mov.moneda, true)}
                                        </span>
                                    </td>
                                    <td className="hidden 2xl:table-cell px-6 py-4 whitespace-nowrap text-sm text-content-muted">
                                        {mov.creadoPor?.nombreCompleto || 'Sistema'}
                                    </td>
                                    <td className={`sticky right-0 z-10 px-6 py-4 text-right shadow-[-8px_0_12px_-12px_rgba(15,23,42,0.65)] ${mov.anuladoEn ? "bg-gray-50" : "bg-white"}`}>
                                        <CashPersonalCopy movement={mov} copied={copy => copiedMovement(mov.id, copy)} />
                                        {!mov.transferenciaInternaId && !mov.reversionDeId && <button type="button" onClick={() => setReceiptMovement(mov.id)} className="inline-flex min-h-[var(--ui-control-height)] items-center gap-1 rounded-lg px-3 py-2 text-sm font-bold text-indigo-800 hover:bg-indigo-50"><DocumentTextIcon className="h-4 w-4" aria-hidden="true" /> Recibo PDF</button>}
                                        {((mov.adjuntos?.length || 0) > 0 || (canCreate && !mov.anuladoEn)) && (
                                            <button type="button" onClick={() => { setMovementForAttachments(mov); setPendingAttachments([]); }} className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-50">
                                                <PaperClipIcon className="h-4 w-4" /> Comprobantes ({mov.adjuntos?.length || 0})
                                            </button>
                                        )}
                                        {canVoid && isManualReversible(mov) && (
                                            <button type="button" onClick={() => setSelectedMovement(mov)} data-danger-trigger="true" className="destructive-action inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-bold transition-colors">
                                                <NoSymbolIcon className="h-4 w-4" /> Anular
                                            </button>
                                        )}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
                </div>
                {totalPages > 1 && (
                    <div className="bg-gray-50 px-4 sm:px-6 py-3 border-t border-gray-100 flex justify-between items-center gap-3">
                        <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="text-sm text-indigo-600 disabled:opacity-40 font-medium cursor-pointer">Anterior</button>
                        <span className="text-center text-xs sm:text-sm text-content-muted">Pág {currentPage} de {totalPages} · {total} registros</span>
                        <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="text-sm text-indigo-600 disabled:opacity-40 font-medium cursor-pointer">Siguiente</button>
                    </div>
                )}
            </div>

            {meta?.saldosBancarios && Object.keys(meta.saldosBancarios).length > 0 && <details className="rounded-2xl border border-blue-100 bg-blue-50/40 p-4 sm:p-5">
                <summary className="flex min-h-[var(--ui-control-height)] cursor-pointer items-center gap-2"><BuildingLibraryIcon className="h-5 w-5 text-blue-700" /><h2 className="font-bold text-gray-900">Saldos por cuenta bancaria</h2></summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {Object.values(meta.saldosBancarios).map(cuenta => <div key={cuenta.id} className="rounded-xl border border-blue-100 bg-white p-3">
                        <p className="text-sm font-bold text-gray-900">{cuenta.banco} — {cuenta.nombre}</p>
                        <p className="mt-1 text-lg font-semibold text-blue-800">{formatCurrency(cuenta.saldo, cuenta.moneda)}</p>
                        <p className="mt-1 text-xs text-gray-600">Ingresos {formatCurrency(cuenta.ingresos, cuenta.moneda)} · Egresos {formatCurrency(cuenta.egresos, cuenta.moneda)}</p>
                        {!cuenta.activa && <p className="mt-1 text-xs font-semibold text-gray-500">Cuenta inactiva / histórica</p>}
                    </div>)}
                </div>
            </details>}

            {/* KPIs Principales */}
            {meta && (
                <details className="ui-panel p-3"><summary className="min-h-[var(--ui-control-height)] cursor-pointer py-3 text-sm font-semibold">Indicadores adicionales del período · ARS</summary><p className="mt-3 text-sm text-gray-700">Efectivo al cierre: {formatCurrency(meta.balanceCaja)} · Banco al cierre: {formatCurrency(meta.balanceBanco)}</p><div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    {/* Cobrado Inquilinos */}
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 transition-all hover:shadow-md">
                        <div className="flex items-center justify-between mb-3">
                            <div className="bg-green-50 p-2 rounded-xl">
                                <UserGroupIcon className="w-5 h-5 text-status-success" />
                            </div>
                            <span className="text-xs font-bold text-green-700 bg-green-50 px-2 py-0.5 rounded-full">Caja del período</span>
                        </div>
                        <p className="text-xs font-medium text-content-muted mb-1">Cobrado a inquilinos</p>
                        <p className="text-xl font-semibold text-gray-900">
                            {formatCurrency(meta.totalCobrado)}
                        </p>
                    </div>

                    {/* Pagado Propietarios */}
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 transition-all hover:shadow-md">
                        <div className="flex items-center justify-between mb-3">
                            <div className="bg-red-50 p-2 rounded-xl">
                                <HomeIcon className="w-5 h-5 text-status-danger" />
                            </div>
                            <span className="text-xs font-bold text-status-danger bg-red-50 px-2 py-0.5 rounded-full uppercase tracking-widest">Salidas</span>
                        </div>
                        <p className="text-xs font-medium text-content-muted mb-1">Pagado Propietarios</p>
                        <p className="text-xl font-semibold text-gray-900">
                            {formatCurrency(meta.totalPagadoPropietarios)}
                        </p>
                    </div>

                    {/* Ganancia Bruta */}
                    <div className="bg-indigo-700 p-5 rounded-2xl shadow-lg border border-indigo-800 transition-all hover:-translate-y-1">
                        <div className="flex items-center justify-between mb-3">
                            <div className="bg-white/20 p-2 rounded-xl">
                                <ChartBarIcon className="w-5 h-5 text-white" />
                            </div>
                            <span className="text-xs font-bold text-white bg-white/20 px-2 py-0.5 rounded-full uppercase tracking-widest">Inmobiliaria</span>
                        </div>
                        <p className="mb-1 text-xs font-medium text-indigo-100">Otros ingresos de caja</p>
                        <p className="text-xl font-semibold text-white">
                            {formatCurrency(meta.gananciaBruta)}
                        </p>
                    </div>

                    {/* Gastos del Negocio */}
                    <div className="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 transition-all hover:shadow-md">
                        <div className="flex items-center justify-between mb-3">
                            <div className="bg-amber-50 p-2 rounded-xl">
                                <ReceiptPercentIcon className="w-5 h-5 text-status-warning" />
                            </div>
                            <span className="text-xs font-bold text-status-warning bg-amber-50 px-2 py-0.5 rounded-full uppercase tracking-widest">Gastos</span>
                        </div>
                        <p className="text-xs font-medium text-content-muted mb-1">Otros egresos</p>
                        <p className="text-xl font-semibold text-gray-900">
                            {formatCurrency(meta.gastosGenerales)}
                        </p>
                    </div>

                    {/* Resultado Neto */}
                    <div className="bg-gray-900 p-5 rounded-2xl shadow-lg border border-gray-800 transition-all hover:bg-gray-800">
                        <div className="flex items-center justify-between mb-3">
                            <div className="bg-green-500/20 p-2 rounded-xl">
                                <CurrencyDollarIcon className="w-5 h-5 text-green-400" />
                            </div>
                            <span className="rounded-full bg-white/15 px-2 py-0.5 text-xs font-bold text-white">Al cierre del período</span>
                        </div>
                        <p className="text-xs font-medium text-content-on-dark-muted mb-1">Saldo total de caja</p>
                        <p className="text-xl font-semibold text-white">
                            {formatCurrency(meta.balanceGeneral)}
                        </p>
                    </div>
                </div></details>
	            )}


            {/* Modal de Nuevo Movimiento */}
            {closingTarget && canCloseCash && meta && closingTarget.period === selectedPeriod && <CashClosingDialog
                label={closingTarget.target.label} period={selectedPeriod} currency={closingTarget.target.moneda}
                balance={closingTarget.balance} onClose={() => setClosingTarget(undefined)}
                onConfirm={async (saldoDeclarado, motivoDiferencia) => {
                    const { cuenta, cuentaBancariaId, moneda, label } = closingTarget.target;
                    await cajachicaService.cerrarPeriodo({ periodo: selectedPeriod, cuenta, cuentaBancariaId, moneda, saldoDeclarado, motivoDiferencia });
                    await refreshClosures();
                    refreshSummary();
                    toast.success(label + ' cerrado para el período seleccionado');
                }}
            />}
            {isModalOpen && canCreate && (
                <Dialog open onClose={() => setIsModalOpen(false)} className="ui-backdrop-enter fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-end justify-center sm:items-center sm:p-4">
                    <DialogPanel data-modal-panel className="ui-modal-enter flex max-h-[100dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-h-[90dvh] sm:rounded-2xl">
                        <div className="shrink-0 px-6 py-4 border-b border-gray-100 flex justify-between items-center">
                            <DialogTitle as="h3" className="text-lg font-bold text-gray-900">Nuevo Movimiento Manual</DialogTitle>
                            <button type="button" aria-label="Cerrar ventana" onClick={() => setIsModalOpen(false)} className="ui-icon-button min-w-11">✕</button>
                        </div>
                        <form id="cash-movement-form" ref={formRef} onSubmit={handleCreate} className="modal-scroll flex-1 p-5 sm:p-6 space-y-4">
                            <FormError message={formError} />
                            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-4">
                                <div>
                                    <label htmlFor="cash-movement-type" className="block text-sm font-medium text-gray-700 mb-1">Tipo *</label>
                                    <AppSelect id="cash-movement-type" required ariaLabel="Tipo de movimiento" value={formData.tipo} onChange={value => setFormData({ ...formData, tipo: value, ...(value === 'INGRESO' && formData.metodoPago === 'TARJETA_CREDITO' ? { metodoPago: 'EFECTIVO', tarjetaId: '' } : {}) })} options={[{ value: "INGRESO", label: "Ingreso" }, { value: "EGRESO", label: "Egreso" }]} />
                                </div>
                                <div>
                                    <label htmlFor="cash-movement-date" className="block text-sm font-medium text-gray-700 mb-1">Fecha *</label>
                                    <input id="cash-movement-date" type="date" required max={todayDateInput()} className="w-full border border-gray-300 rounded-lg py-2 px-3 text-sm focus:ring-indigo-500 focus:border-indigo-500" value={formData.fecha} onChange={e => setFormData({ ...formData, fecha: e.target.value })} />
                                </div>
                            </div>

                            <div>
                                <label htmlFor="cash-movement-concept" className="block text-sm font-medium text-gray-700 mb-1">Concepto *</label>
                                <input id="cash-movement-concept" type="text" required placeholder="Ej. Pago de Luz" className="w-full border border-gray-300 rounded-lg py-2 px-3 text-sm focus:ring-indigo-500 focus:border-indigo-500" value={formData.concepto} onChange={e => setFormData({ ...formData, concepto: e.target.value })} />
                            </div>

	                            <div className="grid grid-cols-[130px_1fr] gap-3">
	                                <div>
	                                    <label htmlFor="cash-movement-currency" className="block text-sm font-medium text-gray-700 mb-1">Moneda *</label>
	                                    <AppSelect id="cash-movement-currency" required ariaLabel="Moneda" value={formData.moneda} onChange={value => setFormData({ ...formData, moneda: value as Moneda })} options={[{ value: "ARS", label: "ARS — Pesos" }, { value: "USD", label: "USD — Dólares" }]} />
	                                </div>
	                                <div>
	                                <label htmlFor="cash-movement-amount" className="block text-sm font-medium text-gray-700 mb-1">Monto *</label>
	                                <NumericInput
	                                    id="cash-movement-amount"
	                                    required
                                    min="0.01"
                                    className="w-full border border-gray-300 rounded-lg py-2 px-3 text-sm focus:ring-indigo-500 focus:border-indigo-500"
                                    value={formData.monto}
                                    onChange={(val) => setFormData({ ...formData, monto: val.toString() })}
	                                    icon={<span className="text-content-muted text-sm">{formData.moneda === "USD" ? "US$" : "$"}</span>}
	                                />
	                                </div>
	                            </div>

                            <div className="space-y-4">
                                <div>
                                    <label htmlFor="cash-movement-payment-method" className="block text-sm font-medium text-gray-700 mb-1">Método de Pago *</label>
                                    <AppSelect id="cash-movement-payment-method" required ariaLabel="Método de pago" value={formData.metodoPago} onChange={value => setFormData({ ...formData, metodoPago: value, tarjetaId: '', cuentaBancariaId: value === 'TRANSFERENCIA' ? formData.cuentaBancariaId : '' })} options={MANUAL_CASH_PAYMENT_METHOD_OPTIONS.filter(method => formData.tipo === 'EGRESO' || method.value !== 'TARJETA_CREDITO')} />
                                </div>
                                {formData.metodoPago === 'TARJETA_CREDITO' && <CreditCardSelector scope="CAJA" value={formData.tarjetaId} onChange={value => setFormData({ ...formData, tarjetaId: value })} />}
                                {formData.metodoPago === 'TRANSFERENCIA' && <div>
                                    <label htmlFor="cash-movement-bank-account" className="block text-sm font-medium text-gray-700 mb-1">{formData.tipo === 'EGRESO' ? 'Banco / cuenta de origen *' : 'Banco / cuenta donde ingresó *'}</label>
                                    <AppSelect id="cash-movement-bank-account" required ariaLabel="Banco o cuenta" value={formData.cuentaBancariaId} onChange={value => setFormData({ ...formData, cuentaBancariaId: value })} options={[{ value: '', label: activeAccountsFor(formData.moneda).length ? 'Seleccionar cuenta' : 'No hay cuentas activas para esta moneda' }, ...activeAccountsFor(formData.moneda).map(cuenta => ({ value: String(cuenta.id), label: `${cuenta.banco} — ${cuenta.nombre}` }))]} />
                                    <p className="mt-1 text-xs text-content-muted">Administrá las cuentas desde Configuración.</p>
                                </div>}
                            </div>

                            <div>
                                <label htmlFor="cash-movement-observations" className="block text-sm font-medium text-gray-700 mb-1">Observaciones</label>
                                <textarea id="cash-movement-observations" rows={2} className="w-full border border-gray-300 rounded-lg py-2 px-3 text-sm focus:ring-indigo-500 focus:border-indigo-500" value={formData.observaciones} onChange={e => setFormData({ ...formData, observaciones: e.target.value })} />
                            </div>

                            <div className="border-t border-gray-100 pt-4">
                                <LocalizedFilePicker
                                    id="cash-movement-attachments"
                                    label="Comprobantes (opcional)"
                                    accumulate
                                    accept={ATTACHMENT_ACCEPT}
                                    formatsLabel={ATTACHMENT_FORMATS_LABEL}
                                    selectedFiles={formData.comprobantes}
                                    onFilesSelected={files => setFormData(current => ({ ...current, comprobantes: files }))}
                                    validateFile={validateAttachmentFile}
                                    onValidationError={message => toast.error(message)}
                                    multiple
                                />
                                {formData.comprobantes.length > 0 && (
                                    <ul className="mt-3 space-y-2" aria-label="Comprobantes seleccionados">
                                        {formData.comprobantes.map((file, index) => (
                                            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
                                                <span className="min-w-0 truncate font-medium text-gray-700">{file.name}</span>
                                                <button type="button" onClick={() => removePendingAttachment(index, 'new')} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-700" aria-label={`Quitar ${file.name}`}>
                                                    <XMarkIcon className="h-4 w-4" />
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>

                        </form>
                        <div className="ui-dialog-footer">
                                <button type="button" onClick={() => setIsModalOpen(false)} className="min-h-[var(--ui-control-height)] flex-1 px-4 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-xl hover:bg-gray-50 cursor-pointer">Cancelar</button>
                                <button type="submit" form="cash-movement-form" disabled={busy} className="min-h-[var(--ui-control-height)] flex-1 px-4 py-2 text-sm font-medium text-white bg-indigo-600 border border-transparent rounded-xl hover:bg-indigo-700 cursor-pointer">Guardar</button>
                        </div>
                    </DialogPanel>
                </Dialog>
            )}

            {movementForAttachments && (
                <div className="ui-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="cash-movement-attachments-title">
                    <div data-modal-panel className="ui-modal-enter flex max-h-[100dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-h-[90dvh] sm:rounded-2xl">
                        <div className="flex shrink-0 items-start justify-between border-b border-gray-100 px-5 py-4 sm:px-6">
                            <div className="min-w-0">
                                <h3 id="cash-movement-attachments-title" className="text-lg font-bold text-gray-900">Comprobantes del movimiento</h3>
                                <p className="mt-1 truncate text-sm text-content-muted">{movementForAttachments.concepto}</p>
                            </div>
                            <button type="button" onClick={() => { setMovementForAttachments(null); setPendingAttachments([]); }} className="ml-4 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100" aria-label="Cerrar comprobantes">
                                <XMarkIcon className="h-5 w-5" />
                            </button>
                        </div>
                        <div className="modal-scroll flex-1 space-y-5 p-5 sm:p-6">
                            <section>
                                <h4 className="text-sm font-bold text-gray-900">Archivos adjuntos</h4>
                                {(movementForAttachments.adjuntos?.length || 0) === 0 ? (
                                    <p className="mt-2 text-sm text-content-muted">Todavía no hay comprobantes cargados para este movimiento.</p>
                                ) : (
                                    <ul className="mt-3 space-y-2">
                                        {movementForAttachments.adjuntos!.map(attachment => (
                                            <li key={attachment.id} className="flex items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
                                                <div className="flex min-w-0 items-center gap-2">
                                                    <DocumentTextIcon className="h-5 w-5 shrink-0 text-indigo-600" />
                                                    <span className="truncate text-sm font-semibold text-gray-800">{attachment.nombreArchivo}</span>
                                                </div>
                                                <button type="button" onClick={() => void openAttachment(attachment.rutaArchivo)} className="shrink-0 rounded-lg bg-white px-3 py-2 text-xs font-bold text-indigo-700 shadow-sm ring-1 ring-inset ring-indigo-200 hover:bg-indigo-50">
                                                    {getDocumentActionLabel(attachment.rutaArchivo)}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            {canCreate && !movementForAttachments.anuladoEn && (
                                <section className="border-t border-gray-100 pt-5">
                                    <LocalizedFilePicker
                                        id="existing-cash-movement-attachments"
                                        label="Agregar comprobantes"
                                        accumulate
                                        accept={ATTACHMENT_ACCEPT}
                                        formatsLabel={ATTACHMENT_FORMATS_LABEL}
                                        selectedFiles={pendingAttachments}
                                        onFilesSelected={setPendingAttachments}
                                        validateFile={validateAttachmentFile}
                                        onValidationError={message => toast.error(message)}
                                        multiple
                                        disabled={isUploadingAttachments}
                                    />
                                    {pendingAttachments.length > 0 && (
                                        <ul className="mt-3 space-y-2" aria-label="Nuevos comprobantes seleccionados">
                                            {pendingAttachments.map((file, index) => (
                                                <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm">
                                                    <span className="min-w-0 truncate font-medium text-gray-700">{file.name}</span>
                                                    <button type="button" onClick={() => removePendingAttachment(index, 'existing')} disabled={isUploadingAttachments} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50" aria-label={`Quitar ${file.name}`}>
                                                        <XMarkIcon className="h-4 w-4" />
                                                    </button>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <button type="button" onClick={() => void uploadPendingAttachments()} disabled={pendingAttachments.length === 0 || isUploadingAttachments} className="mt-4 inline-flex min-h-[var(--ui-control-height)] w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50">
                                        <PaperClipIcon className="h-4 w-4" /> {isUploadingAttachments ? 'Subiendo comprobantes…' : `Subir ${pendingAttachments.length || ''} comprobante${pendingAttachments.length === 1 ? '' : 's'}`}
                                    </button>
                                </section>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {isTransferModalOpen && canCreate && (
                <Dialog open onClose={() => setIsTransferModalOpen(false)} className="ui-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
                    <DialogPanel data-modal-panel className="ui-modal-enter flex max-h-[100dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl sm:max-h-[90dvh] sm:rounded-2xl">
                        <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-6 py-4">
                            <div><DialogTitle as="h3" className="text-lg font-bold text-gray-900">Transferir entre cuentas</DialogTitle><p className="mt-1 text-xs text-content-muted">Genera un egreso y un ingreso vinculados; el saldo total no cambia.</p></div>
                            <button type="button" onClick={() => setIsTransferModalOpen(false)} className="ui-icon-button min-w-11" aria-label="Cerrar">✕</button>
                        </div>
                        <form id="cash-transfer-form" onSubmit={handleTransfer} className="modal-scroll flex-1 space-y-4 p-5 sm:p-6">
                            <FormError message={formError} />
                            <div className="grid grid-cols-2 gap-4">
                                <label className="text-sm font-medium text-gray-700">Fecha *<input required type="date" max={todayDateInput()} value={transferData.fecha} onChange={event => setTransferData({ ...transferData, fecha: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
                                <label className="text-sm font-medium text-gray-700">Moneda *<AppSelect ariaLabel="Moneda de transferencia" value={transferData.moneda} onChange={value => setTransferData({ ...transferData, moneda: value as Moneda, cuentaOrigenId: '', cuentaDestinoId: '' })} options={[{ value: 'ARS', label: 'ARS — Pesos' }, { value: 'USD', label: 'USD — Dólares' }]} className="mt-1" /></label>
                            </div>
                            <label className="block text-sm font-medium text-gray-700">Monto *<NumericInput required min="0.01" value={transferData.monto} onChange={value => setTransferData({ ...transferData, monto: value.toString() })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" icon={<span className="text-content-muted text-sm">{transferData.moneda === 'USD' ? 'US$' : '$'}</span>} /></label>
                            <label className="block text-sm font-medium text-gray-700">Cuenta origen *<AppSelect required ariaLabel="Cuenta origen" value={transferData.cuentaOrigenId} onChange={value => setTransferData({ ...transferData, cuentaOrigenId: value })} options={[{ value: '', label: 'Seleccionar cuenta' }, ...activeAccountsFor(transferData.moneda).map(cuenta => ({ value: String(cuenta.id), label: `${cuenta.banco} — ${cuenta.nombre}` }))]} className="mt-1" /></label>
                            <label className="block text-sm font-medium text-gray-700">Cuenta destino *<AppSelect required ariaLabel="Cuenta destino" value={transferData.cuentaDestinoId} onChange={value => setTransferData({ ...transferData, cuentaDestinoId: value })} options={[{ value: '', label: 'Seleccionar cuenta' }, ...activeAccountsFor(transferData.moneda).filter(cuenta => String(cuenta.id) !== transferData.cuentaOrigenId).map(cuenta => ({ value: String(cuenta.id), label: `${cuenta.banco} — ${cuenta.nombre}` }))]} className="mt-1" /></label>
                            <label className="block text-sm font-medium text-gray-700">Concepto *<input required maxLength={255} value={transferData.concepto} onChange={event => setTransferData({ ...transferData, concepto: event.target.value })} placeholder="Ej. Fondeo de cuenta operativa" className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
                            <label className="block text-sm font-medium text-gray-700">Observación<textarea rows={2} maxLength={1000} value={transferData.observaciones} onChange={event => setTransferData({ ...transferData, observaciones: event.target.value })} className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2" /></label>
                        </form>
                        <div className="ui-dialog-footer"><button type="button" onClick={() => setIsTransferModalOpen(false)} className="min-h-[var(--ui-control-height)] flex-1 rounded-xl border border-gray-300 px-4 text-sm font-bold text-gray-700">Cancelar</button><button type="submit" form="cash-transfer-form" disabled={busy} className="min-h-[var(--ui-control-height)] flex-1 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700">Transferir</button></div>
                    </DialogPanel>
                </Dialog>
            )}

            {receiptMovement !== null && <MovementReceiptModal key={receiptMovement} module="cajachica" movementId={receiptMovement} canIssue={canCreate} close={() => setReceiptMovement(null)} />}

            <ReversalModal
                isOpen={Boolean(selectedMovement)}
                title="Anular movimiento de caja"
                description={selectedMovement ? `Se registrará la contrapartida de ${formatCurrency(Number(selectedMovement.monto), selectedMovement.moneda)} en ${accountLabel(selectedMovement)}.` : ""}
                onClose={() => setSelectedMovement(null)}
                onConfirm={handleVoid}
            />

            <ConfirmationModal
                isOpen={isCreateConfirmationOpen}
                onClose={() => setIsCreateConfirmationOpen(false)}
                onConfirm={confirmCreate}
                title="Confirmar movimiento"
                message={createConfirmationMessage}
                confirmText="Registrar"
                type="info"
            />
        </div>
    );
}
