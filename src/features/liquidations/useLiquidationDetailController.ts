import type { OutgoingPaymentMethod } from '../../services/credit-cards.service';
import { ApiError } from '../../services/api';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { liquidacionesService, type DestinatarioNotaLiquidacion, type Liquidacion, type TipoMovimiento } from '../../services/liquidaciones.service';
import { pagosService, type DeudaResumen, type MetodoPago, type RentAccount } from '../../services/pagos.service';
import type { Moneda } from '../../utils/currency';

export const useLiquidationDetailController = (id?: string) => {
    const navigate = useNavigate();
    const { state } = useLocation();
    const liquidationId = Number(id);
    const loadGeneration = useRef(0);
    const [liquidacion, setLiquidacion] = useState<Liquidacion | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isLoadingAudit, setIsLoadingAudit] = useState(false);
    const [deudaResumen, setDeudaResumen] = useState<DeudaResumen | null>(null);
    const [cuentaAlquiler, setCuentaAlquiler] = useState<RentAccount | null>(null);
    const [cuentaAlquilerError, setCuentaAlquilerError] = useState<string | null>(null);
    const [isMovimientoModalOpen, setIsMovimientoModalOpen] = useState(false);
    const [confirmError, setConfirmError] = useState<string | null>(null);
    const [movimientoAEliminar, setMovimientoAEliminar] = useState<number | null>(null);
    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [isOwnerPaymentModalOpen, setIsOwnerPaymentModalOpen] = useState(false);
    const [ownerPaymentToReverse, setOwnerPaymentToReverse] = useState<number | null>(null);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
    const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState(false);
    const [creditToApply, setCreditToApply] = useState<{ id: number; saldo: number } | null>(null);
    const [tenantPaymentToReverse, setTenantPaymentToReverse] = useState<number | null>(null);

    const loadLiquidation = useCallback(async (showLoading = true) => {
        if (!id || !Number.isInteger(liquidationId)) return;
        const generation = ++loadGeneration.current;
        if (showLoading) setIsLoading(true);
        try {
            const data = await liquidacionesService.getById(liquidationId);
            if (generation !== loadGeneration.current) return;
            setLiquidacion(data);
            setCuentaAlquiler(current => current?.liquidacionId === data.id ? current : null);
            setCuentaAlquilerError(null);
            try {
                const account = await pagosService.getCuentaAlquiler(data.id);
                if (generation !== loadGeneration.current) return;
                if (Array.isArray(account.periodos)) setCuentaAlquiler(account);
                else setCuentaAlquilerError('No se pudo consultar la deuda de alquiler.');
            } catch (error) {
                if (generation !== loadGeneration.current) return;
                setCuentaAlquiler(null);
                setCuentaAlquilerError(error instanceof Error ? error.message : 'No se pudo consultar la deuda de alquiler.');
            }
            if (data.contratoId) {
                const debt = await pagosService.getDeudaPorContrato(data.contratoId, data.id);
                if (generation === loadGeneration.current) setDeudaResumen(debt);
            }
        } catch {
            if (generation !== loadGeneration.current) return;
            toast.error('Error al cargar la liquidación');
            navigate('/liquidaciones');
        } finally {
            if (showLoading && generation === loadGeneration.current) setIsLoading(false);
        }
    }, [id, liquidationId, navigate]);

    useEffect(() => { void loadLiquidation(); return () => { loadGeneration.current++; }; }, [loadLiquidation]);

    const loadAuditPage = async (page: number) => {
        if (!id) return;
        setIsLoadingAudit(true);
        try {
            const data = await liquidacionesService.getById(liquidationId, page);
            setLiquidacion(current => current ? { ...current, auditLogs: data.auditLogs, auditMeta: data.auditMeta } : data);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo cargar la auditoría');
        } finally {
            setIsLoadingAudit(false);
        }
    };

    const handleAddMovimiento = async (movement: { tipo: TipoMovimiento; concepto: string; monto: number; moneda?: Moneda; observaciones?: string; esParaInmobiliaria?: boolean }) => {
        try {
            await liquidacionesService.addMovimiento(liquidationId, {
                ...movement,
                expectedVersion: liquidacion?.version
            });
            await loadLiquidation(false);
            toast.success('Movimiento agregado');
            setIsMovimientoModalOpen(false);
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Error al agregar movimiento');
        }
    };

    const handleSaveNote = async (data: { notaLiquidacion: string | null; destinatarioNotaLiquidacion: DestinatarioNotaLiquidacion }) => {
        if (!liquidacion) return false;
        try {
            await liquidacionesService.updateNote(liquidationId, { ...data, expectedVersion: liquidacion.version });
            await loadLiquidation(false);
            toast.success(data.notaLiquidacion ? 'Nota guardada' : 'Nota quitada');
            return true;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo guardar la nota');
            return false;
        }
    };

    const handleSaveInternalNote = async (texto: string | null, expectedVersion: number) => {
        const note = await liquidacionesService.updateInternalNote(liquidationId, { texto, expectedVersion });
        setLiquidacion(current => current?.id === liquidationId ? { ...current, notaInternaContrato: note } : current);
        toast.success(texto ? 'Nota interna guardada para este contrato y sus próximos meses' : 'Nota interna eliminada');
        await loadAuditPage(1);
    };

    const handleDeleteMovimiento = async (movementId: number) => {
        try {
            await liquidacionesService.deleteMovimiento(movementId);
            await loadLiquidation(false);
            toast.success('Movimiento eliminado');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Error al eliminar movimiento');
        }
    };

    const handleConfirmar = async () => {
        try {
            setConfirmError(null);
            const confirmed = await liquidacionesService.confirmar(liquidationId, liquidacion?.version);
            // La confirmación devuelve el resumen operativo, pero no necesita
            // volver a descargar el contrato, auditoría ni datos auxiliares que
            // ya están en pantalla. Así no se reemplaza el detalle por una
            // respuesta parcial ni aparece un saldo transitorio de $0.
            setLiquidacion(current => current ? { ...current, ...confirmed } : confirmed);
            await loadLiquidation(false);
            toast.success('Liquidación confirmada y pasada a pendiente de pago');
        } catch (error) {
            setConfirmError(error instanceof Error ? error.message : 'Error al confirmar liquidación');
            if (error instanceof ApiError && error.status === 409) await loadLiquidation(false);
        }
    };

    const handleSavePayment = async (payment: { monto: number; montoAlquiler?: number; moneda: Moneda; fechaPago: string; metodoPago: MetodoPago; cuentaBancariaId?: number; comprobante?: string; observaciones?: string; cuotasImputadas?: Array<{ cuotaId: number; monto: number }> }) => {
        if (!liquidacion?.contratoId) return false;
        try {
            await pagosService.registrarPago({
                contratoId: liquidacion.contratoId,
                liquidacionId: liquidacion.id,
                expectedLiquidationVersion: liquidacion.version,
                ...payment
            });
            toast.success('Pago registrado correctamente');
            setIsPaymentModalOpen(false);
            await loadLiquidation(false);
            return true;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Error al registrar el pago');
            if (error instanceof ApiError && error.status === 409) await loadLiquidation(false);
            return false;
        }
    };

    const handleUpdateHonorarios = async (data: { montoHonorarios?: number; porcentajeHonorarios?: number; motivo: string }) => {
        try {
            await liquidacionesService.updateHonorarios(liquidationId, {
                ...data,
                expectedVersion: liquidacion?.version
            });
            await loadLiquidation(false);
            toast.success('Honorarios actualizados');
            return true;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Error al actualizar honorarios');
            return false;
        }
    };
    const handleUpdateAlquiler = async (data: {
        montoNuevo: number;
        alcance: 'SOLO_PERIODO' | 'DESDE_PERIODO';
        motivo: string;
        fechaProximaNueva?: string;
        porcentajeAplicado?: number;
    }) => {
        if (!liquidacion) return false;
        try {
            const result = await liquidacionesService.updateAlquiler(liquidationId, {
                ...data,
                expectedVersion: liquidacion.version,
                expectedContractVersion: data.alcance === 'DESDE_PERIODO' ? liquidacion.contrato?.version : undefined
            });
            await loadLiquidation(false);
            toast.success(data.alcance === 'DESDE_PERIODO'
                ? `Alquiler actualizado; ${result.borradoresActualizados} borrador(es) recalculado(s)`
                : 'Alquiler excepcional guardado para este período');
            return true;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo actualizar el alquiler');
            return false;
        }
    };
    const handleCreateAdjustment = async (data: {
        tipo: 'CREDITO' | 'DEBITO'; concepto: string; motivo: string;
        montoInquilino: number; montoPropietario: number; expectedVersion?: number;
        destinoCredito?: 'DEVOLUCION' | 'SALDO_A_FAVOR' | 'COMPENSACION';
        liquidacionDestinoId?: number; fechaDevolucion?: string;
        metodoDevolucion?: OutgoingPaymentMethod; tarjetaIdDevolucion?: number; cuentaBancariaIdDevolucion?: number; observacionesDevolucion?: string;
    }) => {
        try { await liquidacionesService.crearAjuste(liquidationId, data); toast.success('Ajuste emitido y registrado'); setIsAdjustmentModalOpen(false); await loadLiquidation(); }
        catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo emitir el ajuste');
            if (error instanceof ApiError && ['LIQUIDATION_CHANGED', 'TRANSACTION_CONFLICT'].includes(error.code || '')) {
                await loadLiquidation(false);
            }
        }
    };

    const handleApplyTenantCredit = async (data: { creditId: number; liquidacionDestinoId: number; monto: number }) => {
        try {
            await liquidacionesService.aplicarCreditoInquilino(data.creditId, { liquidacionDestinoId: data.liquidacionDestinoId, monto: data.monto });
            toast.success('Saldo a favor aplicado correctamente');
            setCreditToApply(null);
            await loadLiquidation();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo aplicar el saldo a favor');
        }
    };

    const handleSaveOwnerPayment = async (payment: { monto: number; moneda: Moneda; fechaPago: string; metodoPago: string; tarjetaId?: number; cuentaBancariaId?: number; propietarioId: number; comprobante?: string; observaciones?: string; motivoAdelanto?: string }) => {
        if (!liquidacion) return false;
        try {
            await liquidacionesService.pagarPropietario(liquidacion.id, { ...payment, expectedVersion: liquidacion.version });
            toast.success('Pago a propietario registrado correctamente');
            setIsOwnerPaymentModalOpen(false);
            await loadLiquidation();
            return true;
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'Error al registrar el pago al propietario');
            if (error instanceof ApiError && error.status === 409) await loadLiquidation(false);
            return false;
        }
    };

    const handleReverseOwnerPayment = async (motivo: string) => {
        if (!liquidacion || !ownerPaymentToReverse) return;
        try {
            await liquidacionesService.anularPagoPropietario(liquidacion.id, ownerPaymentToReverse, motivo);
            toast.success('Pago al propietario anulado y saldo restituido');
            setOwnerPaymentToReverse(null);
            await loadLiquidation();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo anular el pago al propietario');
        }
    };

    const handleDelete = async () => {
        try {
            await liquidacionesService.delete(liquidationId);
            toast.success('Borrador eliminado');
            navigate('/liquidaciones');
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo eliminar el borrador');
        }
    };

    const handleReverseTenantPayment = async (motivo: string) => {
        if (!tenantPaymentToReverse) return;
        try {
            await pagosService.anular(tenantPaymentToReverse, motivo);
            toast.success('Cobro anulado y caja actualizada');
            setTenantPaymentToReverse(null);
            await loadLiquidation();
        } catch (error) {
            toast.error(error instanceof Error ? error.message : 'No se pudo anular el cobro');
        }
    };

    return {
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
        handleSavePayment, handleUpdateHonorarios, handleUpdateAlquiler, handleCreateAdjustment, handleApplyTenantCredit, handleSaveOwnerPayment, handleReverseOwnerPayment, handleReverseTenantPayment, handleDelete,
        goToList: () => state?.fromTimeline ? navigate(-1) : navigate('/liquidaciones')
    };
};
