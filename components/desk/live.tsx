'use client';
import Link from 'next/link';
/* /desk on the backend. The page renders with the first state already read on the server, so nothing waits for a
   second round trip. After that it reads /api/desk/state for the place and tab showing, every 10 seconds while the
   tab is visible; an answer that has not changed comes back as 304 and redraws nothing. A press updates the screen at
   once where the outcome is known (check in, undo) and reads again in the background. On top of that the desk listens on
   Realtime: a change to a place's guests, entries, votes, checks or clock sends a short message (desk_pulse in the
   database) and the desk reads again at once, so nobody reloads. While those messages arrive, the timed read slows to
   once every 30 seconds, as a net. Heavy parts (the vote flags, the
   log, the standings) come only with the tab that shows them; the last of each is kept while another tab is open. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DeskAct, DeskState } from '@/lib/event/desk';
import { Desk } from './desk';
import { DeskSignIn } from './sign-in';
import { Claim } from '@/components/account/account';
import './desk.css';
import '@/components/forms/forms.css';
import { at as withBase } from '@/lib/routes';
import * as supa from '@/components/forms/supabase';

const stateUrl = (event: string | null, city: string | null, tab: string | null) => {
  const q = new URLSearchParams();
  if (event) q.set('event', event);
  if (city) q.set('city', city);
  if (tab) q.set('tab', tab);
  return withBase('/api/desk/state') + (q.toString() ? '?' + q.toString() : '');
};

export type Load = { kind: 'loading' } | { kind: 'in'; why?: string } | { kind: 'no'; text: string; role?: boolean } | { kind: 'ok'; s: DeskState; etag?: string };

/* a new read keeps the heavy parts it did not carry from the last one, when both show the same event and place */
function merge(old: DeskState | null, s: DeskState): DeskState {
  if (!old || old.event !== s.event || old.city !== s.city) return s;
  const has = new Set(s.has), out = { ...s, has: Array.from(new Set([...s.has, ...old.has])) };
  if (!has.has('log')) { out.log = old.log; out.outbox = old.outbox; }
  if (!has.has('standings')) {
    out.finalists = old.finalists;
    out.overview = s.overview.map((p) => { const o = old.overview.find((x) => x.id === p.id); return o && p.entries == null ? { ...p, entries: o.entries, votes: o.votes, leader: o.leader } : p; });
  }
  if (!has.has('votes')) {
    const flags = new Map(old.entries.map((e) => [e.no, e.flags]));
    out.entries = s.entries.map((e) => { const f = flags.get(e.no); return f ? { ...e, flags: Array.from(new Set([...e.flags, ...f])) } : e; });
  }
  return out;
}

/* what a press changes on the screen before the server answers; the next read puts the truth back either way */
const NOW: Partial<Record<string, (s: DeskState, p: Record<string, unknown>) => DeskState>> = {
  'guest.in': (s, p) => ({ ...s, guests: s.guests.map((g) => (g.person === p.person ? { ...g, inRoom: Date.now() } : g)), counts: s.counts && { ...s.counts, inRoom: s.counts.inRoom + 1 } }),
  /* a slide moved (by its keys or dragged): the deck takes the new order at once; the read after the answer puts the
     desk's own order back if saving failed */
  'scene.move': (s, p) => {
    const ids = Array.isArray(p.order) ? (p.order as unknown[]).map(String) : [], at = new Map(ids.map((id, k) => [id, k]));
    return { ...s, scenes: s.scenes.slice().sort((a, b) => (at.get(a.id) ?? ids.length) - (at.get(b.id) ?? ids.length)) };
  },
  'guest.out': (s, p) => ({ ...s, guests: s.guests.map((g) => (g.person === p.person ? { ...g, inRoom: null } : g)), counts: s.counts && { ...s.counts, inRoom: Math.max(0, s.counts.inRoom - 1) } }),
};

/* at: the server's clock when it drew the page, so the first render here says the same "20 min ago" as its HTML (the
   browser's own clock takes over right after) */
