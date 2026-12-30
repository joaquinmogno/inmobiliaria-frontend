import { useEffect, type RefObject } from 'react';

// Mobile keyboards can resize only the visual viewport, leaving 100dvh unchanged.
export function useContractViewport(enabled: boolean, form: RefObject<HTMLFormElement | null>) {
    useEffect(() => {
        if (!enabled) return;
        const viewport = window.visualViewport;
        let frame = 0;
        let focusFrame = 0;
        let settled = 0;
        let followFocus = true;
        const reveal = () => {
            if (!followFocus) return;
            const field = document.activeElement;
            const container = form.current;
            if (!container || !field || !container.contains(field) || !field.matches('input, textarea, select, [aria-haspopup="listbox"]')) return;
            const rect = field.getBoundingClientRect();
            const bounds = container.getBoundingClientRect();
            if (!rect.height || !bounds.height) return;
            const margin = 12;
            if (rect.top < bounds.top + margin) container.scrollTop += rect.top - bounds.top - margin;
            else if (rect.bottom > bounds.bottom - margin) container.scrollTop += rect.bottom - bounds.bottom + margin;
        };
        const sync = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const panel = form.current?.closest<HTMLElement>('[data-contract-panel]');
                if (!panel) return;
                const height = viewport?.height ?? window.innerHeight;
                const bottom = Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0));
                panel.style.maxHeight = height + 'px';
                panel.style.marginBottom = bottom + 'px';
                panel.toggleAttribute('data-compact', height < 500 || bottom > 100);
                // The native keyboard can restore the old scroll position after
                // the viewport event. Recheck after the new panel has been laid out.
                cancelAnimationFrame(focusFrame);
                focusFrame = requestAnimationFrame(reveal);
                // Safari and Chrome may pan again when the keyboard finishes
                // animating without reporting a second viewport resize.
                window.clearTimeout(settled);
                settled = window.setTimeout(reveal, 300);
            });
        };
        const listeners = new AbortController();
        const { signal } = listeners;
        const follow = () => { followFocus = true; sync(); };
        // A wheel, drag or swipe takes precedence over keyboard corrections.
        const release = () => { followFocus = false; window.clearTimeout(settled); };
        const observer = new ResizeObserver(sync);
        if (form.current) observer.observe(form.current);
        sync();
        viewport?.addEventListener('resize', follow, { signal });
        viewport?.addEventListener('scroll', sync, { signal });
        window.addEventListener('resize', follow, { signal });
        document.addEventListener('focusin', follow, { signal });
        for (const event of ['wheel', 'pointerdown', 'touchmove']) {
            document.addEventListener(event, release, { capture: true, passive: true, signal });
        }
        return () => {
            cancelAnimationFrame(frame);
            cancelAnimationFrame(focusFrame);
            window.clearTimeout(settled);
            observer.disconnect();
            listeners.abort();
            const panel = form.current?.closest<HTMLElement>('[data-contract-panel]');
            panel?.style.removeProperty('max-height');
            panel?.style.removeProperty('margin-bottom');
            panel?.removeAttribute('data-compact');
        };
    }, [enabled, form]);
}
