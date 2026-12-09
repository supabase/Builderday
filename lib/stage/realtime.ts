/* The Realtime driver: the real wall and remote, joined through Supabase. The browser
   follows the city's `stage` and `scenes` rows on one channel, `stage:<city>`; presence on the same channel counts
   the walls, so the remote can say "Screen connected". Presses never write a table from the browser: they go to the
   server action (send), which checks the host and writes the row, and the change comes back to every screen.
   The city's clock is on `cities`, which the channel does not carry: it is read again (refresh) whenever the stage
   row changes, when the channel joins, and every ten seconds. The clock on the screens is the server's: the offset
   is measured on each refresh. While the channel is down the link says so and every key is off. */

import { createBrowserClient } from '@supabase/ssr';
import { BASE } from '@/lib/routes';
import { RUN } from '@/lib/day-data';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { act, askOf } from './act';
import { signer, verify } from './press-client';
import type { StageDriver, SendResult } from './driver';
import { deckFrom, stageFrom } from './rows';
import type { CityLive, Link, SceneRow, Seen, StageAction, StageRow, StageSnap } from './types';

type Start = { deck: SceneRow[]; row: StageRow; city: CityLive };
export type RealtimeOpts = {
  url: string; anon: string; start: Start; can: StageSnap['can']; talkMin: number;
  send: (a: StageAction, seen?: Seen) => Promise<{ ok: true; row: StageRow; city: CityLive } | { ok: false; why: string }>;
  refresh: () => Promise<{ city: CityLive; at: number } | null>;
};
/* no notes: the public cannot read them; the remote keeps the ones its page came with */
const SCENE_COLS = 'id, city, position, kind, title, data, hidden';
/* the presses that move only the wall (never the clock), shown before the server has saved them */
const FAST = new Set<StageAction['t']>(['next', 'back', 'jump', 'blank', 'qr', 'chart', 'view', 'show', 'live', 'pick']);

