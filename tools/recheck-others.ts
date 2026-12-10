/* recheck-others.ts: READ ONLY. Lists every entry whose stored check says "Commits by someone else" or "history by
   someone else", reads its commits from GitHub again, and says whether lib/event/tools.ts would still flag it.
   Writes nothing: SELECTs on the database and GETs on GitHub only.
   npx tsx --env-file=.env.local tools/recheck-others.ts
   Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and GITHUB_TOKEN. */
import { createClient } from '@supabase/supabase-js';
import { sortCommits } from '../lib/event/tools';

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const H = { authorization: 'Bearer ' + process.env.GITHUB_TOKEN, accept: 'application/vnd.github+json', 'user-agent': 'builderday-recheck' };
const get = async <T>(path: string): Promise<T | null> => { const r = await fetch('https://api.github.com' + path, { headers: H }); return r.ok ? ((await r.json()) as T) : null; };
const EARLY = 15 * 60000;
type Sig = { id: string; say: string };
type Cm = { author?: { login?: string } | null; commit: { author?: { name?: string; email?: string; date?: string } } };

async function main() {
  const { data, error } = await db.from('entry_checks')
    .select('entry, signals, review, entries!inner(no, name, repo, event, cities(name, build_start))');
  if (error) throw error;
  const flagged = (data || []).filter((r) => ((r.signals as Sig[]) || []).some((s) => s.id === 'others' || s.id === 'other-history'));
  console.log(flagged.length + ' entries carry a "someone else" reason\n');
  let clears = 0, stays = 0, unread = 0;
  for (const r of flagged) {
    const e = r.entries as unknown as { no: number; name: string; repo: string | null; event: string; cities: { name: string; build_start: string } };
    const before = ((r.signals as Sig[]) || []).filter((s) => s.id === 'others' || s.id === 'other-history').map((s) => s.say).join(' | ');
    const m = (e.repo || '').match(/github\.com\/([^/]+)\/([^/#?]+)/i);
    if (!m) { unread++; console.log('#' + e.no + ' ' + e.name + ': no GitHub repo'); continue; }
    const [owner, name] = [m[1], m[2].replace(/\.git$/, '')], base = '/repos/' + owner + '/' + name;
    const [repo, acts, list] = await Promise.all([
      get<{ owner: { login: string }; fork: boolean }>(base),
      get<{ actor?: { login?: string } | null; activity_type: string }[]>(base + '/activity?per_page=100'),
      get<Cm[]>(base + '/commits?per_page=100'),
    ]);
    if (!repo || !list) { unread++; console.log('#' + e.no + ' ' + e.name + ' (' + owner + '/' + name + '): GitHub could not be read'); continue; }
    const me = new Set([repo.owner.login.toLowerCase()]);
    (acts || []).forEach((a) => { if (a.actor?.login) me.add(a.actor.login.toLowerCase()); });
    const s = sortCommits(list, me, new Date(e.cities.build_start).getTime() - EARLY, repo.fork);
    const still = s.others.length > 0 || (s.ownOld === 0 && s.foreignOld > 0);
    if (still) stays++; else clears++;
    console.log('#' + e.no + ' ' + e.name + ' (' + e.cities.name + ', ' + owner + '/' + name + ')' + (r.review ? ' [' + r.review + ']' : ''));
    console.log('  before: ' + before);
    console.log('  now:    ' + (still ? 'STILL FLAGGED' : 'clears') + (s.others.length ? '; others: ' + s.others.join(', ') : '') +
      (s.foreignOld ? '; older commits by ' + s.foreignBy.join(', ') : '') + (s.tools.length ? '; tools: ' + s.tools.map(([k, n]) => k + ' ' + n).join(', ') : ''));
    /* who the remaining "others" are, as git recorded them, to spot an agent the list does not know yet */
    list.filter((x) => s.others.includes(x.author?.login || x.commit.author?.name || x.commit.author?.email || ''))
      .map((x) => '    ' + (x.author?.login || '-') + ' | ' + x.commit.author?.name + ' <' + x.commit.author?.email + '>')
      .filter((v, i, a) => a.indexOf(v) === i).slice(0, 5).forEach((v) => console.log(v));
  }
  console.log('\n' + clears + ' would clear, ' + stays + ' still flagged, ' + unread + ' not read');
}
main().catch((err) => { console.error(err); process.exit(1); });
