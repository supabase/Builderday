/* mcp.ts: the editor server, for checking a builder's setup before the day and submitting on it. Streamable HTTP,
   stateless: every POST carries one JSON-RPC message (or, in the older revisions, a batch) and gets JSON back; there is no session and no stream.
   Who is calling, sent as "Authorization: Bearer <token>":
   - the account's editor token (bd_…), from signing in through the browser (lib/server/oauth.ts): one address for
     everyone, https://<host>/mcp. With no token, or one that ended, the answer is 401 with a pointer to the sign-in, so
     the editor opens the browser by itself. The place comes from the account each call, so registering later just works;
   - a place's own key (its editor_version), the fallback for editors that cannot sign in: in the header, or in the
     address (/api/mcp/<key>) for an editor that cannot send a header.
   Either says who, nothing more: Submit still needs a host's check-in at the door.
   Every call from someone with a place sets editor_seen_at ("editor connected").
   Both protocol eras (modelcontextprotocol.io/specification, read 2026-11-18): 2026-07-28 has no handshake (each
   request names its version in _meta or the MCP-Protocol-Version header, and server/discover says what we serve);
   2025-11-25 and earlier open with initialize. A dual-era server may serve both, which this one does.
   The tools: whoami, practice, submit, status for the builder; event and ranking for anyone signed in; sign_out.
   Before the day pages open submit says when it opens. Never a vote: voting stays on the page. submit runs lib/server/entries.ts, the same submit as the form,
   so a refusal reads the same either way. */
import { publicCity } from './snapshot';
import { EVENT_ID, openKey, passOf, type Pass, type Person } from './people';
import { isEditorToken, readEditorToken } from './keys';
import { challenge, endEditorTokens, type Door } from './oauth';
import { entryOf } from './me';
import { repoFacts, submitEntry } from './entries';
import { settle } from './submit-job';
import { admin } from './supabase';
import { siteUrl } from './env';
import { rankOrder } from '@/lib/event/snapshot';
import { CHECKS, RULES, SERVER } from '@/lib/hackday-server';
import { EVENT, HAS_FINAL } from '@/lib/day-data';

const EVENT_NAME = EVENT.name;
import { nameOfCity } from './room';
import { eventById, eventOfCity } from './events';
import { HOW_TO_SUBMIT } from '@/lib/event/rule';
import { dayGate } from './gate';
import { whenLocal } from './time';
import { hit } from './limit';

const MODERN = '2026-07-28';
const LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const INFO = { name: SERVER.name, title: EVENT_NAME, version: '1.1.0' };
const HOW = 'Checks this builder’s setup before the day, and submits the project in the current folder to ' + EVENT_NAME + ' on the day. Call whoami first. '
  + 'Before the day, practice runs the whole path and enters nothing. ' + HOW_TO_SUBMIT + ' If whoami says you are not checked in, ask a host at the door to check you in. '
  + 'Then submit with its public GitHub repository made after building started and the link where it runs; the name and pitch come from that page’s title and description. The rules: ' + RULES.join(' ');

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> };
type Out = Record<string, unknown> | null;
type Who = { pass: Pass | null; person: Person; account: boolean };
type Placed = { pass: Pass; person: Person; account: boolean };

