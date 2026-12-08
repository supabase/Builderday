/* sub-board.ts: the submissions this server's sheets are following, as it last read them. The submit sheets ask where
   their submit stands every couple of seconds; a room pressing at once is thousands of asks a minute, more than the
   database's API takes beside everything else. So each server reads all the submits its sheets asked about, at most
   once a second (one call for up to 200, whatever the number of sheets), and answers every sheet from that. A submit
   not on the board yet is read on its own once. */
import { admin } from './supabase';

export type BoardRow = Record<string, unknown> & { id: string; auth: string | null };
const COLS = 'id, person, state, steps, error, field, note, pressed_at, done_at, updated_at, lease, cap, cap_lease, cap_after, name:draft->>name, people!inner(auth_user)';
const EVERY = 1000;

const rows = new Map<string, BoardRow>();
/* the submits this server's sheets asked about lately: only those are read again */
const asked = new Map<string, number>();
let readAt = 0, reading: Promise<void> | null = null;

const flat = (r: Record<string, unknown>): BoardRow => {
  const { people, name, ...rest } = r as Record<string, unknown> & { people?: { auth_user?: string } | null; name?: string | null };
  return { ...rest, draft: { name: name || undefined }, auth: people?.auth_user || null } as unknown as BoardRow;
};

async function pull(): Promise<void> {
  const now = Date.now();
  for (const [k, t] of asked) if (now - t > 120_000) { asked.delete(k); rows.delete(k); }
  /* still being checked: read again; settled ones no longer change, except a host showing a held one */
  const ids = [...asked.keys()].filter((k) => { const r = rows.get(k); return !r || r.state === 'checking' || r.state === 'held'; });
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin().from('submissions').select(COLS).in('id', ids.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const r of data || []) { const row = flat(r as Record<string, unknown>); rows.set(row.id, row); }
  }
}

async function fresh(): Promise<void> {
  if (Date.now() - readAt < EVERY) return;
  if (!reading) reading = pull().then(() => { readAt = Date.now(); }).finally(() => { reading = null; });
  await reading;
}

/* the submission with this id, if it belongs to this sign-in */
export async function boardRow(id: string, auth: string): Promise<BoardRow | null> {
  asked.set(id, Date.now());
  try { await fresh(); } catch { /* read it on its own below */ }
  let r = rows.get(id);
  if (!r) {
    const { data } = await admin().from('submissions').select(COLS).eq('id', id).maybeSingle();
    if (!data) return null;
    r = flat(data as Record<string, unknown>);
    rows.set(id, r);
  }
  return r.auth === auth ? r : null;
}
