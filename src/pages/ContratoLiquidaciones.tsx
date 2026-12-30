import RentPrepaymentPanel from '../features/liquidations/RentPrepaymentPanel';
import LiquidationStates from '../features/liquidations/LiquidationStates';
import CurrencyAmounts from '../components/CurrencyAmounts';
import { getPeriodCurrencySummaries } from '../features/liquidations/liquidation-detail.model';
import { getStatusLabel } from '../utils/status';
import LoadingState from '../components/LoadingState';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import { liquidacionesService, type ContractLiquidationTimeline } from '../services/liquidaciones.service';
import { planesCuotasService, type CuotaPlan } from '../services/planes-cuotas.service';
import { formatCurrencyWithCents } from '../utils/currency';
import { formatDate, formatMonthYear, todayDateInput } from '../utils/date';
import { hasPermission } from '../utils/permissions';
import { useAuth } from '../context/AuthContext';
import LiquidationContractModal from '../components/LiquidationContractModal';

const labels: Record<string, string> = {
  PENDIENTE_LIQUIDAR: 'Pendiente de liquidar', BORRADOR: 'Borrador', PENDIENTE_COBRO: 'Pendiente de cobro',
  EN_MORA: 'En mora', PENDIENTE_PAGO_PROPIETARIO: 'Pendiente con propietario', FINALIZADA: 'Cobro y pago resueltos',
  REQUIERE_REVISION: 'Requiere revisión', OMITIDA: 'Omitida', ANULADA: 'Anulada'
};