export function createRealtimeDriver(o: RealtimeOpts): StageDriver {
  const id = o.start.city.id, me = Math.random().toString(36).slice(2);
  let snap: StageSnap = { ...o.start, link: 'connecting', screens: 0, can: o.can };
  let offset = 0, walls = 0, closing = false, tracked = false, poll = 0, ending = 0, busy = false;
  /* presses shown here before the server has saved them, and when this screen last moved the wall itself. While a
     press is on its way, a row from the server (its answer to an earlier press, Realtime's echo of one, the
     ten-second read) is older than what the wall shows, so it is not drawn: that was the wall jumping back a slide
     when Next was pressed twice quickly. A row stamped before the one on the wall is never drawn either. */
  let inflight = 0, movedAt = 0;
  /* quick taps: a Next or Back queued behind another is not sent on its own. Only the last of a run is sent, as one
     press to where they all end (`to`), from where the server last saved the wall. Next.js runs a page's server
     actions one after another, so ten taps sent one by one took ten round trips to save, and a wall reloaded in
     between (or a second remote) showed a slide long gone */
  let lastMove = 0, moves = 0, saved: { scene: string | null; step: number } | null = null, skipped = false;
  /* the clock again after a change of the row: once the presses on their way are saved (their answers carry the
     clock), and never as a server action between two presses */
  let cityT: ReturnType<typeof setTimeout> | undefined;
  /* a saved row that disagrees with a press drawn in the last moments is the save of an earlier tap: drawing it would
     take the wall back a slide and then on again. It is read again once the taps have stopped, and drawn then if the
     server still says so (a press it refused) */
  let holdT: ReturnType<typeof setTimeout> | undefined;
  const rowLive = (r: StageRow) => {
    const since = Date.now() - movedAt;
    if (since < 2500 && (r.scene !== snap.row.scene || r.step !== snap.row.step)) {
      clearTimeout(holdT); holdT = setTimeout(() => { void pullRow(); }, 3100 - since); return;
    }
    rowIn(r);
  };
  const cityLater = () => { clearTimeout(cityT); cityT = setTimeout(() => { if (inflight > 0 || busy) cityLater(); else void pullCity(); }, 300); };
  const rowIn = (r: StageRow, catchUp = false) => {
    if (inflight > 0) return;
    const cur = snap.row;
    if (r.updated_at < cur.updated_at && !(catchUp && Date.now() - movedAt > 3000)) return;
    if (r.updated_at === cur.updated_at && r.scene === cur.scene && r.step === cur.step && r.blank === cur.blank && r.chart_on === cur.chart_on && JSON.stringify(r.timer) === JSON.stringify(cur.timer)) return;
    set({ row: r });
  };
  /* the same times read again keep the same object, so the wall does not work its numbers out again for nothing */
  const cityIn = (c: CityLive) => { if (JSON.stringify(c) !== JSON.stringify(snap.city)) set({ city: c }); };
  let queue: Promise<SendResult> = Promise.resolve({ ok: true });
  let sb: SupabaseClient | null = null, ch: RealtimeChannel | null = null;
  const subs = new Set<() => void>();
  const heard = new Map<string, Set<(p: Record<string, unknown>) => void>>();
  const set = (s: Partial<StageSnap>) => { snap = { ...snap, ...s }; subs.forEach((f) => f()); };
  const link = (l: Link) => { if (snap.link !== l) set({ link: l }); };

  const pullCity = async () => {
    try {
      const t0 = Date.now(), r = await o.refresh(), t1 = Date.now();
      if (!r) return;
      offset = r.at - (t0 + t1) / 2;
      cityIn(r.city);
    } catch { /* the next change or the half-minute read tries again */ }
  };
  const pullDeck = async () => {
    if (!sb) return;
    const { data, error } = await sb.from('scenes').select(SCENE_COLS).eq('city', id).order('position');
    if (!error && data) {
      const notes = new Map(snap.deck.map((x) => [x.id, x.notes]));
      set({ deck: deckFrom(data).map((x) => ({ ...x, notes: notes.get(x.id) || '' })) });
    }
  };
  /* the server's row, whatever the wall shows now (a press it refused, or a lost answer) */
  const resync = () => { if (inflight) return; snap = { ...snap, row: { ...snap.row, updated_at: 0 } }; void pullRow(); };
  const pullRow = async () => {
    if (!sb) return;
    const { data, error } = await sb.from('stage').select('*').eq('city', id).maybeSingle();
    if (!error && data) rowIn(stageFrom(data), true);
  };
  const track = () => { if (ch && walls > 0 && !tracked && snap.link === 'live') { tracked = true; void ch.track({ screen: true }); } };

  /* the channel. A page that was frozen or hidden (a background tab, a laptop lid, a lost network) can come back
     with its channel dead and its presence gone; so whenever the page shows again, comes back online or resumes,
     and every ten seconds while it runs, a channel that is not joined is made again, the row, deck and times are
     read again, and a wall announces itself again. The remote then never says "no screen" about a wall that is up,
     and a wall never sits on an old scene. */
  let made = 0, sick = 0;
  const make = () => {
    if (!sb) return;
    const mine = ++made;
    const c = sb.channel('stage:' + id, { config: { presence: { key: me } } });
    c.on('postgres_changes', { event: '*', schema: 'public', table: 'stage', filter: 'city=eq.' + id }, (p) => {
      const n = p.new as Record<string, unknown> | undefined;
      if (n && n.city === id) rowLive(stageFrom(n));
      cityLater();
    });
    c.on('postgres_changes', { event: '*', schema: 'public', table: 'scenes', filter: 'city=eq.' + id }, () => { void pullDeck(); });
    /* a press straight from a host's remote (press-client.ts): shown here at once, as the server will save it */
    c.on('broadcast', { event: 'stage-press' }, (m) => {
      void verify(id, m.payload, Date.now()).then((x) => {
        const a = x?.a as StageAction | undefined, seenAt = x?.seen as { scene?: string; step?: number } | undefined;
        if (!a || !FAST.has(a.t) || !seenAt || seenAt.scene !== snap.row.scene || seenAt.step !== snap.row.step) return;
        const r = act(snap.deck, snap.row, snap.city, a, Date.now() + offset, null, o.talkMin);
        if (r && !r.city) { movedAt = Date.now(); set({ row: r.row }); }
      });
    });
    c.on('broadcast', { event: '*' }, (m) => {
      const fns = heard.get(String(m.event));
      if (fns) for (const f of fns) f((m.payload ?? {}) as Record<string, unknown>);
    });
    c.on('presence', { event: 'sync' }, () => {
      const st = c.presenceState() as Record<string, { screen?: boolean }[]>;
      set({ screens: Object.values(st).filter((m) => m.some((x) => x.screen)).length });
    });
    c.subscribe((status) => {
      if (closing || mine !== made) return;
      if (status === 'SUBSCRIBED') {
        sick = 0; tracked = false; link('live'); track();
        /* catch up on whatever changed while the channel was down */
        void pullRow(); void pullDeck(); void pullCity();
      } else link('reconnecting');
    });
    ch = c;
  };
  const remake = async () => {
    const old = ch; ch = null; tracked = false; link('reconnecting');
    if (!sb) return;
    /* the old channel goes at once: a leave is sent if the socket can still carry it, but nothing waits for it */
    if (old) { old.unsubscribe().catch(() => {}); old.teardown(); sb.realtime.channels = sb.realtime.channels.filter((x) => x !== old); }
    /* the socket itself may be dead after a freeze: close it (a second at most); the new join opens a fresh one */
    await Promise.race([sb.realtime.disconnect().catch(() => {}), new Promise((r) => window.setTimeout(r, 1000))]);
    if (!closing) make();
  };
  /* after a freeze the channel can still say "joined" over a socket that is gone, so waking always joins afresh
     (at most once a second); the new join reads the row, deck and times and announces the wall */
  let woke = 0;
  const wake = () => {
    if (closing || !sb || Date.now() - woke < 1000) return;
    woke = Date.now(); void remake();
  };
  const onShow = () => { if (document.visibilityState === 'visible') wake(); };
  /* every ten seconds: catch up, and a channel that is not joined, or a wall that cannot see itself in presence,
     joins again after two checks in a row */
  const check = () => {
    if (closing || !ch) return;
    const here = walls === 0 || me in (ch.presenceState() as Record<string, unknown>);
    if (ch.state === 'joined' && here) { sick = 0; void pullRow(); void pullCity(); return; }
    if (++sick >= 2) { sick = 0; void remake(); }
  };

  /* the channel opens on first use (in the browser only) and again after close. A close is carried out a moment
     later, so a page that closes and opens again at once (React's development double mount) keeps its channel. */
  const open = () => {
    if (ending) { window.clearTimeout(ending); ending = 0; }
    if (ch || typeof window === 'undefined') return;
    closing = false;
    /* the session's cookie as the server writes it (lib/server/supabase.ts COOKIE_OPTS): under the site's path, and a
       run-through's own name; otherwise a refresh here would write a second cookie at / for all of supabase.com */
    sb ??= createBrowserClient(o.url, o.anon, { cookieOptions: { path: BASE || '/', sameSite: 'lax', secure: location.protocol === 'https:', ...(RUN ? { name: 'sb-' + RUN + '-auth-token' } : {}) } });
    make();
    poll = window.setInterval(check, 10000);
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('online', wake); window.addEventListener('pageshow', wake); document.addEventListener('resume', wake);
  };

  return {
    kind: 'realtime', talkMin: o.talkMin,
    cast: (event, payload) => { if (ch && snap.link === 'live') void ch.send({ type: 'broadcast', event, payload }); },
    onCast: (event, fn) => {
      open();
      let fns = heard.get(event); if (!fns) heard.set(event, (fns = new Set()));
      fns.add(fn);
      return () => { fns.delete(fn); };
    },
    get: () => snap,
    subscribe: (fn) => { open(); subs.add(fn); return () => { subs.delete(fn); }; },
    now: () => Date.now() + offset,
    send: async (a): Promise<SendResult> => {
      if (snap.link !== 'live') return { ok: false, why: 'The link is down. Nothing was sent.' };
      if (!snap.can.drive) return { ok: false, why: 'Only a host for this city can drive the wall.' };
      /* a press that moves the wall and not the clock is shown at once, here and on the wall (signed, straight over
         the channel); the server saves it behind, one press after another */
      const seenAt = { scene: snap.row.scene, step: snap.row.step };
      const quick = FAST.has(a.t) ? act(snap.deck, snap.row, snap.city, a, Date.now() + offset, null, o.talkMin) : null;
      /* moving on inside the top 3 waits for the server: it refuses while an entry in the top is waiting for a check,
         or before the hosts have set the places, and the wall must not show a step it then takes back */
      const to = quick ? snap.deck.find((x) => x.id === quick.row.scene) : undefined;
      const guarded = !!quick && to?.kind === 'top3' && quick.row.step > 0 && (quick.row.scene !== snap.row.scene || quick.row.step > snap.row.step);
      const fast = guarded ? null : quick;
      const move = !!fast && !fast.city && (a.t === 'next' || a.t === 'back');
      const k = move ? ++moves : 0;
      if (move) { if (inflight === 0 && !busy) { saved = seenAt; skipped = false; } lastMove = k; }
      if (fast && !fast.city) {
        inflight++; movedAt = Date.now();
        set({ row: fast.row });
        void signer(id).then((f) => f?.({ a, seen: seenAt })).then((s) => { if (s && ch) void ch.send({ type: 'broadcast', event: 'stage-press', payload: s }); });
      } else if (busy && !guarded) return { ok: false, why: '' };
      const mine = queue.then(async (): Promise<SendResult> => {
        /* a later tap carries this one: nothing to send */
        if (move && k !== lastMove) { inflight--; skipped = true; return { ok: true }; }
        busy = true;
        try {
          const to = fast && move && skipped ? { scene: fast.row.scene, step: fast.row.step } : null;
          const r = to ? await o.send({ t: 'to', scene: to.scene, step: to.step }, saved ?? seenAt) : await o.send(a, seenAt);
          if (move) skipped = false;
          if (r.ok) saved = { scene: r.row.scene, step: r.row.step };
          if (fast && !fast.city) inflight--;
          if (!r.ok) { resync(); return r; }
          /* the answer is the new row (Realtime brings the same to the other screens); with later presses still on
             their way it is already old, and the last answer draws the row */
          if (!inflight) { snap = { ...snap, row: { ...snap.row, updated_at: 0 } }; rowIn(r.row); }
          cityIn(r.city);
          return { ok: true };
        } catch { if (fast && !fast.city) inflight--; resync(); return { ok: false, why: 'Not sent. Try again.' }; } finally { busy = false; }
      });
      queue = mine.catch(() => ({ ok: false, why: '' }));
      /* the server's answer either way: a press it refuses says why on the remote, after the wall has gone back */
      return mine;
    },
    ask: (a, name, at) => askOf(snap.deck, snap.row, snap.city, a, name, at, Date.now() + offset),
    attach: () => {
      open(); walls++; track();
      return () => { walls--; if (walls === 0 && tracked && ch) { tracked = false; void ch.untrack(); } };
    },
    close: () => {
      if (ending || !ch) return;
      ending = window.setTimeout(() => {
        ending = 0; closing = true; window.clearInterval(poll);
        document.removeEventListener('visibilitychange', onShow);
        window.removeEventListener('online', wake); window.removeEventListener('pageshow', wake); document.removeEventListener('resume', wake);
        if (ch && sb) void sb.removeChannel(ch);
        ch = null; tracked = false;
      }, 100);
    },
  };
}
