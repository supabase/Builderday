/* visible.ts (client): whether the tab is hidden, kept in step with the page; false on the server's first paint. One
   listener for every caller. */
import { useSyncExternalStore } from 'react';

const subVis = (fn: () => void) => { document.addEventListener('visibilitychange', fn); return () => document.removeEventListener('visibilitychange', fn); };
export const useTabHidden = () => useSyncExternalStore(subVis, () => document.visibilityState === 'hidden', () => false);
