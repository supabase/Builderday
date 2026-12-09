'use client';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { at } from '@/lib/routes';
import './join.css';

/* The phone side of the Realtime slide (components/tour/proofs.tsx RealtimeDuet): it joins the same channel
   (tour-duet-<session>), says who it is through presence, and sends its finger as a "cursor" broadcast, which both
   boards on the wall draw as a named cursor. Its presence key is the cursor's key, so a phone that leaves takes its
   cursor with it. At most 8 updates a second a phone, so a full room stays inside Realtime's limits. */

const NAMES = ['Otter', 'Falcon', 'Lynx', 'Heron', 'Badger', 'Marten', 'Kestrel', 'Puffin', 'Ibex', 'Gecko', 'Orca', 'Wren'];
const EVERY_MS = 125;

type Cfg = { supabaseUrl: string; publishableKey: string };
type State = 'idle' | 'joining' | 'live' | 'error';

export function JoinBoard({ slug }: { slug: string }) {
  const [cfg, setCfg] = useState<Cfg | 'none' | null>(null);
  const [name, setName] = useState('');
  const [state, setState] = useState<State>('idle');
  const key = useRef('');
  const conn = useRef<{ client: SupabaseClient; ch: RealtimeChannel } | null>(null);
  const last = useRef(0);

  useEffect(() => {
    key.current = 'guest-' + Math.random().toString(36).slice(2, 8);
    fetch(at('/api/tour/config'))
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setCfg(j && j.supabaseUrl ? (j as Cfg) : 'none'))
      .catch(() => setCfg('none'));
    return () => {
      const c = conn.current;
      if (c) void c.client.removeChannel(c.ch);
    };
  }, []);

  function join() {
    if (!cfg || cfg === 'none' || state === 'joining' || state === 'live') return;
    setState('joining');
    /* no name typed: an animal's, so every cursor on the wall has one */
    const who = name.trim() || NAMES[Math.floor(Math.random() * NAMES.length)];
    setName(who);
    const client = createBrowserClient(cfg.supabaseUrl, cfg.publishableKey, {
      isSingleton: false,
      auth: { storageKey: 'bd-tour-join', persistSession: false },
    });
    const ch = client.channel(`tour-duet-${slug}`, { config: { presence: { key: key.current } } });
    ch.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await ch.track({ name: who, kind: 'guest' });
        setState('live');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        setState('error');
      }
    });
    conn.current = { client, ch };
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const c = conn.current;
    if (!c || state !== 'live') return;
    const now = performance.now();
    if (now - last.current < EVERY_MS) return;
    last.current = now;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    void c.ch.send({ type: 'broadcast', event: 'cursor', payload: { key: key.current, name: name.trim() || 'Guest', x, y } });
  }

  return (
    <main className="tj">
      <p className="tj-l">Builder Day · Realtime</p>
      <h1 className="tj-h">Join the board</h1>
      {cfg === 'none' ? (
        <p className="tj-b">The tour is not running on this server.</p>
      ) : state === 'live' ? (
        <>
          <p className="tj-b">You are on the wall as <b>{name.trim() || 'Guest'}</b>. Move your finger in the box.</p>
          <div className="tj-pad" onPointerMove={move} onPointerDown={move} role="application" aria-label="Move your finger here to move your cursor on the wall" />
        </>
      ) : (
        <form className="tj-form" onSubmit={(e) => { e.preventDefault(); join(); }}>
          <p className="tj-b">Pick a name, then move your finger in the box. Your name moves on the wall.</p>
          <label className="tj-l" htmlFor="tj-name">Your name</label>
          <input id="tj-name" className="tj-in" value={name} maxLength={16} autoComplete="off" placeholder="Leave empty for an animal name" onChange={(e) => setName(e.target.value)} />
          <button className="tj-key" type="submit" disabled={!cfg || state === 'joining'}>{state === 'joining' ? 'Joining…' : 'Join'}</button>
          {state === 'error' ? <p className="tj-b tj-bad">Could not connect. Check your internet and try again.</p> : null}
        </form>
      )}
    </main>
  );
}
