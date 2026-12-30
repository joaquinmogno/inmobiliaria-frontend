import { useState } from 'react';
import ConfirmationModal from './ConfirmationModal';

export default function CancelPendingSubmission({ busy, onConfirm }: { busy: boolean; onConfirm: () => Promise<void> }) {
    const [open, setOpen] = useState(false);
    return <>
        <button type="button" className="ui-button ui-button-secondary min-h-11" disabled={busy} onClick={() => setOpen(true)}>
            Cancelar envío pendiente
        </button>
        <ConfirmationModal isOpen={open} onClose={() => setOpen(false)} onConfirm={onConfirm}
            title="¿Cancelar el envío pendiente?" confirmText="Sí, cancelar envío" cancelText="Volver"
            message="Si el movimiento ya se registró, se conservará. Si aún no se registró, se bloquearán este envío y sus reintentos. Después podrás iniciar una operación nueva." />
    </>;
}
