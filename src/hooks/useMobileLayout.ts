import { useSyncExternalStore } from 'react';

const mobile = window.matchMedia('(width < 640px)');
const subscribe = (notify: () => void) => {
    mobile.addEventListener('change', notify);
    return () => mobile.removeEventListener('change', notify);
};

export function useMobileLayout() {
    return useSyncExternalStore(subscribe, () => mobile.matches);
}
