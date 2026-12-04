/* sub-board.ts: every submission changed lately, as this server last read them. The submit sheets ask where their
   submit stands every couple of seconds; a room pressing at once is thousands of asks a minute, more than the
   database's API takes beside everything else. So each server reads all the changes since its last read, at most once
   a second (one call, whatever the number of sheets), and answers every sheet from that. A submit not on the board
   yet (pressed a moment ago, on another server) is read on its own once. */
import { admin } from './supabase';

export type BoardRow = Record<string, unknown> & { id: string; auth: string | null };
const COLS = 'id, person, state, steps, error, field, note, pressed_at, done_at, updated_at, lease, cap, cap_lease, cap_after, name:draft->>name, people!inner(auth_user)';
const KEEP_MS = 30 * 60_000, EVERY = 1000;

const rows = new Map<string, BoardRow>();
let since = 0, readAt = 0, reading: Promise<void> | null = null;

const flat = (r: Record<string, unknown>): BoardRow => {
  const { people, name, ...rest } = r as Record<string, unknown> & { people?: { auth_user?: string } | null; name?: string | null };
  return { ...rest, draft: { name: name || undefined }, auth: people?.auth_user || null } as unknown as BoardRow;
};

async function pull(): Promise<void> {
  const db = admin();
  /* a second of overlap: two writes in the same moment are both seen */
  const from = new Date((since || Date.now() - KEEP_MS) - 1000).toISOString();
  for (let page = 0; page < 10; page++) {
    const { data, error } = await db.from('submissions').select(COLS).gt('updated_at', from).order('updated_at').range(page * 1000, page * 1000 + 999);
    if (error) throw new Error(error.message);
    for (const r of data || []) {
      const row = flat(r as Record<string, unknown>);
      rows.set(row.id, row);
      const t = new Date(row.updated_at as string).getTime();
      if (t > since) since = t;
    }
    if ((data || []).length < 1000) break;
  }
  const old = Date.now() - KEEP_MS;
  for (const [k, r] of rows) if (new Date(r.updated_at as string).getTime() < old) rows.delete(k);
}

async function fresh(): Promise<void> {
  if (Date.now() - readAt < EVERY) return;
  if (!reading) reading = pull().then(() => { readAt = Date.now(); }).finally(() => { reading = null; });
  await reading;
}

/* the submission with this id, if it belongs to this sign-in */
export async function boardRow(id: string, auth: string): Promise<BoardRow | null> {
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
