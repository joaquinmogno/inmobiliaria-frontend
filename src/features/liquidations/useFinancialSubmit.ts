import { useRef, useState } from 'react';

// Lock synchronously, including two submits before React renders the button disabled.
export function useFinancialSubmit<T>(send: (data: T) => Promise<void>) {
    const sending = useRef(false);
    const [busy, setBusy] = useState(false);
    const submit = async (data: T) => {
        if (sending.current) return;
        sending.current = true;
        setBusy(true);
        try { await send(data); }
        finally { sending.current = false; setBusy(false); }
    };
    return { busy, submit };
}
