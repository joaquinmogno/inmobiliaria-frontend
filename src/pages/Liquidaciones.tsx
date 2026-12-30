import ContextHelp from '../components/ContextHelp';
import PageHeader from '../components/PageHeader';
import { currentMonthInput } from '../utils/date';
import { useSearchParams } from 'react-router-dom';
import LiquidationHistory from '../features/liquidations/LiquidationHistory';
import MonthlyLiquidationWorkspace from '../features/liquidations/MonthlyLiquidationWorkspace';

export default function Liquidaciones() {
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view') === 'HISTORIAL' ? 'HISTORIAL' : 'MES';

  const selectView = (nextView: 'MES' | 'HISTORIAL') => {
    if (view === nextView) return;
    // Los estados de trabajo y los del historial son filtros distintos.
    const next = new URLSearchParams(searchParams);
    ['q', 'periodo', 'estado', 'page'].forEach(key => next.delete(key));
    if (nextView === 'HISTORIAL') next.set('view', nextView);
    else ['view', 'propiedadId', 'inquilinoId', 'propietarioId', 'moneda', 'vencidas', 'soloDeuda', 'pendientePropietario', 'adelantos', 'conCuotas'].forEach(key => next.delete(key));
    setSearchParams(next);
  };

  return <div className="ui-page">
    <PageHeader title="Liquidaciones" help={
      <ContextHelp label="Ayuda de los estados de liquidación">
        <p>Estados independientes: documento, cobro, pago al propietario y cierre administrativo. “Cobro y pago resueltos” no acredita cierre administrativo ni cierre de Caja.</p>
      </ContextHelp>
    } actions={
      <nav aria-label="Vistas de liquidaciones" className="ui-tabs">
        <button type="button" aria-current={view === 'MES' ? 'page' : undefined} onClick={() => selectView('MES')} className="ui-tab">Trabajo del mes</button>
        <button type="button" aria-current={view === 'HISTORIAL' ? 'page' : undefined} onClick={() => selectView('HISTORIAL')} className="ui-tab">Historial</button>
      </nav>
    } />

    {view === 'MES'
      ? <MonthlyLiquidationWorkspace key={searchParams.get('periodo') || currentMonthInput()} />
      : <LiquidationHistory />}
  </div>;
}
