import { useEffect, useMemo, useState } from 'react';
import { cajachicaService, type CajaChicaSummary } from '../services/cajachica.service';

export function useCashSummary(month: number, year: number) {
    const [revision, setRevision] = useState(0);
    const request = useMemo(() => ({ month, year, revision }), [month, year, revision]);
    const [result, setResult] = useState<{ request: typeof request; summary: CajaChicaSummary | null }>();

    useEffect(() => {
        let active = true;
        const period = request.year + '-' + String(request.month).padStart(2, '0');
        cajachicaService.getSummary(request.month, request.year).then(summary => {
            if (!active) return;
            setResult({ request, summary: summary.periodo && summary.periodo !== period ? null : summary });
        }).catch(() => {
            if (active) setResult({ request, summary: null });
        });
        return () => { active = false; };
    }, [request]);

    // Hide previous amounts on the very render that changes the period.
    const meta = result?.request === request ? result.summary : undefined;
    return { meta, summaryFailed: meta === null, refreshSummary: () => setRevision(value => value + 1) };
}
