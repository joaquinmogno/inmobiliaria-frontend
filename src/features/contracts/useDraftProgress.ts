import { useEffect, useEffectEvent, useState } from 'react';
import { useBlocker } from 'react-router-dom';

type Options = {
    ready: boolean;
    snapshot: string;
    pendingFiles: number;
    submitting: boolean;
    autosave?: () => Promise<void>;
    onClose: () => void;
};

const warning = 'Quedan cambios o archivos sin guardar. ¿Querés salir y perder lo pendiente?';

export function useDraftProgress({ ready, snapshot, pendingFiles, submitting, autosave, onClose }: Options) {
    const [saved, setSaved] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [failed, setFailed] = useState(false);
    const changed = ready && saved !== null && saved !== snapshot;
    const busy = submitting || saving;
    const dirty = ready && (changed || pendingFiles > 0 || busy);

    useEffect(() => {
        if (!ready) {
            setSaved(null);
            setFailed(false);
        } else if (saved === null) {
            setSaved(snapshot);
        }
    }, [ready, saved, snapshot]);

    const markSaved = () => {
        // Only mark the snapshot sent to the server. The user can keep typing during autosave.
        setSaved(snapshot);
        setFailed(false);
    };
    const persist = useEffectEvent(async () => {
        if (!autosave || !changed || busy || failed) return;
        setSaving(true);
        try {
            await autosave();
            markSaved();
        } catch {
            // A lost response may already have created a draft. Never retry on a timer.
            setFailed(true);
        } finally {
            setSaving(false);
        }
    });
    const automatic = Boolean(autosave);
    useEffect(() => {
        if (!automatic || !changed || busy || failed) return;
        const timer = window.setTimeout(() => void persist(), 3000);
        return () => window.clearTimeout(timer);
    }, [automatic, changed, busy, failed, snapshot]);

    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = true;
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    const blocker = useBlocker(({ currentLocation, nextLocation }) =>
        dirty && nextLocation.pathname !== '/login' && nextLocation.pathname !== currentLocation.pathname);
    useEffect(() => {
        if (blocker.state !== 'blocked') return;
        if (!busy && window.confirm(warning)) blocker.proceed();
        else blocker.reset();
    }, [blocker, busy]);

    const close = () => {
        if (!busy && (!dirty || window.confirm(warning))) onClose();
    };
    return { changed, saving, failed, busy, close, markSaved };
}
