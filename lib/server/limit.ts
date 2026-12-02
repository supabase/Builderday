/* limit.ts: a per-key allowance in a window, kept in the database (public.rate_hit) so every server instance shares it.
   Used on the routes that cost money or send email. It never blocks on its own failure: when the database cannot answer
   (or the function is not there yet) the call goes through. Keys are the person or the email first; an address is
   only a loose net, since a whole room can sit behind one. */
import { admin } from './supabase';
import { ipOf } from './env';
import { no } from './http';

export async function hit(name: string, key: string | null | undefined, max: number, secs: number): Promise<boolean> {
  if (!key) return true;
  try {
    const { data, error } = await admin().rpc('rate_hit', { key: name + ':' + key.toLowerCase().slice(0, 200), max_hits: max, window_s: secs });
    return error ? true : data !== false;
  } catch { return true; }
}

const SAY = 'That is a lot of tries. Wait a minute and try again.';
/* the Response to give when any of the keys is over its allowance, or null to carry on */
export async function limited(req: Request, name: string, who: { id?: string | null; email?: string | null }, per: { person?: [number, number]; ip?: [number, number] }): Promise<Response | null> {
  const key = who.id || who.email;
  if (per.person && !(await hit(name, key, per.person[0], per.person[1]))) return no(SAY, 429);
  if (per.ip && !(await hit(name + '-ip', ipOf(req), per.ip[0], per.ip[1]))) return no(SAY, 429);
  return null;
}