const str = { type: 'string' } as const;
const TOOLS = [
  {
    name: 'whoami', title: 'Who am I',
    description: 'Says who this editor is signed in as, which city they are in, whether a host has checked them in at the door, and whether they already have an entry. Call it first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'practice', title: 'Practice run',
    description: 'A dry run of the day, safe to call any time: says who you are, your city and when building starts there, whether building is open and whether a host has checked you in. With repo, it runs the checks the real submit runs and says what would be refused on the day. Nothing is entered.',
    inputSchema: { type: 'object', properties: {
      repo: { ...str, description: 'Optional: a public GitHub repository to try the checks on, https://github.com/owner/name' },
    }, additionalProperties: false },
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'submit', title: 'Submit the project',
    description: 'Enters the project. One entry per person, submitted once: at the press the site records the page (a video, the title, the description and the icon), and that never changes. A second submit is refused; to send a different project, delete the entry on the site first. The deleted entry loses all its votes. Answers with the project’s link, or says in words what was refused.',
    inputSchema: {
      type: 'object',
      properties: {
        repo: { ...str, description: 'The public GitHub repository, made after building started: https://github.com/owner/name' },
        link: { ...str, description: 'The public link where the app runs: an address that anyone can open. Sign-in inside the app is fine.' },
        by: { ...str, maxLength: 60, description: 'Your name as it should show beside the project; only asked once, when the city’s list has no name for you' },
      },
      required: ['repo', 'link'], additionalProperties: false,
    },
    annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: true },
  },
  {
    name: 'status', title: 'Place and votes',
    description: 'The entry’s place in its city, its votes, and how long building and voting have left.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'event', title: 'The event',
    description: 'What ' + EVENT_NAME + ' is: the date, every city with its local start time, how building, voting and the final work, and the rules for an entry.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'ranking', title: 'A city’s ranking',
    description: 'The entries in one city, in order, with their votes once the counts are shown. Leave city out for your own city.',
    inputSchema: { type: 'object', properties: { city: { ...str, description: 'Optional: the city’s name or id, e.g. London' } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'sign_out', title: 'Sign out',
    description: 'Signs this account out of every editor that signed in through the browser. The editor asks to sign in again next time.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
];

/* the answer is words only: editors show structured content in place of the text when both are sent, and the words
   (above all a refusal's) are what the builder must read. data is kept for the tests' sake, never sent. */
const text = (t: string, error = false, _data?: Record<string, unknown>) => { void _data; return { content: [{ type: 'text', text: t }], ...(error ? { isError: true } : {}) }; };
const left = (at: number | null, now: number) => {
  if (!at) return null;
  const m = Math.round((at - now) / 60000);
  return m > 0 ? (m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min') : null;
};

async function call(w: Who, name: string, a: Record<string, unknown>, req: Request) {
  const s = (k: string) => (typeof a[k] === 'string' ? (a[k] as string) : '');
  const site = siteUrl(req);
  if (name === 'event') return eventInfo(site);
  if (name === 'ranking') return ranking(s('city') || w.pass?.city || '', site);
  if (name === 'sign_out') {
    if (!w.account) return text('This editor uses your own line, not a sign-in. To stop it, remove the server from your editor, or replace the line from your account on ' + site + '.');
    await endEditorTokens(w.person.id);
    return text('Signed out of every editor that signed in to ' + EVENT_NAME + '. Next time, the editor asks you to sign in again.');
  }
  if (!w.pass) return text(noPlace(w.person, site), name === 'submit');
  const who = w as Placed;
  /* the event of the person's key: Builder Day's day gate holds only there */
  const ev = await eventOfCity(who.pass.city), isDay = ev === EVENT.id, evRec = await eventById(ev);
  if (name === 'whoami') {
    const [e, city] = await Promise.all([entryOf(who.person.id, ev), nameOfCity(who.pass.city)]), inRoom = !!who.pass.checked_in_at;
    return text((who.person.name ? who.person.name + ', you are' : 'You are') + ' signed in for ' + city + '. '
      + (inRoom ? 'Checked in by a host. ' : 'Not checked in yet: a host checks you in at the door before you can submit. ')
      + (e ? 'You have an entry: ' + e.name + ', ' + site + '/city/' + e.city + '/p/' + e.slug + '. It can’t be changed. To send a different project, delete it on the site first.' : 'No entry yet.')
      + (who.person.name ? '' : ' Your city’s list has no name for you: pass by with your name when you submit.'),
    false, { city: who.pass.city, cityName: city, name: who.person.name, checkedIn: inRoom, entry: e ? { name: e.name, url: site + '/city/' + e.city + '/p/' + e.slug } : null });
  }
  /* each practice and submit reads GitHub (one shared allowance for the whole site) and a submit may start a capture:
     the same allowance per person as the web form, shared by every server instance */
  if ((name === 'practice' || name === 'submit') && !(await hit('mcp-' + name, who.person.id, name === 'submit' ? 25 : 30, 600)))
    return text('That is a lot of tries. Wait a few minutes and try again.', true);
  if (name === 'practice') return practice(who, s('repo'));
  if (name === 'submit' && isDay && !(await dayGate()).open) {
    const c = await cityRow(who.pass.city);
    return text('Submitting opens on the day, in the room: doors in ' + c.name + ' open at ' + whenLocal(c.planned_start, c.offset_min) + ', local time, and building starts when your host starts the clock. Until then, call practice to try the whole path; nothing is entered.', true, { early: true });
  }
  if (name === 'submit') {
    const r = await submitEntry(who.person, { name: s('name'), pitch: s('pitch'), repo: s('repo'), demo: s('link'), by: s('by') }, { via: 'editor', keepPicture: true, event: ev });
    if (!r.ok) return text(r.error + (r.field === 'room' ? ' Once a host has checked you in, submit again.' : ''), true, { refused: true, field: r.field || null });
    /* the checks run now; the answer waits for them (up to 45 seconds), so it can say whether the project is up */
    const v = (await settle(r.submission.id, 45_000)) || r.submission;
    const e = (await entryOf(who.person.id, ev)) || r.entry;
    const url = site + '/city/' + e.city + '/p/' + e.slug;
    if (v.state === 'refused') return text('Not entered: ' + (v.error || 'the checks refused it.') + ' Fix it and submit again.', true, { refused: true, field: v.field });
    const notes: string[] = [];
    if (v.state === 'published') notes.push('You are in: ' + url, 'It is called ' + (v.name || e.name) + '.');
    else if (v.state === 'held') notes.push('Your submit is in and waits for a host before it shows' + (v.note ? ': ' + v.note : '.') + ' A host will look at it with you.');
    else notes.push('Your submit is in, at ' + new Date(v.pressedAt).toISOString().slice(11, 16) + ' UTC, which is the time that counts. Its checks are still running; it shows on the page once they pass. Call status to see where it stands.');
    notes.push('You submit once, so the entry can’t be changed: its preview stays as it was taken. You can keep building until building ends, and people who open your link see the latest version.');
    return text(notes.join(' '), false, { url, name: v.name || e.name, state: v.state, steps: v.steps });
  }
  if (name === 'status') {
    const e = await entryOf(who.person.id, ev), snap = await publicCity(e?.city || who.pass.city), now = Date.now();
    if (!snap) return text('The ranking cannot be read right now. Try again in a minute.', true);
    const build = left(snap.city.buildEnd, now), vote = left(snap.city.voteEnd, now);
    const clock = !snap.city.buildStart ? 'Building has not started in ' + snap.city.name + '.' : build ? 'Building ends in ' + build + '.' : vote ? 'Building has ended; voting closes in ' + vote + '.' : 'Voting has closed in ' + snap.city.name + '.';
    const inRoom = who.pass.checked_in_at ? '' : ' Not checked in yet: a host checks you in at the door before you can submit.';
    if (!e) return text('No entry yet. ' + clock + inRoom, false, { checkedIn: !inRoom });
    /* the checks, in the same words as the entry sheet */
    if (e.check?.standing === 'removed') return text('A host removed your entry' + (e.check.removedWhy ? ': ' + e.check.removedWhy : '.') + ' If you think this is wrong, talk to the host in the room.', false, { removed: true });
    const held = e.check?.standing === 'check' ? ' ' + ['A host will come by to look at your project with you.', ...e.check.reasons, e.check.ready].filter(Boolean).join(' ') + ' Your entry stays in the list meanwhile.' : '';
    const order = snap.entries.slice().sort(rankOrder), i = order.findIndex((x) => x.no === e.no), me = order[i];
    if (!me) return text('Your entry, ' + e.name + ', is hidden from the ranking for now: the hosts are looking at it. ' + clock, false, { place: null });
    /* while the counts are hidden the editor knows no more than the page: the entry is in, nothing about its count */
    if (snap.hidden) return text(held.trim() + (held ? ' ' : '') + e.name + ' is in the list in ' + snap.city.name + '. Votes are hidden until ' + (snap.city.showAt ?? 0) + ' minutes in; then every count appears and stays live. ' + clock, false, { place: null, of: order.length, votes: null, hidden: true });
    return text(held.trim() + (held ? ' ' : '') + e.name + ' is ' + ord(i + 1) + ' of ' + order.length + ' in ' + snap.city.name + ' with ' + me.votes + (me.votes === 1 ? ' vote' : ' votes') + '.' + (evRec?.f.finalOn === false || !HAS_FINAL ? ' ' : ' The top ' + (evRec?.f.finalists ?? 3) + ' go to the final. ') + clock,
      false, { place: i + 1, of: order.length, votes: me.votes });
  }
  return null;
}
type CityRow = { name: string; planned_start: string; offset_min: number; build_start: string | null; build_end: string | null };
async function cityRow(id: string): Promise<CityRow> {
  const { data } = await admin().from('cities').select('name, planned_start, offset_min, build_start, build_end').eq('id', id).single();
  return data as CityRow;
}

/* the dry run: who, where, when, the check-in, and with a repository the checks the real submit
   runs, said as what would happen on the day. The made-today rule does not block here; it is said as advice. */
async function practice(who: Placed, repo: string) {
  const c = await cityRow(who.pass.city), now = Date.now();
  const open = !!c.build_start && now >= Date.parse(c.build_start) && (!c.build_end || now < Date.parse(c.build_end));
  const lines = [
    'Practice run: nothing is entered.',
    (who.person.name ? who.person.name + ', you' : 'You') + ' are on the list for ' + c.name + '. Doors open at ' + whenLocal(c.planned_start, c.offset_min) + ', local time; building starts when your host starts the clock.',
    open ? 'Building is open in ' + c.name + ' now.' : c.build_end && now >= Date.parse(c.build_end) ? 'Building has ended in ' + c.name + '.' : 'Building is not open yet.',
    who.pass.checked_in_at ? 'A host has checked you in.' : 'On the day: a host checks you in at the door, then you can submit.',
  ];
  if (repo) {
    const f = await repoFacts(repo, null);
    const say = (id: string, v: Record<string, string>) => CHECKS.find((x) => x.id === id)!.say!(v);
    if (!f) lines.push('GitHub did not answer, so the repository was not checked. Try again in a minute.');
    else if (!f.readable) lines.push('On the day this would be refused: ' + say('repo', { repo }));
    else {
      const made = f.createdAt ? f.createdAt.slice(0, 10) : null;
      lines.push(repo + ' can be read.' + (made ? ' It was made on ' + made + '; on the day, start a new repository: one made before building starts is refused.' : ' On the day, start a new repository.') + (f.fork ? ' It is a fork, which the hosts would see.' : ''));
    }
  } else lines.push('Pass repo to try the repository checks too.');
  lines.push('On the day, say: Submit my project to ' + EVENT_NAME + '.');
  return text(lines.join(' '), false, { city: who.pass.city, open, checkedIn: !!who.pass.checked_in_at });
}

/* signed in, but on no city's list */
const noPlace = (p: Person, site: string) => 'You are signed in as ' + p.email + ', but you have no place on a city’s list yet, so there is nothing to submit to. '
  + 'Register for a city on Luma from ' + site + '. Registered with another email? Add it in your account on ' + site + ', then ask again.';

async function eventInfo(site: string) {
  const [{ data }, ev] = await Promise.all([admin().from('cities').select('id, name, planned_start, offset_min').eq('event', EVENT.id).order('planned_start'), eventById(EVENT.id)]);
  const cities = (data || []) as { id: string; name: string; planned_start: string; offset_min: number }[];
  const f = ev?.f;
  return text([
    EVENT_NAME + ', ' + EVENT.date + ', in ' + cities.length + (cities.length === 1 ? ' place' : ' cities') + ', in person.',
    'Each city builds for ' + (f?.buildMin ?? 90) + ' minutes from when its host starts the clock. Doors open at: ' + cities.map((c) => c.name + ' ' + whenLocal(c.planned_start, c.offset_min)).join(', ') + ' (local times).',
    'Anyone signed in can vote from the start; counts are hidden until ' + (f?.showAt ?? 60) + ' minutes in, then shown live and scouts vote. Everything closes at ' + (f?.buildMin ?? 90) + ' minutes.' + (f?.finalOn === false ? '' : ' The top ' + (f?.finalists ?? 3) + ' in each city go to the final.'),
    HOW_TO_SUBMIT, 'The rules: ' + RULES.join(' '),
    'Register, prizes and every city: ' + site,
  ].join('\n'));
}

async function ranking(cityAsked: string, site: string) {
  const { data } = await admin().from('cities').select('id, name').eq('event', EVENT.id);
  const all = (data || []) as { id: string; name: string }[], k = cityAsked.trim().toLowerCase();
  const c = all.find((x) => x.id === k || x.name.toLowerCase() === k) || (k ? all.find((x) => x.name.toLowerCase().startsWith(k)) : undefined);
  if (!c) return text(k ? 'No city called ' + cityAsked + '. The cities: ' + all.map((x) => x.name).join(', ') + '.' : 'Which city? The cities: ' + all.map((x) => x.name).join(', ') + '.', true);
  const snap = await publicCity(c.id);
  if (!snap) return text('The ranking cannot be read right now. Try again in a minute.', true);
  if (!snap.entries.length) return text('No entries in ' + c.name + ' yet.' + (snap.city.buildStart ? '' : ' Building has not started there.'));
  const order = snap.entries.slice().sort(rankOrder).slice(0, 30);
  const link = (e: { slug: string }) => site + '/city/' + c.id + '/p/' + e.slug;
  if (snap.hidden) return text(c.name + ': ' + snap.entries.length + ' entries. Votes are hidden until ' + (snap.city.showAt ?? 0) + ' minutes in; this is the order they came in.\n' + order.map((e, i) => (i + 1) + '. ' + e.name + (e.by ? ' by ' + e.by : '') + ' ' + link(e)).join('\n'));
  return text(c.name + ', ' + snap.entries.length + ' entries:\n' + order.map((e, i) => (i + 1) + '. ' + e.name + (e.by ? ' by ' + e.by : '') + ', ' + e.votes + (e.votes === 1 ? ' vote' : ' votes') + ' ' + link(e)).join('\n'));
}

const ord = (n: number) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th');

type Era = { modern: boolean; version: string };
const metaVersion = (m: Rpc) => { const meta = (m.params?._meta || {}) as Record<string, unknown>; const v = meta['io.modelcontextprotocol/protocolVersion']; return typeof v === 'string' ? v : ''; };

/* which era a message speaks: initialize is always the older one; otherwise the version it names (in _meta, then the
   header). A message naming no version is served as 2025-03-26, as the transport allows for older clients. */
function eraOf(m: Rpc, header: string): Era | { unsupported: string } {
  if (m.method === 'initialize') return { modern: false, version: '' };
  const v = metaVersion(m) || header;
  if (!v) return { modern: false, version: '2025-03-26' };
  if (v === MODERN) return { modern: true, version: v };
  if (LEGACY.includes(v)) return { modern: false, version: v };
  return { unsupported: v };
}

type Answer = { out: Out; status?: number };
async function one(m: Rpc, req: Request, who: () => Promise<Who | { error: string }>): Promise<Answer> {
  const id = m.id ?? null, err = (code: number, message: string, data?: unknown) => ({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } });
  if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return { out: err(-32600, 'Not a JSON-RPC 2.0 request.'), status: 400 };
  const era = eraOf(m, req.headers.get('mcp-protocol-version') || '');
  if ('unsupported' in era) return { out: err(-32022, 'Unsupported protocol version', { supported: [MODERN, ...LEGACY], requested: era.unsupported }), status: 400 };
  /* the newer revision wants resultType on every result */
  const res = (result: Record<string, unknown>) => ({ jsonrpc: '2.0', id, result: era.modern ? { resultType: 'complete', ...result } : result });
  const note = m.id === undefined;
  switch (m.method) {
    case 'initialize': {
      const asked = String(m.params?.protocolVersion || ''), v = LEGACY.includes(asked) ? asked : LEGACY[0];
      const w = await who();
      return { out: res({ protocolVersion: v, capabilities: { tools: { listChanged: false } }, serverInfo: INFO,
        instructions: 'error' in w ? 'This editor line does not work: ' + w.error : HOW }) };
    }
    case 'server/discover': {
      const w = await who();
      return { out: res({ supportedVersions: [MODERN, ...LEGACY], capabilities: { tools: {} }, _meta: { 'io.modelcontextprotocol/serverInfo': INFO },
        instructions: 'error' in w ? 'This editor line does not work: ' + w.error : HOW, ttlMs: 3600000, cacheScope: 'private' }) };
    }
    case 'ping': return { out: res({}) };
    case 'tools/list': return { out: res(era.modern ? { tools: TOOLS, ttlMs: 3600000, cacheScope: 'public' } : { tools: TOOLS }) };
    case 'tools/call': {
      const w = await who();
      if ('error' in w) return { out: res(text(w.error, true)) };
      const name = String(m.params?.name || ''), a = (m.params?.arguments || {}) as Record<string, unknown>;
      if (!TOOLS.some((t) => t.name === name)) return { out: err(-32602, 'No tool called ' + name + '.') };
      try { return { out: res(await call(w, name, a, req) as Record<string, unknown>) }; } catch { return { out: res(text('Something went wrong on our side. Try again in a minute.', true)) }; }
    }
    default:
      if (note || m.method.startsWith('notifications/')) return { out: null };
      return { out: err(-32601, 'Method not found: ' + m.method), status: era.modern ? 404 : undefined };
  }
}

/* the key: the Authorization header first, then the address; never written to a log */
function keyOf(req: Request, fromPath?: string): string {
  const h = req.headers.get('authorization') || '', b = /^Bearer\s+(\S+)$/i.exec(h.trim());
  return b ? b[1] : (fromPath || '');
}

/* a small brake on one caller: 120 messages a minute per token (or address), per server instance */
const SEEN = new Map<string, number[]>();
function tooMany(id: string, n = 1): boolean {
  const now = Date.now(), list = (SEEN.get(id) || []).filter((t) => now - t < 60000);
  for (let i = 0; i < n; i++) list.push(now);
  SEEN.set(id, list);
  if (SEEN.size > 5000) SEEN.clear();
  return list.length > 120;
}

/* the account an editor token names, with its place, or why not (null: ask the editor to sign in again) */
async function openToken(t: string): Promise<Who | null> {
  const k = readEditorToken(t);
  if (!k || Date.now() > k.endsAt) return null;
  const { data } = await admin().from('people').select('id, email, name, signed_in_at, editor_version').eq('id', k.person).maybeSingle();
  if (!data || !k.check(data.editor_version ?? 0)) return null;
  const { editor_version: _v, ...person } = data as Person & { editor_version: number }; void _v;
  return { person, pass: await passOf(person.id, EVENT_ID), account: true };
}

/* One POST: a message, or (older revisions) a batch. Notifications and responses get 202 with no body.
   door: which address the call came to (oauth.ts Door), which says where the sign-in lives. */
export async function handleMcp(req: Request, fromPath?: string, door: Door = 'api'): Promise<Response> {
  let msg: unknown;
  try { msg = await req.json(); } catch { return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'The body is not JSON.' } }, { status: 400 }); }
  const key = keyOf(req, fromPath);
  const auth401 = (error?: string) => new Response(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Sign in to ' + EVENT_NAME + ' first: your editor opens the sign-in page in your browser.' } }),
    { status: 401, headers: { 'content-type': 'application/json', 'www-authenticate': challenge(req, door, error), 'cache-control': 'no-store', 'access-control-expose-headers': 'www-authenticate' } });
  /* no token: the editor is asked to sign in (the one address everyone installs) */
  if (!key) return auth401();
  let opened: Who | { error: string } | null = null;
  if (isEditorToken(key)) {
    opened = await openToken(key);
    if (!opened) return auth401('invalid_token');
  }
  const list = Array.isArray(msg) ? (msg as Rpc[]) : [msg as Rpc];
  if (list.length > 10) return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Send at most ten messages at once.' } }, { status: 400 });
  /* every message counts, a batch as many */
  if (tooMany(key.slice(-24), list.length)) return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many calls in a minute. Wait a moment and try again.' } }, { status: 429, headers: { 'retry-after': '30' } });
  let cached: Promise<Who | { error: string }> | null = null;
  const who = () => (cached ||= (async () => {
    const w: Who | { error: string } = opened || await openKey('mcp', key).then((r) => ('error' in r ? r : { ...r, account: false }));
    /* "editor connected": every call from someone with a place */
    if (!('error' in w) && w.pass) await admin().from('passes').update({ editor_seen_at: new Date().toISOString() }).eq('id', w.pass.id);
    return w;
  })());
  const answers = await Promise.all(list.map((m) => one(m || {}, req, who)));
  const outs = answers.map((a) => a.out).filter((o): o is NonNullable<Out> => !!o);
  if (!outs.length) return new Response(null, { status: 202 });
  const status = !Array.isArray(msg) && answers[0].status ? answers[0].status : 200;
  return Response.json(Array.isArray(msg) ? outs : outs[0], { status, headers: { 'cache-control': 'no-store' } });
}
