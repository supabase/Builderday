'use client';
import type { ReactNode } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { moving, wallTimes } from '@/components/shared/moves';
import type { Project } from '@/lib/data';
import { sayIt } from '@/lib/hackday-server';
import { CODE } from '@/lib/places';
import { SUPA, SUPA_PRODUCTS } from '@/lib/stage/deck';
import { placeTime } from '@/lib/stage/rows';
import { Pic } from '../parts';
import { Fav } from './media';
import { useWall } from '../use';
import type { P } from './scenes';

/* What Supabase is (owner, 2026-12-04: "not meant to explain what the platform is but what supabase is ... like
   platform tour but better"). The question first; then one product a press, its name and one line on the left, and on
   the right that product doing its job for this event, read live: the entries table filling, the sign-ins at the door,
   the pictures in storage, the changes this wall is listening to, the editor server's call. The room watches Supabase
   run the night it is sitting in. Before anything is in, each panel says so plainly. Last, the whole project. */

type Row = { p: Project; code: string; at: number | null };

export function SupabaseTour(p: P) {
  const i = Math.min(p.step, SUPA.length - 1), s = SUPA[i];
  if (s.key === 'ask') return (
    <div className="v3-sc v3-mid v3-one">
      <h1 className="v3-two v3-x v3-supa-q"><span>{s.name}</span><span className="v3-g v3-supa-q2">{s.line}</span></h1>
    </div>
  );
  if (s.key === 'one') return (
    <div className="v3-sc v3-bands">
      <h1 className="v3-two v3-d"><span>One project.</span><span className="v3-g">Everything your app needs.</span></h1>
      <div className="v3-cells v3-supa-all">{[...SUPA_PRODUCTS.map((x) => x.name), 'Vector'].map((x) => <span key={x} data-on="">{x}</span>)}</div>
    </div>
  );
  const k = SUPA_PRODUCTS.findIndex((x) => x.key === s.key);
  return (
    <div className="v3-sc v3-supa" data-k={s.key}>
      <div className="v3-supa-l">
        <p className="v3-l v3-num">{String(k + 1).padStart(2, '0')} / {String(SUPA_PRODUCTS.length).padStart(2, '0')}</p>
        <h1 className="v3-d v3-supa-n">{s.name}</h1>
        <p className="v3-b">{s.line}</p>
        <ol className="v3-supa-steps" aria-hidden="true">{SUPA_PRODUCTS.map((x, j) => <li key={x.key} data-on={j === k ? '' : undefined} data-past={j < k ? '' : undefined}>{x.name}</li>)}</ol>
      </div>
      <Proof p={p} k={s.key} />
    </div>
  );
}

/* the entries in so far, here first and then the other cities' leaders, newest first */
function rowsOf(p: P): Row[] {
  const here = CODE[p.city.id] ?? p.city.id.slice(0, 3).toUpperCase();
  const own: Row[] = p.world.arrivals.map((a) => ({ p: a.p, code: here, at: a.at }));
  const elsewhere = p.world.others.flatMap((o) => o.top.map((t) => ({ p: t.p, code: o.code, at: null })));
  return own.concat(elsewhere);
}

function Panel({ head, count, children }: { head: string; count?: string; children: ReactNode }) {
  return (
    <figure className="v3-panel">
      <figcaption className="v3-panel-h"><span>{head}</span>{count ? <span className="v3-panel-c">{count}</span> : null}</figcaption>
      <div className="v3-panel-b">{children}</div>
    </figure>
  );
}

function Proof({ p, k }: { p: P; k: string }) {
  const { name } = useWall(), rows = rowsOf(p), total = p.world.total + p.world.others.reduce((n, o) => n + o.top.length, 0);
  const time = (r: Row) => (r.at ? placeTime(p.city, r.at) : '–');
  switch (k) {
    case 'db': return (
      <Panel head="public.entries" count={rows.length ? plural(Math.max(total, rows.length), 'row') : '0 rows'}>
        <table className="v3-tbl">
          <thead><tr><th>name</th><th>by</th><th>city</th><th>created</th></tr></thead>
          <tbody>
            {rows.slice(0, 6).map((r) => <tr key={r.code + r.p.id}><td><Fav p={r.p} />{r.p.name}</td><td>{r.p.handle ? '@' + r.p.handle : ''}</td><td>{r.code}</td><td className="v3-num">{time(r)}</td></tr>)}
            {!rows.length ? <tr><td colSpan={4} className="v3-tbl-0">No rows yet. The first one is yours.</td></tr> : null}
          </tbody>
        </table>
      </Panel>
    );
    case 'auth': {
      const c = p.city;
      return (
        <Panel head="auth.users" count={name}>
          <div className="v3-nums">
            <div><span className="v3-huge v3-num">{c.listed ?? '–'}</span><span className="v3-l">On the list</span></div>
            <div><span className="v3-huge v3-num v3-gr">{c.here ?? '–'}</span><span className="v3-l">Checked in</span></div>
          </div>
          <p className="v3-b v3-dim">Each one signed in with a Supabase account.</p>
        </Panel>
      );
    }
    case 'storage': {
      const pics = rows.filter((r) => r.p.image).slice(0, 8);
      return (
        <Panel head="storage / pictures" count={plural(pics.length ? Math.max(total, pics.length) : 0, 'file')}>
          <ul className="v3-files">
            {pics.map((r) => <li key={r.code + r.p.id}><Pic p={r.p} className="v3-pic" /></li>)}
            {Array.from({ length: Math.max(0, 8 - pics.length) }, (_, j) => <li key={'e' + j} className="v3-files-0" />)}
          </ul>
          {!pics.length ? <p className="v3-b v3-dim">Each project’s picture lands here.</p> : null}
        </Panel>
      );
    }
    case 'realtime': return (
      <Panel head={'realtime · city:' + p.city.id} count="listening">
        <ol className="v3-feed">
          {/* a new INSERT pushes the others down, as a feed does; the seventh fades away */}
          <AnimatePresence initial={false} mode="popLayout">
            {rows.slice(0, 6).map((r, j) => <m.li key={r.code + r.p.id} {...moving(wallTimes(), rows.slice(0, 6).map((x) => x.code + x.p.id).join(','), false)} data-new={j === 0 ? '' : undefined}><span className="v3-gr">INSERT</span><span>entries</span><span className="v3-ink"><Fav p={r.p} />{r.p.name}</span><span className="v3-num">{time(r)}</span></m.li>)}
          </AnimatePresence>
          {!rows.length ? <li className="v3-feed-0"><span className="v3-dot v3-dot-on" />Waiting for the first change.</li> : null}
        </ol>
      </Panel>
    );
    case 'functions': return (
      <Panel head="functions / mcp" count="Edge Function">
        <pre className="v3-code">
          <span className="v3-dim">{'// you say it to your agent'}</span>{'\n'}
          <span className="v3-ink">“{sayIt(name)}”</span>{'\n\n'}
          <span className="v3-dim">{'// your agent calls'}</span>{'\n'}
          <span className="v3-gr">POST</span> /functions/v1/mcp{'\n'}
          {'{ "tool": "submit" }'}{'\n\n'}
          <span className="v3-gr">200</span> Entry {p.world.total + 1} is in.
        </pre>
      </Panel>
    );
    default: return null;
  }
}
const plural = (n: number, w: string) => n + ' ' + w + (n === 1 ? '' : 's');
