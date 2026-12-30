import NumericInput from '../../components/NumericInput';
import type { InputHTMLAttributes } from 'react';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
    value: string;
    onChange: (value: string) => void;
    onValidityChange?: (valid: boolean) => void;
}

export default function InternalAmountInput({ value, onChange, ...props }: Props) {
    return <NumericInput {...props} required min="0.01" amountLimit={999_999_999_999.99}
        autoComplete="off" placeholder="Ej.: 1.300.000,50" value={value} onEmpty={() => onChange('')}
        onChange={amount => onChange(Number.isInteger(amount) ? String(amount) : amount.toFixed(2))} />;
}
