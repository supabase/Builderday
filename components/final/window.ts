'use client';
import type { FinalWindow } from '@/lib/server/final-vote';

/* the vote is open until the winners are published */
export function useWindow(w: FinalWindow | null): { open: boolean; state: FinalWindow['state'] } {
  return { open: w?.state === 'open', state: w?.state ?? 'closed' };
}