export function DeskLive({ event: event0, city: city0, mail, tab, initial, drawnAt }: { event: string | null; city: string | null; mail: 'resend' | 'outbox'; tab?: string; initial?: Load; drawnAt?: number }) {
  const [load, setLoad] = useState<Load>(initial || { kind: 'loading' });
  const [now, setNow] = useState(() => drawnAt ?? Date.now());
  const at0 = initial?.kind === 'ok' ? { event: initial.s.event, city: initial.s.city } : { event: event0, city: city0 };
  const city = useRef(at0.city), event = useRef(at0.event);
  const tabNow = useRef<string | null>(tab || null);
  const last = useRef<DeskState | null>(initial?.kind === 'ok' ? initial.s : null);
  const etag = useRef<string | undefined>(initial?.kind === 'ok' ? initial.etag : undefined);

  /* each read is numbered; an answer that comes back after a newer read started (a poll that crossed a move to
     another place, or a press) is dropped, so the desk never jumps back to where it was. True when the desk now shows it. */
  const seq = useRef(0), shown = useRef<{ event: string | null; city: string | null }>(at0);
  const read = useCallback(async (opts?: { tab?: string; quiet?: boolean }): Promise<boolean> => {
    const my = ++seq.current;
    const t = opts?.tab ?? tabNow.current;
    try {
      const same = last.current && last.current.event === event.current && last.current.city === city.current && t === tabNow.current;
      const r = await fetch(stateUrl(event.current, city.current, t), { cache: 'no-store', headers: same && etag.current ? { 'if-none-match': etag.current } : {} });
      if (my !== seq.current) return true;
      if (r.status === 304) { setNow(Date.now()); return true; }
      const j = await r.json().catch(() => ({}));
      if (r.status === 401) { setLoad({ kind: 'in', why: /code from your email/.test(j.error || '') ? j.error : undefined }); return true; }
      if (r.status === 403) { setLoad({ kind: 'no', text: j.error || 'This email has no role on the desk.', role: true }); return true; }
      if (r.status === 503) { setLoad({ kind: 'no', text: 'The desk opens when this site has its backend.' }); return true; }
      if (!r.ok) { setLoad((l) => (l.kind === 'ok' ? l : { kind: 'no', text: j.error || 'The desk could not be read. Try again in a moment.' })); return false; }
      const s = merge(last.current, j as DeskState);
      last.current = s; if (t === tabNow.current) etag.current = r.headers.get('etag') || undefined;
      city.current = s.city; event.current = s.event;
      shown.current = { event: event.current, city: city.current };
      setLoad({ kind: 'ok', s }); setNow(Date.now());
      return true;
    } catch {
      if (my !== seq.current) return true;
      setLoad((l) => (l.kind === 'ok' ? l : { kind: 'no', text: 'The desk could not be reached. Check the connection.' }));
      return false;
    }
  }, []);

  /* without a first state from the server (the backend was not reachable then), read it now, after the first paint */
  const needFirst = !initial || initial.kind === 'loading';
  useEffect(() => { if (needFirst) void Promise.resolve().then(() => read()); }, [read, needFirst]);
  /* once the desk is up, the heavy parts of the other tabs are read once in the background, so opening one is instant */
  const warm = useRef(false);
  useEffect(() => {
    if (load.kind !== 'ok' || warm.current || !(load.s.can.admin || load.s.can.host)) return;
    warm.current = true;
    const id = window.setTimeout(() => {
      const my = seq.current;
      fetch(stateUrl(event.current, city.current, 'all'), { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j) => {
        if (!j || my !== seq.current) return;
        const s = merge(last.current, j as DeskState); last.current = s; setLoad({ kind: 'ok', s });
      }).catch(() => {});
    }, 1200);
    warmT.current = id;
  }, [load]);
  /* a later state must not cancel the one background read; only leaving the desk does */
  const warmT = useRef(0);
  useEffect(() => () => clearTimeout(warmT.current), []);
  /* the address says where the desk is, so a reload or a shared link opens the same place */
  const at = load.kind === 'ok' ? (load.s.event || '') + '|' + (load.s.city || '') : null;
  useEffect(() => {
    if (at == null) return;
    const [ev, city] = at.split('|'), u = new URL(location.href);
    if (ev) u.searchParams.set('event', ev); else u.searchParams.delete('event');
    if (city) u.searchParams.set('city', city); else u.searchParams.delete('city');
    if (u.href !== location.href) history.replaceState(history.state, '', u);
  }, [at]);
  /* Realtime: one channel per place showing (one place, or every place of the event on its overview). A burst of
     changes (a room voting) is read once: the first message waits 400 ms for the rest, then one read. */
  const [live, setLive] = useState({ on: false, blip: 0 });
  const liveOn = useRef(false);
  const places = load.kind === 'ok' ? (load.s.city ? [load.s.city] : load.s.event ? load.s.cities.map((x) => x.id) : []).join(',') : '';
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!places || !url || !anon) return;
    let gone = false, timer = 0, lastAt = 0;
    let stop = () => {};
    /* at most one read every three seconds however busy the room (a vote is a change from minute 60); a hidden tab
       reads when it shows again */
    const heard = () => {
      if (timer || document.visibilityState !== 'visible') return;
      const wait = Math.max(400, lastAt + 3000 - Date.now());
      timer = window.setTimeout(() => { timer = 0; lastAt = Date.now(); setLive((l) => ({ on: true, blip: l.blip + 1 })); etag.current = undefined; void read(); }, wait);
    };
    void import('@supabase/supabase-js').then(({ createClient }) => {
      if (gone) return;
      const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const joined = new Set<string>();
      const chans = places.split(',').map((id) => sb.channel('desk:' + id).on('broadcast', { event: 'change' }, heard).subscribe((st) => {
        if (st === 'SUBSCRIBED') joined.add(id); else joined.delete(id);
        const on = joined.size > 0; liveOn.current = on; setLive((l) => (l.on === on ? l : { ...l, on }));
      }));
      stop = () => { chans.forEach((ch) => void sb.removeChannel(ch)); };
    }).catch(() => {});
    return () => { gone = true; if (timer) clearTimeout(timer); stop(); liveOn.current = false; setLive((l) => ({ ...l, on: false })); };
  }, [places, read]);

  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') setNow(Date.now()); };
    /* every 10 seconds without Realtime, every 30 with it */
    let quiet = 0;
    const poll = () => { if (document.visibilityState !== 'visible') return; if (liveOn.current && ++quiet < 3) return; quiet = 0; read(); };
    /* the first tick right away: the first render counted from the server's clock */
    const t0 = setTimeout(tick, 0), a = setInterval(tick, 1000 * 15), b = setInterval(poll, 10000);
    const vis = () => { if (document.visibilityState === 'visible') read(); };
    document.addEventListener('visibilitychange', vis);
    return () => { clearTimeout(t0); clearInterval(a); clearInterval(b); document.removeEventListener('visibilitychange', vis); };
  }, [read]);

  const act: DeskAct = useCallback(async (action, p = {}) => {
    const early = NOW[action];
    if (early) { seq.current++; setLoad((l) => { if (l.kind !== 'ok') return l; const s = early(l.s, p); last.current = s; return { kind: 'ok', s }; }); }
    let r: Response, j: Record<string, unknown>;
    try {
      r = await fetch(withBase('/api/desk'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...p }) });
      j = await r.json().catch(() => ({ ok: false, error: 'That did not work. Try again.' }));
    } catch {
      if (early) read();
      return { ok: false, error: 'The desk could not be reached. Check the connection and try again.' };
    }
    if (r.status === 401) setLoad({ kind: 'in' });
    /* the rest of the screen catches up behind the answer; nothing waits for it */
    else if (action !== 'import.preview' && action !== 'luma.events') { etag.current = undefined; read(); }
    return r.ok ? { ...j, ok: true } : { ok: false, error: (j.error as string) || 'That did not work. Try again.' };
  }, [read]);

  /* a move that could not be read goes back to where the desk is, so the next poll does not try it again */
  const onGo = async (ev: string | null, id: string | null): Promise<boolean> => {
    event.current = ev; city.current = id; etag.current = undefined;
    const okay = await read();
    if (!okay) { event.current = shown.current.event; city.current = shown.current.city; }
    return okay;
  };
  /* another tab: shown at once from what is kept, its own heavy part read behind it */
  const onTab = useCallback((t: string) => {
    if (t === tabNow.current) return;
    tabNow.current = t; etag.current = undefined;
    read({ tab: t });
  }, [read]);
  const signOut = async () => { await fetch(withBase('/api/auth/out'), { method: 'POST' }).catch(() => null); await supa.signOutShared(); setLoad({ kind: 'in' }); };

  if (load.kind === 'loading') return <div className="dk"><main className="dk-in" aria-busy="true"><p className="dk-p">Opening the desk…</p></main></div>;
  if (load.kind === 'in') return <DeskSignIn mail={mail} why={load.why} onIn={() => { setLoad({ kind: 'loading' }); read(); }} />;
  if (load.kind === 'no') return (
    <div className="dk"><main className="dk-in"><div className="dk-in-card">
      <p className="dk-kicker">Desk</p>
      <div><h1 className="dk-h">The desk is not open to you</h1><p className="dk-p">{load.text}</p></div>
      {/* added under another email (a Gmail address, say) than this Supabase account's: the code moves the role here */}
      {load.role ? <Claim startOpen onDone={() => { setLoad({ kind: 'loading' }); read(); }} /> : null}
      {/* one way in: the Supabase account, with another email added to it by code (above), never a second sign-in */}
      <div className="dk-acts-row"><Link className="dk-t" href="/">Go to the site</Link></div>
    </div></main></div>
  );
  return <Desk s={load.s} act={act} now={now} onGo={onGo} onTab={onTab} onSignOut={signOut} tab={tab} live={live} />;
}
