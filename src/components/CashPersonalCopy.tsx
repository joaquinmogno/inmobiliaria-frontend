import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DialogTitle } from '@headlessui/react';
import { DocumentDuplicateIcon } from '@heroicons/react/24/outline';
import { Modal, ModalBackdrop, ModalPanel } from './Modal';
import { useAuth } from '../context/AuthContext';
import { hasPermission } from '../utils/permissions';
import { formatCurrencyWithCents } from '../utils/currency';
import { formatDate } from '../utils/date';
import { cajachicaService, type MovimientoCaja, type PersonalMovementCopy } from '../services/cajachica.service';
import { toast } from 'react-hot-toast';

const destinations = [
    { value: 'TEODORO', label: 'Teodoro', view: 'teodoro.ver', create: 'teodoro.crear', path: '/teodoro' },
    { value: 'DANIEL', label: 'Daniel', view: 'daniel.ver', create: 'daniel.crear', path: '/daniel' }
] as const;

export default function CashPersonalCopy({ movement, copied }: {
    movement: MovimientoCaja; copied: (copy: PersonalMovementCopy) => void;
}) {
    const { user } = useAuth();
    const [destination, setDestination] = useState<'TEODORO' | 'DANIEL' | null>(null);
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const [error, setError] = useState('');
    const copies = movement.copiasPersonales || [];
    const eligible = !movement.anuladoEn && !movement.reversionDeId && !movement.reversion && !movement.transferenciaInternaId && Number(movement.monto) > 0;
    const available = destinations.filter(item => eligible && hasPermission(user, item.view) && hasPermission(user, item.create) && !copies.some(copy => copy.ambito === item.value));
    const visibleCopies = copies.filter(copy => hasPermission(user, destinations.find(item => item.value === copy.ambito)!.view));
    const selected = destinations.find(item => item.value === destination);
    const close = () => { if (!inFlight.current) { setDestination(null); setError(''); } };
    const submit = async () => {
        if (!destination || inFlight.current) return;
        inFlight.current = true; setBusy(true); setError('');
        try {
            const result = await cajachicaService.duplicar(movement.id, destination);
            copied(result.copia);
            toast.success(result.creada ? `Movimiento duplicado en ${selected?.label}` : `Ya existe una copia en ${selected?.label}${result.copia.anuladoEn ? ' (anulada)' : ''}`);
            setDestination(null);
        } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo duplicar el movimiento. Podés reintentar.'); }
        finally { inFlight.current = false; setBusy(false); }
    };
    if (!available.length && !visibleCopies.length) return null;
    return <div className="mt-2 flex flex-wrap justify-end gap-1 text-xs">
        {visibleCopies.map(copy => {
            const target = destinations.find(item => item.value === copy.ambito)!;
            const query = new URLSearchParams({ periodo: copy.fecha.slice(0, 7), q: copy.detalle, estado: 'TODOS' });
            return <Link key={copy.id} to={`${target.path}?${query}`} className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-1 font-semibold text-indigo-800 hover:bg-indigo-100">
                {copy.anuladoEn ? 'Copia anulada en' : 'Duplicado en'} {target.label} · #{copy.id}
            </Link>;
        })}
        {available.length > 0 && <button type="button" onClick={() => { setError(''); setDestination(available[0].value); }} className="ui-button ui-button-ghost gap-1 px-2 text-xs">
            <DocumentDuplicateIcon className="h-4 w-4" aria-hidden="true" /> Duplicar en…
        </button>}
        <Modal open={destination !== null} onClose={close} className="relative z-[100]">
            <ModalBackdrop className="fixed inset-0 bg-black/50" />
            <div className="fixed inset-0 flex items-center justify-center overflow-hidden p-4">
                <ModalPanel className="modal-scroll max-h-full w-full max-w-md rounded-xl bg-white p-5 text-left shadow-xl">
                    <DialogTitle className="text-lg font-bold text-gray-950">Duplicar movimiento</DialogTitle>
                    <p className="mt-2 text-sm text-gray-700">El original seguirá en Gestión financiera. La copia sumará sólo en la carpeta elegida, sin generar otro movimiento de caja.</p>
                    <div className="mt-4 rounded-lg border border-gray-200 bg-gray-50 p-3 text-sm text-gray-900">
                        <p className="break-words font-semibold">{movement.concepto}</p>
                        <p className="mt-1">{formatDate(movement.fecha)} · {movement.tipo === 'INGRESO' ? 'Ingreso' : 'Gasto'}</p>
                        <p className="mt-1 font-bold">{formatCurrencyWithCents(Number(movement.monto), movement.moneda)}</p>
                    </div>
                    <label className="mt-4 block text-sm font-semibold text-gray-800">Carpeta de destino
                        <select value={destination || ''} disabled={busy} onChange={event => setDestination(event.target.value as 'TEODORO' | 'DANIEL')} className="ui-field mt-1">
                            {available.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                        </select>
                    </label>
                    <p className="mt-3 text-xs text-gray-600">La copia conserva una referencia al original. Las ediciones y anulaciones posteriores se gestionan por separado; los comprobantes originales se consultan en Gestión financiera.</p>
                    {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}
                    <div className="mt-5 flex flex-wrap justify-end gap-2">
                        <button type="button" disabled={busy} onClick={close} className="ui-button ui-button-secondary">Cancelar</button>
                        <button type="button" disabled={busy || !selected} onClick={() => void submit()} className="ui-button ui-button-primary">{busy ? 'Duplicando…' : `Duplicar en ${selected?.label || ''}`}</button>
                    </div>
                </ModalPanel>
            </div>
        </Modal>
    </div>;
}
