'use client';
/* supabase.ts (browser): the supabase.com login this page shares with supabase.com and its dashboard.
   On supabase.com (lib/signin.ts, SIGNIN_HOSTS) it runs the same auth client as Supabase's own pages: the same auth
   server, storage key and lock, so a token refresh here and one in a dashboard tab never collide. It only reads the
   session and, at Sign out here, ends it in this browser (signOutShared); signing in happens on supabase.com. Elsewhere
   there is no shared login: a dev server or a preview with the stand-in (STAND_IN) runs the same client against the
   stand-in project, signed in on our own page (/dev/sign-in), and Sign out ends that login instead; a dev server with
   only the typed stand-in (FAKE_SUPABASE) keeps a pretend email. */
import { useSyncExternalStore } from 'react';
import { AuthClient, navigatorLock, type AuthChangeEvent } from '@supabase/supabase-js';
import { RUN } from '@/lib/day-data';
import { FAKE_PREFIX, FAKE_SUPABASE, PLATFORM, SIGNIN_HOSTS, SIGNIN_RETURN, STAND_IN, returnTo } from '@/lib/signin';
import { BASE, at, unbase } from '@/lib/routes';

export type Account = { email: string; token: string };
export type Mode = 'shared' | 'fake' | 'away';

/* where this page is: on supabase.com, on a dev server with the stand-in, or somewhere the login cannot reach */
export function mode(): Mode {
  if (typeof window === 'undefined') return 'away';
  if (SIGNIN_HOSTS.indexOf(location.hostname.toLowerCase()) >= 0) return 'shared';
  /* the stand-in behaves as supabase.com does: the same client, buttons and follow, another auth server */
  if (STAND_IN) return 'shared';
  return FAKE_SUPABASE ? 'fake' : 'away';
}
/* on a stand-in host (not supabase.com): its own auth server, key and sign-in page */
const standIn = () => !!STAND_IN && typeof window !== 'undefined' && SIGNIN_HOSTS.indexOf(location.hostname.toLowerCase()) < 0;
const STAND_IN_KEY = 'hackday.stand-in.auth.token';
const storageKey = () => (standIn() ? STAND_IN_KEY : PLATFORM.key);

type Client = InstanceType<typeof AuthClient>;
let client: Client | null = null;
function auth(): Client {
  if (client) return client;
  let storage: Storage | undefined;
  try { storage = window.localStorage; } catch { storage = undefined; }
  client = new AuthClient({
    url: standIn() ? STAND_IN!.auth : PLATFORM.auth, storageKey: storageKey(), detectSessionInUrl: false, autoRefreshToken: true, persistSession: true,
    ...(standIn() ? { headers: { apikey: STAND_IN!.key } } : {}),
    /* the dashboard's lock only on supabase.com, where a dashboard tab may refresh the same login; the stand-in has none */
    lock: !standIn() && typeof navigator !== 'undefined' && navigator.locks ? navigatorLock : undefined,
    ...(storage ? { storage, userStorage: storage } : {}),
  });
  return client;
}

/* the stand-in's sign-in page (app/dev/sign-in): sign in or make an account on the stand-in project, with the same
   client, so the page finds the session where it looks for supabase.com's */
export async function standInSignIn(kind: 'in' | 'up', email: string, password: string): Promise<string | null> {
  const a = auth();
  const r = kind === 'up' ? await a.signUp({ email, password }) : await a.signInWithPassword({ email, password });
  if (r.error) return r.error.message;
  if (!r.data.session) return 'Check your inbox to confirm the account, then sign in.';
  return null;
}
export const standInOn = () => standIn();

/* the stand-in keeps its pretend account apart from the real key */
const FAKE_KEY = 'hackday:v1:fake-supabase';
const FAKE_EVENT = 'hackday-fake-supabase';
function fakeRead(): string | null { try { const v = localStorage.getItem(FAKE_KEY); return v ? String(JSON.parse(v)) : null; } catch { return null; } }
export function fakeSignIn(email: string) { try { localStorage.setItem(FAKE_KEY, JSON.stringify(email.trim().toLowerCase())); } catch { /* storage blocked */ } window.dispatchEvent(new Event(FAKE_EVENT)); }

/* the account signed in on supabase.com right now, or null */
export async function current(): Promise<Account | null> {
  const m = mode();
  if (m === 'fake') { const e = fakeRead(); return e ? { email: e, token: FAKE_PREFIX + e } : null; }
  if (m !== 'shared') return null;
  try {
    const { data } = await auth().getSession();
    const s = data.session, email = s?.user?.email;
    return s?.access_token && email ? { email: email.toLowerCase(), token: s.access_token } : null;
  } catch { return null; }
}

