import { useEffect, useMemo, useState } from 'react';
import { liquidacionesService, type MonthlyLiquidationPreparation } from '../../services/liquidaciones.service';

export function useMonthlyLiquidationWorkspace(period: string, q: string, estado: string, page: number) {
  const [revision, setRevision] = useState(0);
  const filters = useMemo(() => ({ q, estado, page, limit: 30 }), [q, estado, page]);
  const request = useMemo(() => ({ period, filters, revision }), [period, filters, revision]);
  const [result, setResult] = useState<{ request: typeof request; data: MonthlyLiquidationPreparation | null }>();

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      liquidacionesService.getPreparation(request.period + '-01', request.filters)
        .then(data => { if (active) setResult({ request, data }); })
        .catch(() => { if (active) setResult({ request, data: null }); });
    }, request.filters.q ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [request]);

  return {
    period,
    loading: result?.request !== request,
    preparation: result?.request.period === period ? result.data : null,
    load: () => setRevision(value => value + 1)
  };
}
