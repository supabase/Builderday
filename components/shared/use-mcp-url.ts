'use client';
import { useSyncExternalStore } from 'react';
import { PUBLIC_MCP, publicMcp } from '@/lib/hackday-server';

/* the one public install line's address: set for the host, else this page's own origin once it runs in the browser */
const never = () => () => {};
export function useMcpUrl(): string { return useSyncExternalStore(never, () => publicMcp(location.origin), () => PUBLIC_MCP); }
