import type { Liquidacion } from '../services/liquidaciones.service';
import { getLiquidationContext } from '../features/liquidations/liquidation-detail.model';
import { formatCurrencyWithCents, type Moneda } from '../utils/currency';
import { formatMonthYear } from '../utils/date';

interface Props {
    liquidacion: Liquidacion;
    recipient?: string;
    isOwner?: boolean;
    cumulative?: boolean;
    currency: Moneda;
    balance: number;
}

export default function PaymentContext({ liquidacion, recipient, isOwner, cumulative, currency, balance }: Props) {
    const { address, owner, tenant, period } = getLiquidationContext(liquidacion);
    return <div aria-label="Datos de la operación" role="group" className="max-h-[26dvh] shrink-0 overflow-y-auto bg-indigo-50 px-4 py-2 text-sm text-indigo-950 [overflow-wrap:anywhere]">
        <p className="font-bold">{address}</p>
        <p>{isOwner ? 'Propietario' : 'Inquilino'} · {recipient || (isOwner ? owner : tenant)}</p>
        <p className="flex flex-wrap justify-between gap-x-2">
            <span>{cumulative && 'Hasta '}{formatMonthYear(period)}</span>
            <strong className="tabular-nums">Saldo {currency} {formatCurrencyWithCents(balance, currency)}</strong>
        </p>
    </div>;
}
