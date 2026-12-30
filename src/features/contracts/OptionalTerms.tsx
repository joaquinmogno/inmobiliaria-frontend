import type { ReactNode } from 'react';
import { useMobileLayout } from '../../hooks/useMobileLayout';

export default function OptionalTerms({ title, summary, children }: {
    title: string; summary: string; children: ReactNode;
}) {
    const mobile = useMobileLayout();
    if (!mobile) return <>{children}</>;
    return <details className="rounded-xl border border-slate-200 bg-white">
        <summary className="min-h-11 cursor-pointer px-3 py-2 text-sm font-semibold text-indigo-900">
            {title}
            <span className="block break-words text-xs font-normal text-slate-600">{summary}</span>
        </summary>
        <div className="p-2 pt-0">{children}</div>
    </details>;
}