export default function ContratoLiquidaciones() {
  const { contratoId: id } = useParams<{ contratoId: string }>();
  const navigate = useNavigate();
  const { state } = useLocation();
  const monthList = useRef<HTMLElement>(null);
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const canCreate = hasPermission(user, 'liquidaciones.crear');
  const canViewContracts = hasPermission(user, 'contratos.ver');
  const canRenew = hasPermission(user, 'contratos.crear');
  const [timeline, setTimeline] = useState<ContractLiquidationTimeline | null>(null);
  const [selected, setSelected] = useState('');
  const [available, setAvailable] = useState<CuotaPlan[]>([]);
  const [selectedQuotaIds, setSelectedQuotaIds] = useState<number[]>([]);
  const [reviewedOverdue, setReviewedOverdue] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [showContract, setShowContract] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    liquidacionesService.getContractTimeline(Number(id), searchParams.get('periodo') || undefined)
      .then(data => {
        if (!active) return;
        const requestedMonth = searchParams.get('periodo')?.slice(0, 7);
        const requested = data.periodos.find(row => row.periodo.slice(0, 7) === requestedMonth);
        setTimeline(data);
        setSelected(requested?.periodo ?? data.defaultPeriod);
      })
      .catch(error => toast.error(error instanceof Error ? error.message : 'No se pudo cargar la propiedad'))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, searchParams]);

  useEffect(() => {
    if (!selected || !timeline) return;
    const row = timeline.periodos.find(item => item.periodo === selected);
    if (row?.liquidacionId || row?.estado === 'OMITIDA' || row?.estado === 'ANULADA') { setAvailable([]); setSelectedQuotaIds([]); return; }
    let active = true;
    planesCuotasService.getPendientes(Number(id), selected.slice(0, 7) + '-01', true)
      .then(data => { if (active) { setAvailable(data); setSelectedQuotaIds(data.filter(cuota => cuota.correspondeAlPeriodo).map(cuota => cuota.id)); setReviewedOverdue(false); } })
      .catch(() => { if (active) setAvailable([]); });
    return () => { active = false; };
  }, [id, selected, timeline]);

  useLayoutEffect(() => {
    const list = monthList.current;
    const current = list?.querySelector('[aria-current="page"]');
    if (!list || !current) return;
    list.scrollTop += current.getBoundingClientRect().top - list.getBoundingClientRect().top
      - (list.clientHeight - current.clientHeight) / 2;
  }, [loading, selected]);

  const openDetail = (liquidationId: number) => navigate('/liquidaciones/' + liquidationId, { state: { fromTimeline: true } });
  const active = useMemo(() => timeline?.periodos.find(item => item.periodo === selected), [timeline, selected]);
  const earlier = useMemo(() => timeline?.periodos.filter(item => item.periodo < selected && item.liquidacionId).reverse() || [], [timeline, selected]);
  const toggleQuota = (idToToggle: number) => setSelectedQuotaIds(current => current.includes(idToToggle) ? current.filter(value => value !== idToToggle) : [...current, idToToggle]);
  const create = async () => {
    if (!timeline || !active) return;
    setWorking(true);
    try {
      const created = await liquidacionesService.create(timeline.contrato.id, active.periodo, undefined, undefined, selectedQuotaIds);
      openDetail(created.id);
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo crear el borrador'); }
    finally { setWorking(false); }
  };
  const reopen = async () => {
    if (!timeline || !active) return;
    setWorking(true);
    try {
      await liquidacionesService.reopenPreparation(timeline.contrato.id, active.periodo);
      const updated = await liquidacionesService.getContractTimeline(timeline.contrato.id, active.periodo);
      setTimeline(updated);
      setSelected(active.periodo);
      toast.success('El período volvió a estar disponible para revisión');
    } catch (error) { toast.error(error instanceof Error ? error.message : 'No se pudo reabrir el período'); }
    finally { setWorking(false); }
  };

  if (loading) return <LoadingState label="Cargando períodos…" />;
  if (!timeline) return <p className="p-8 text-center text-red-800">No se pudo abrir el contrato.</p>;
  const contract = timeline.contrato;
  const address = [contract.propiedad.direccion, contract.propiedad.piso && `Piso ${contract.propiedad.piso}`, contract.propiedad.departamento && `Depto. ${contract.propiedad.departamento}`].filter(Boolean).join(' · ');

  return <div className="ui-page">
    <button type="button" onClick={() => state?.fromMonth ? navigate(-1) : navigate('/liquidaciones' + (selected ? '?periodo=' + selected.slice(0, 7) : ''))} className="min-h-11 text-left text-sm font-bold text-indigo-700">← Liquidaciones</button>
    <header className="ui-panel p-4">
      <h1 className="ui-title">{address}</h1>
      <p className="mt-1 text-sm text-gray-700">{contract.inquilino?.nombreCompleto || 'Sin inquilino'} · Propietario: {contract.propietario?.nombreCompleto || 'Sin propietario'}</p>
      <p className="mt-2 text-xs text-gray-600">Contrato: {formatDate(contract.fechaInicio)} al {formatDate(contract.fechaFin)} · Próxima actualización: {contract.requiereActualizacion ? formatDate(contract.fechaProximaActualizacion) : 'No programada'}{contract.requiereActualizacion && ` · Frecuencia: ${contract.frecuenciaActualizacionMeses ? `cada ${contract.frecuenciaActualizacionMeses} meses` : 'pendiente de configurar'}`}</p>
      <p className="mt-1 text-xs text-gray-600">Cobro acordado: {contract.modalidadCobroInquilino || 'Sin acordar'}{contract.modalidadCobroInquilino === 'TRANSFERENCIA' ? ` (${contract.cuentaCobroAcordada ? `${contract.cuentaCobroAcordada.banco} · ${contract.cuentaCobroAcordada.nombre}` : 'cuenta no definida'})` : ''} · Pago al propietario acordado: {contract.modalidadPagoPropietario || 'Sin acordar'}{contract.modalidadPagoPropietario === 'TRANSFERENCIA' && contract.propietario?.aliasBancario ? ` (${contract.propietario.aliasBancario})` : ''}</p>
      {canViewContracts && <button type="button" onClick={() => setShowContract(true)} className="mt-3 rounded-lg border border-indigo-300 px-3 py-2 text-sm font-bold text-indigo-800">VER CONTRATO</button>}
      {canRenew && ['FINALIZADO', 'RESCINDIDO'].includes(contract.estado) && <button type="button" onClick={() => navigate('/contratos', { state: { renewContractId: contract.id } })} className="ml-2 mt-3 rounded-lg bg-violet-700 px-3 py-2 text-sm font-bold text-white">RENOVAR CONTRATO</button>}
      {canRenew && ['FINALIZADO', 'RESCINDIDO'].includes(contract.estado) && <button type="button" onClick={() => navigate('/contratos', { state: { openNewContractModal: true } })} className="ml-2 mt-3 rounded-lg border border-violet-300 px-3 py-2 text-sm font-bold text-violet-800">Nuevo contrato · otro inquilino</button>}
      {canRenew && ['FINALIZADO', 'RESCINDIDO'].includes(contract.estado) && !contract.fechaEntregaLlaves && <p className="mt-2 text-xs text-amber-800">Para alquilar a otra persona, registrá primero la entrega de llaves del contrato anterior. Una renovación del mismo inquilino conserva la ocupación.</p>}
    </header>

    <RentPrepaymentPanel contractId={contract.id} moneda={contract.moneda} montoMensual={Number(contract.montoAlquiler || 0)} periodo={selected} onChanged={async () => { setTimeline(await liquidacionesService.getContractTimeline(contract.id, selected)); }} />
    <div className="grid gap-5 lg:grid-cols-[minmax(12rem,15rem)_minmax(0,1fr)]">
      <nav ref={monthList} aria-label="Meses del contrato" className="max-h-[32dvh] sm:max-h-[55dvh] overflow-y-auto ui-panel p-2">
        <h2 className="px-3 py-2 text-sm font-semibold text-gray-800">Meses del contrato</h2>
        {timeline.periodos.map(row => <button type="button" key={row.periodo} onClick={() => setSelected(row.periodo)} aria-current={selected === row.periodo ? 'page' : undefined} className={`mb-1 flex min-h-11 w-full items-center justify-between gap-2 rounded-md p-2.5 text-left ${selected === row.periodo ? 'bg-indigo-600 text-white' : 'hover:bg-gray-50'}`}>
          <span className="font-bold capitalize">{formatMonthYear(row.periodo)}</span><span className="text-xs font-semibold">{labels[row.estado]}</span>
        </button>)}
      </nav>

      <div className="min-w-0 space-y-4">
        {active && <section className="ui-panel p-4">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-xl font-semibold capitalize text-gray-950">{formatMonthYear(active.periodo)}</h2><p className="mt-1 text-sm font-bold text-indigo-700">{labels[active.estado]}</p></div><span className="text-xs text-gray-600">Hoy: {formatDate(todayDateInput())}</span></div>
          <LiquidationStates ownerAccount={active.resumenMonedas?.some(item => (item.alquilerAnticipado || 0) > 0)} documentState={active.estadoLiquidacion} tenantState={active.estadoCobroInquilino} ownerState={active.estadoPagoPropietario} closedAt={active.fechaLiquidacion} closedById={active.cerradoPorId} className="mt-3" />
          {active.resumenMonedas?.some(item => (item.saldoACobrarPropietario || 0) > 0) && <p className="mt-3 rounded-lg bg-indigo-50 p-3 text-sm font-bold text-indigo-900">A cobrar al propietario: <CurrencyAmounts amounts={active.resumenMonedas.filter(item => (item.saldoACobrarPropietario || 0) > 0).map(item => ({ moneda: item.moneda, monto: item.saldoACobrarPropietario || 0 }))} /></p>}
          {active.observaciones?.length > 0 && <details className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm"><summary className="cursor-pointer font-bold text-gray-900">Observaciones del período ({active.observaciones.length})</summary><ul className="mt-2 list-inside list-disc space-y-1 text-gray-700">{active.observaciones.map((note, index) => <li key={`${index}-${note}`}>{note}</li>)}</ul></details>}
          {active.liquidacionId ? <>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs font-bold text-gray-600">Total liquidado</p><p className="font-semibold"><CurrencyAmounts amounts={getPeriodCurrencySummaries(active, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.netoACobrar }))} /></p></div>
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs font-bold text-gray-600">Cobrado al inquilino</p><p className="font-semibold"><CurrencyAmounts amounts={getPeriodCurrencySummaries(active, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.cobradoInquilino }))} /></p><p className="text-xs">Saldo <CurrencyAmounts amounts={getPeriodCurrencySummaries(active, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.saldoInquilino }))} /></p></div>
              <div className="rounded-xl bg-gray-50 p-3"><p className="text-xs font-bold text-gray-600">Pagado al propietario</p><p className="font-semibold"><CurrencyAmounts amounts={getPeriodCurrencySummaries(active, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.pagadoPropietario }))} /></p><p className="text-xs">Saldo <CurrencyAmounts amounts={getPeriodCurrencySummaries(active, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.saldoPropietario }))} /></p></div>
            </div>
            {(active.pagos.length > 0 || active.pagosPropietario.length > 0) && <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="border-t border-slate-100 py-3"><h3 className="text-sm font-semibold">Cobros del inquilino</h3>{active.pagos.length ? active.pagos.map((payment, index) => <p key={index} className="mt-1 text-sm text-gray-700">{formatDate(payment.fechaPago)} · {getStatusLabel(payment.metodoPago)} · <CurrencyAmounts amounts={[{ moneda: payment.moneda || contract.moneda, monto: Number(payment.monto) }]} /></p>) : <p className="mt-1 text-sm text-gray-600">Sin cobros</p>}</div><div className="border-t border-slate-100 py-3"><h3 className="text-sm font-semibold">Pagos al propietario</h3>{active.pagosPropietario.length ? active.pagosPropietario.map((payment, index) => <p key={index} className="mt-1 text-sm text-gray-700">{formatDate(payment.fechaPago)} · {payment.tarjetaDescripcion || getStatusLabel(payment.metodoPago)} · <CurrencyAmounts amounts={[{ moneda: payment.moneda || contract.moneda, monto: Number(payment.monto) }]} /></p>) : <p className="mt-1 text-sm text-gray-600">Sin pagos</p>}</div></div>}
            {active.cuotas.length > 0 && <div className="mt-4"><h3 className="text-sm font-semibold">Cuotas</h3>{active.cuotas.map(cuota => <p key={cuota.id} className="mt-1 text-sm text-gray-700">{cuota.concepto} · cuota {cuota.numeroCuota}/{cuota.cantidadCuotas} · {getStatusLabel(cuota.estado)} · saldo {formatCurrencyWithCents(cuota.saldo, contract.moneda)}</p>)}</div>}
            {active.ajustes.length > 0 && <div className="mt-4"><h3 className="text-sm font-semibold">Correcciones</h3>{active.ajustes.map(ajuste => <p key={ajuste.id} className="mt-1 text-sm text-gray-700">{ajuste.tipo} · {ajuste.concepto}: {ajuste.motivo}</p>)}</div>}
            <button type="button" onClick={() => openDetail(active.liquidacionId!)} className="ui-button ui-button-primary mt-5">Abrir liquidación y comprobantes</button>
          </> : active.estado === 'OMITIDA' ? <div className="mt-4"><p className="text-sm text-gray-700">Este período se omitió. Revisá el motivo antes de volver a prepararlo.</p>{canCreate && <button type="button" disabled={working} onClick={() => void reopen()} className="ui-button ui-button-secondary mt-3">Reabrir período</button>}</div> : active.estado === 'ANULADA' ? <p className="mt-4 text-sm text-gray-700">La liquidación de este período fue anulada. Abrí su historial para consultar el motivo y los comprobantes.</p> : <>
            <p className="mt-4 text-sm text-gray-700">Todavía no hay liquidación para este período.</p>
            {available.length > 0 && <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50 p-4"><h3 className="font-semibold text-blue-950">Cuotas y acuerdos disponibles</h3><p className="mt-1 text-xs text-blue-900">Las del mes se sugieren. Las anteriores y futuras requieren una decisión expresa.</p>
              {([['Del mes', available.filter(cuota => cuota.correspondeAlPeriodo)], ['Vencidas anteriores', available.filter(cuota => cuota.vencida)], ['Futuras por acuerdo', available.filter(cuota => !cuota.vencida && !cuota.correspondeAlPeriodo)]] as const).map(([title, cuotas]) => cuotas.length > 0 && <div key={title} className="mt-3"><h4 className="text-sm font-semibold text-blue-950">{title}</h4><div className="mt-2 space-y-2">{cuotas.map(cuota => <label key={cuota.id} className="flex gap-3 rounded-lg bg-white p-2 text-sm"><input type="checkbox" checked={selectedQuotaIds.includes(cuota.id)} onChange={() => toggleQuota(cuota.id)} className="mt-0.5 h-5 w-5" /><span><strong>{cuota.plan?.concepto || 'Acuerdo'} · cuota {cuota.numeroCuota}/{cuota.plan?._count?.cuotas || '?'}</strong><br />{formatCurrencyWithCents(Number(cuota.monto), contract.moneda)} · {formatMonthYear(cuota.fechaVencimiento)}</span></label>)}</div></div>)}
              {available.some(cuota => cuota.vencida) && <label className="mt-4 flex items-center gap-2 text-sm font-bold text-blue-950"><input type="checkbox" checked={reviewedOverdue} onChange={event => setReviewedOverdue(event.target.checked)} className="h-5 w-5" />Revisé las cuotas vencidas y decidí cuáles incluir</label>}
            </div>}
            {contract.fechaEntregaLlaves && active.periodo.slice(0, 7) === contract.fechaEntregaLlaves.slice(0, 7) && <p className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Mes de entrega de llaves: después de crear el borrador, cargá manualmente el alquiler correspondiente a los días hasta la entrega. El sistema no prorratea automáticamente.</p>}
            {canCreate && <button type="button" disabled={working || active.estado === 'REQUIERE_REVISION' || !(['ACTIVO', 'EN_CIERRE', 'FINALIZADO'].includes(contract.estado) && (contract.estado === 'ACTIVO' || Boolean(contract.fechaEntregaLlaves))) || (available.some(cuota => cuota.vencida) && !reviewedOverdue)} onClick={() => void create()} className="ui-button ui-button-primary mt-5 disabled:opacity-50">{working ? 'Creando…' : 'Crear liquidación'}</button>}
          </>}
        </section>}

        <section className="ui-panel p-4"><h2 className="font-semibold text-gray-950">Meses anteriores</h2>{earlier.length ? <div className="mt-3 space-y-2">{earlier.map(row => <button key={row.periodo} type="button" onClick={() => setSelected(row.periodo)} className="flex w-full flex-wrap justify-between gap-2 rounded-lg border border-gray-200 p-3 text-left text-sm hover:bg-gray-50"><span className="font-bold capitalize">{formatMonthYear(row.periodo)} · {labels[row.estado]}</span><span>Cobrado <CurrencyAmounts amounts={getPeriodCurrencySummaries(row, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.cobradoInquilino }))} />Saldo <CurrencyAmounts amounts={getPeriodCurrencySummaries(row, contract.moneda).map(summary => ({ moneda: summary.moneda, monto: summary.saldoInquilino }))} />{row.ajustes.length} ajuste(s)</span></button>)}</div> : <p className="mt-3 text-sm text-gray-600">No hay liquidaciones anteriores de este contrato.</p>}</section>
      </div>
    </div>
    <LiquidationContractModal contractId={showContract ? contract.id : null} onClose={() => setShowContract(false)} />
  </div>;
}