/* Sign out here signs this browser out of supabase.com too (owner, 2026-12-07), so the next Sign in can be another
   account. Only this browser's session ends (scope local): other devices stay signed in. The client drops the stored
   session before it asks the server, so a failed request still signs out here; the keys are cleared by hand if not. */
export async function signOutShared(): Promise<void> {
  const m = mode();
  if (m === 'fake') { try { localStorage.removeItem(FAKE_KEY); } catch { /* storage blocked */ } window.dispatchEvent(new Event(FAKE_EVENT)); return; }
  if (m !== 'shared') return;
  try { await auth().signOut({ scope: 'local' }); } catch { /* checked below */ }
  /* the keys of whichever login this page follows: supabase.com's, or the stand-in's on a preview */
  if (await current()) { try { localStorage.removeItem(storageKey()); localStorage.removeItem(storageKey() + '-user'); } catch { /* storage blocked */ } }
}

/* calls fn when the login changes here or in another tab (a sign-in on supabase.com, a sign-out there) */
export function watch(fn: () => void): () => void {
  const m = mode();
  if (m === 'away') return () => {};
  let t = 0;
  const later = () => { window.clearTimeout(t); t = window.setTimeout(fn, 50); };
  if (m === 'fake') {
    const onStore = (e: StorageEvent) => { if (e.key === FAKE_KEY) later(); };
    window.addEventListener(FAKE_EVENT, later); window.addEventListener('storage', onStore);
    return () => { window.removeEventListener(FAKE_EVENT, later); window.removeEventListener('storage', onStore); };
  }
  /* the auth client hears the dashboard's tabs on its broadcast channel; the storage event catches the rest. The
     callback must not call the client itself (it holds the lock), so it only schedules fn. */
  const { data } = auth().onAuthStateChange((ev: AuthChangeEvent) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'TOKEN_REFRESHED' || ev === 'USER_UPDATED') later(); });
  const onStore = (e: StorageEvent) => { if (e.key === storageKey() || e.key === storageKey() + '-user') later(); };
  window.addEventListener('storage', onStore);
  return () => { data.subscription.unsubscribe(); window.removeEventListener('storage', onStore); };
}

/* supabase.com's own sign-in or sign-up, in a new tab: it cannot send people back here, so this page waits for the
   login to appear (watch) and carries on by itself */
export function openSupabase(kind: 'in' | 'up'): 'left' | 'tab' {
  /* the stand-in's page is ours: same tab, and back to exactly this page */
  if (standIn()) {
    try { sessionStorage.setItem(LEFT_KEY, String(Date.now())); } catch { /* storage blocked */ }
    location.assign(at('/dev/sign-in') + '?kind=' + kind + '&returnTo=' + encodeURIComponent(unbase(location.pathname) + location.search));
    return 'left';
  }
  if (SIGNIN_RETURN && (mode() === 'shared' || mode() === 'fake')) {
    /* same tab: supabase.com sends the person back to this page (lib/signin.ts, returnTo); the mark lets the page
       sign in as soon as it loads again */
    const rt = returnTo(BASE, unbase(location.pathname), location.search, signinTest());
    const page = mode() === 'fake' ? at('/dev/sign-in') + '?kind=' + kind + '&' : (kind === 'up' ? PLATFORM.signUp : PLATFORM.signIn) + '?';
    try { sessionStorage.setItem(LEFT_KEY, String(Date.now())); } catch { /* storage blocked: the page still follows the login when sign-in is on */ }
    location.assign(page + 'returnTo=' + encodeURIComponent(rt));
    return 'left';
  }
  window.open(kind === 'up' ? PLATFORM.signUp : PLATFORM.signIn, '_blank', 'noopener');
  return 'tab';
}

/* set on leaving for supabase.com's sign-in; read once when the page loads again (within ten minutes) */
const LEFT_KEY = 'hackday:v1:left-to-sign-in';
export function cameBack(): boolean {
  try {
    const v = sessionStorage.getItem(LEFT_KEY); if (!v) return false;
    sessionStorage.removeItem(LEFT_KEY);
    return Date.now() - Number(v) < 600000;
  } catch { return false; }
}

/* ?signin=1: signing in on for whoever adds it, for this tab, while it is off for everyone else */
const TEST_KEY = 'hackday:v1:signin-test';
function signinTest(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (new URLSearchParams(location.search).get('signin') === '1') { sessionStorage.setItem(TEST_KEY, '1'); return true; }
    return sessionStorage.getItem(TEST_KEY) === '1';
  } catch { return false; }
}
const never = () => () => {};
/* signing in on this page: the saved switch, or the test switch (read after hydration, so the first paint is the same) */
export function useSigninOn(saved: 'on' | 'off' | string): boolean {
  const test = useSyncExternalStore(never, signinTest, () => false);
  return saved === 'on' || test || !!RUN;   /* a run-through always signs people in */
}
