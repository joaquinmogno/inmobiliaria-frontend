import { pendingFinancialRequest } from '../services/financial-retry';
import { formatCurrencyWithCents, type Moneda } from '../utils/currency';

export default function FinancialRetryNotice({ endpoint, scope, disabled, onRetry, moneda }: {
    endpoint: string; moneda?: Moneda; scope?: string; disabled: boolean; onRetry: (body: string) => void;
}) {
    const pending = pendingFinancialRequest(endpoint, scope);
    if (!pending || disabled) return null;
    const payment = JSON.parse(pending.body);
    const money = (value: number) => formatCurrencyWithCents(value, payment.moneda || moneda);
    const detail = payment.montoInquilino != null
        ? `Nota de ${payment.tipo === 'CREDITO' ? 'crédito' : 'débito'} · ${payment.concepto} · Inquilino ${money(payment.montoInquilino)} · Propietario ${money(payment.montoPropietario)}`
        : payment.partidas ? 'Imputación de alquiler' : money(payment.monto ?? payment.montoMensual * payment.meses);
    return <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
        <p>Hay un envío de {detail} sin respuesta confirmada. Verificá esa operación antes de registrar otra.</p>
        <p>Si todavía no se registró, se enviará de nuevo con los datos originales.</p>
        <button type="button" className="mt-2 min-h-11 font-semibold underline" onClick={() => onRetry(pending.body)}>Verificar envío pendiente</button>
    </div>;
}
