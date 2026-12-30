import { Dialog, Transition } from "@headlessui/react";
import { ExclamationTriangleIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Fragment, useEffect, useState } from "react";

interface ReversalModalProps {
    isOpen: boolean;
    action?: 'reopen' | 'merge' | 'reverse';
    title: string;
    description: string;
    onClose: () => void;
    onConfirm: (motivo: string) => Promise<void>;
}

export default function ReversalModal({ isOpen, action = 'reverse', title, description, onClose, onConfirm }: ReversalModalProps) {
    const reopen = action === 'reopen';
    const merge = action === 'merge';
    const [motivo, setMotivo] = useState("");
    const [error, setError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setMotivo("");
            setError("");
        }
    }, [isOpen]);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        const normalizedReason = motivo.trim();
        if (normalizedReason.length < 5) {
            setError("Ingresá un motivo de al menos 5 caracteres.");
            return;
        }

        setError("");
        setIsSubmitting(true);
        try {
            await onConfirm(normalizedReason);
            onClose();
        } catch (submissionError) {
            setError(submissionError instanceof Error ? submissionError.message : "No se pudo completar la operación.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Transition appear show={isOpen} as={Fragment}>
            <Dialog as="div" className="relative z-[70]" onClose={() => !isSubmitting && onClose()}>
                <Transition.Child as={Fragment} enter="ui-modal-enter-transition" enterFrom="opacity-0" enterTo="opacity-100" leave="ui-modal-leave-transition" leaveFrom="opacity-100" leaveTo="opacity-0">
                    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" />
                </Transition.Child>
                <div className="fixed inset-0 overflow-hidden">
                    <div className="flex h-full min-h-0 items-end justify-center sm:items-center sm:p-4">
                        <Transition.Child as={Fragment} enter="ui-modal-enter-transition" enterFrom="opacity-0 translate-y-1 sm:scale-[0.98]" enterTo="opacity-100 translate-y-0 sm:scale-100" leave="ui-modal-leave-transition" leaveFrom="opacity-100 translate-y-0 sm:scale-100" leaveTo="opacity-0 translate-y-1 sm:scale-[0.98]">
                            <Dialog.Panel className="modal-scroll max-h-full w-full max-w-md rounded-t-2xl bg-white p-6 text-left shadow-xl sm:rounded-2xl">
                                <div className="flex items-start gap-3">
                                    <div className="rounded-full bg-amber-100 p-2 text-amber-700">
                                        <ExclamationTriangleIcon className="h-6 w-6" aria-hidden="true" />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <Dialog.Title className="text-lg font-bold text-gray-900">{title}</Dialog.Title>
                                        <Dialog.Description className="mt-1 text-sm text-gray-600">{description}</Dialog.Description>
                                    </div>
                                    <button type="button" onClick={onClose} disabled={isSubmitting} className="flex min-h-11 min-w-11 items-center justify-center rounded-lg p-1 text-content-muted hover:bg-gray-100 disabled:opacity-50" aria-label="Cerrar">
                                        <XMarkIcon className="h-5 w-5" />
                                    </button>
                                </div>

                                <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                                    <div>
                                        <label htmlFor="reversal-reason" className="mb-1 block text-sm font-semibold text-gray-700">{merge ? 'Motivo de la fusión' : reopen ? 'Motivo de la reapertura' : 'Motivo de la anulación'} *</label>
                                        <textarea
                                            id="reversal-reason"
                                            rows={3}
                                            required
                                            minLength={5}
                                            maxLength={1000}
                                            autoFocus
                                            value={motivo}
                                            onChange={(event) => setMotivo(event.target.value)}
                                            placeholder={merge ? 'Ej. Dos fichas de la misma persona' : 'Ej. Se registró un importe incorrecto'}
                                            className="w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-200"
                                        />
                                        <p className="mt-1 text-xs text-content-muted">{merge ? 'El motivo se incluirá en la auditoría.' : reopen ? 'La cuenta volverá a admitir movimientos en ese período.' : 'La operación original no se borrará y se creará un asiento inverso.'}</p>
                                    </div>
                                    {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
                                    <div className="flex gap-3 border-t border-gray-100 pt-4">
                                        <button type="button" onClick={onClose} disabled={isSubmitting} className="min-h-[var(--ui-control-height)] flex-1 rounded-xl border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50">Cancelar</button>
                                        <button type="submit" disabled={isSubmitting || motivo.trim().length < 5} className="min-h-[var(--ui-control-height)] flex-1 rounded-xl bg-status-warning px-4 py-2 text-sm font-bold text-white hover:bg-status-warning-strong disabled:cursor-not-allowed disabled:opacity-50">
                                            {isSubmitting ? 'Procesando…' : merge ? 'Fusionar' : reopen ? 'Confirmar reapertura' : 'Anular y revertir'}
                                        </button>
                                    </div>
                                </form>
                            </Dialog.Panel>
                        </Transition.Child>
                    </div>
                </div>
            </Dialog>
        </Transition>
    );
}
