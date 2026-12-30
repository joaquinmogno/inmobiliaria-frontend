import { useRef, useState } from 'react';
import { ApiError } from '../../services/api';
import { contractsService, type ContractDraft } from '../../services/contracts.service';

type Write = {
    key: string;
    datos: ContractDraft['datos'];
    target?: { id: number; version: number };
};

export function useDraftWriter(userId: number | undefined, remember: (saved: ContractDraft) => void) {
    const storage = 'pc-draft-write:' + userId;
    const [pending, setPending] = useState<Write | null>(() => {
        try { return JSON.parse(sessionStorage.getItem(storage) || 'null'); }
        catch { return null; }
    });
    const [recovering, setRecovering] = useState(false);
    const active = useRef(false);
    // A lost POST may have been edited or converted on a second device. Never
    // let another click on the same form start a new draft in that case.
    const [conflict, setConflict] = useState(false);

    const clear = () => {
        sessionStorage.removeItem(storage);
        setPending(null);
    };
    const send = async (write: Write, fromForm = true) => {
        // Persist the exact request before sending. Files are uploaded separately.
        try { sessionStorage.setItem(storage, JSON.stringify(write)); }
        catch { throw new Error('No se pudo proteger el guardado. Habilitá el almacenamiento de la pestaña y verificá el espacio disponible.'); }
        setPending(write);
        const { target, datos, key } = write;
        try {
            const saved = target
                ? await contractsService.updateDraft(target.id, datos, target.version, key)
                : await contractsService.createDraft(datos, key);
            if (!Number.isSafeInteger(saved?.id) || saved.id <= 0 || !Number.isSafeInteger(saved.version)
                || saved.version < 1 || (target && saved.id !== target.id)) {
                throw new Error('No se pudo confirmar la versión guardada. Volvé a intentarlo.');
            }
            remember(saved);
            clear();
            return saved;
        } catch (error) {
            if (error instanceof ApiError) {
                const stale = error.code === 'DRAFT_CHANGED' || error.code === 'DRAFT_NOT_FOUND';
                if (fromForm && !target && stale) setConflict(true);
                if (stale || [400, 422].includes(error.status)) clear();
            }
            throw error;
        }
    };

    async function save(datos: Write['datos'], draft: ContractDraft | null) {
        if (conflict) throw new Error('El borrador cambió o ya se usó. Copiá los cambios y volvé a abrirlo desde Borradores.');
        if (active.current) throw new Error('Esperá a que termine el guardado del borrador.');
        active.current = true;
        try {
            if (pending) {
                if (pending.target?.id !== draft?.id) throw new Error('Primero recuperá el guardado pendiente.');
                // Recover the ID/version that was actually written. Only then apply newer typing.
                draft = await send(pending);
                if (JSON.stringify(pending.datos) === JSON.stringify(datos)) return draft;
            }
            return await send({ datos, key: crypto.randomUUID(), target: draft ? { id: draft.id, version: draft.version } : undefined });
        } finally { active.current = false; }
    }

    async function recover() {
        if (!pending || active.current) return;
        active.current = true;
        setRecovering(true);
        try { return await send(pending, false); }
        finally { active.current = false; setRecovering(false); }
    }
    return { save, pending, recover, recovering, conflict, clearConflict: () => setConflict(false) };
}
