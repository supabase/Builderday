// day-seed.mjs: puts the local stack's Builder Day at one moment of the day, with made-up builders, entries, votes,
// judges and reactions in every city that has started, so every state of every page can be tried on this machine.
// Local stack only (it refuses anything else). Run it again at any time: it clears what it made before.
//
//   node supabase/scripts/day-seed.mjs [moment] [city=minute ...]
//
// moment:
//   before   no city has started; the first starts in 20 minutes
//   mix      (default) three cities closed long ago, one just closed, three building (at 72, 48 and 15 minutes),
//            the rest still to start
//   done     every city closed, waiting on the global pick
//   picked   every city closed and the global 1st to 3rd published
// city=minute moves one city: minutes since its building started, or minutes until it starts when negative.
//   london=30 (counts hidden), london=62 (counts just shown, judges in), london=86 (the last minutes), london=-10
//
// Everything it makes has an address ending in @hackday.test. The tests' places Tokyo and Berlin (supabase/seed.sql)
// are removed, since the site does not draw them; `npx supabase db reset` brings them back.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { env } from './env.mjs';

env(); // stops here unless .env.local points at the local stack

const args = process.argv.slice(2);
const MODE = args.find((a) => !a.includes('=')) || 'mix';
if (!['before', 'mix', 'done', 'picked'].includes(MODE)) { console.error('Moment: before, mix, done or picked.'); process.exit(2); }
const EV = 'builder-day-2026';
const CITIES = ['seoul', 'singapore', 'peshawar', 'nouakchott', 'london', 'rosario', 'santiago', 'manta', 'new-york', 'toronto', 'san-salvador', 'austin', 'mexico-city', 'san-francisco'];
// minutes since building started (a number), or minutes until the planned start (negative)
const AT = MODE === 'mix' ? [330, 270, 200, 95, 72, 48, 15, -20, -45, -90, -150, -210, -270, -330]
  : MODE === 'before' ? CITIES.map((_, i) => -20 - i * 25)
  : CITIES.map((_, i) => 460 - i * 26);
for (const a of args.filter((x) => x.includes('='))) {
  const [id, m] = a.split('='), i = CITIES.indexOf(id);
  if (i < 0 || !Number.isFinite(+m)) { console.error('Unknown ' + a + '. Cities: ' + CITIES.join(', ')); process.exit(2); }
  AT[i] = +m;
}

const pics = ['bazaar-map', 'beach-clean', 'bike-lock', 'bus-buddy', 'ceviche-spot', 'chai-split', 'choir-finder', 'crate-digger', 'desk-radio', 'exam-buddy', 'fridge-log', 'gig-map', 'kopi-order', 'library-seat', 'lunch-lottery', 'night-market', 'pixel-garden'];
const names = ['Bazaar Map', 'Beach Clean', 'Bike Lock', 'Bus Buddy', 'Ceviche Spot', 'Chai Split', 'Choir Finder', 'Crate Digger', 'Desk Radio', 'Exam Buddy', 'Fridge Log', 'Gig Map', 'Kopi Order', 'Library Seat', 'Lunch Lottery', 'Night Market', 'Pixel Garden'];
const pitches = ['Find stalls by what they sell, live.', 'Log the litter you pick up, as a team.', 'Share a bike lock code that expires.', 'Who is on your bus, right now.', 'The best ceviche near you, rated by taste.', 'Split chai rounds fairly.', 'Choirs looking for your voice part.', 'Dig through record crates by mood.', 'A radio station for your desk neighbours.', 'Find a study buddy for the same exam.', 'What is in the office fridge, and whose.', 'Gigs on a map, tonight only.', 'Order kopi for the whole table.', 'Free library seats, live.', 'Lunch with a random teammate.', 'Night market stalls on one map.', 'A garden that grows from your commits.'];
const last = ['Ito', 'Okafor', 'Silva', 'Novak', 'Haddad', 'Kim', 'Moreau', 'Reyes', 'Patel', 'Larsen', 'Costa', 'Nguyen', 'Weber', 'Rossi', 'Adeyemi', 'Sato', 'Jansen'];
let r = 11; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const ago = (m) => `(now() - interval '${m.toFixed(2)} minutes')`;
const pid = (e) => `(select id from people where email=${q(e)})`;
const mine = `(select id from people where email like 'bd.%@hackday.test')`;
const inBD = `(select id from entries where event=${q(EV)})`;
const out = ['begin;'];

// the tests' places
const T = `('tokyo','berlin')`, inT = `(select id from entries where city in ${T})`;
out.push(`delete from reactions where entry in ${inT};`, `delete from votes where entry in ${inT};`, `delete from entry_checks where entry in ${inT};`,
  `delete from tally where entry in ${inT};`, `delete from entries where city in ${T};`, `delete from passes where city in ${T};`,
  `delete from roles where city in ${T};`, `delete from stage where city in ${T};`, `delete from scenes where city in ${T};`,
  `delete from log where city in ${T};`, `delete from cities where id in ${T};`);
// what an earlier run made
out.push(`delete from pick where event=${q(EV)};`);
out.push(`delete from reactions where entry in ${inBD};`, `delete from votes where entry in ${inBD};`, `delete from entry_checks where entry in ${inBD};`);
out.push(`delete from tally where entry in ${inBD};`, `delete from entries where event=${q(EV)};`);
out.push(`delete from reactions where person in ${mine};`, `delete from votes where person in ${mine};`);
out.push(`delete from roles where person in ${mine};`, `delete from passes where person in ${mine};`, `delete from people where email like 'bd.%@hackday.test';`);
// the day pages open (the gate), and the global pick unpublished
out.push(`update events set open='open', picks_shown_at=null where id=${q(EV)};`);

const top = []; // each closed city's first, for the pick
CITIES.forEach((city, ci) => {
  const M = AT[ci];
  if (M < 0) {
    out.push(`update cities set planned_start=now() + interval '${-M} minutes', build_start=null, build_end=null, vote_end=null, submissions_paused=false, voting_paused=false where id=${q(city)};`);
    return;
  }
  const start = ago(M);
  out.push(`update cities set planned_start=${start}, build_start=${start}, build_end=${start} + interval '90 minutes', vote_end=${start} + interval '90 minutes', submissions_paused=false, voting_paused=false where id=${q(city)};`);
  const now = Math.min(M, 90); // the minutes of the block that have passed
  const n = 6 + (ci % 4);
  const ents = [];
  for (let k = 0; k < n; k++) {
    const p = (ci * 5 + k) % pics.length, at = 12 + k * Math.max(1, (Math.min(now, 88) - 14) / n);
    if (at > now) break;
    const email = `bd.${city}.${k}@hackday.test`;
    out.push(`insert into people (email, name) values (${q(email)}, ${q(names[p].split(' ')[0] + ' ' + last[(p + ci) % last.length])});`);
    out.push(`insert into passes (person, city, event, source, list_email, checked_in_at, checked_in_how) values (${pid(email)}, ${q(city)}, ${q(EV)}, 'luma', ${q(email)}, ${ago(M + 10)}, 'host');`);
    const clip = city === 'london' && k === 1; // one entry with a screen recording, to see the clip play
    ents.push({ slug: pics[p], w: 1 + ((k * 7 + ci) % 6), at });
    out.push(`insert into entries (held_at, city, event, owner, slug, name, pitch, url, repo, picture, clip, favicon, products, created_at, updated_at, via) values (null, ${q(city)}, ${q(EV)}, ${pid(email)}, ${q(pics[p])}, ${q(names[p])}, ${q(pitches[p])}, ${q(clip ? 'https://supabase.com/launch-week' : 'https://' + pics[p] + '.vercel.app')}, ${q('https://github.com/example/' + pics[p])}, ${q(clip ? '/sample/shot.jpg' : '/sample/projects/' + pics[p] + '.jpg')}, ${clip ? q('/sample/clip.mp4') : 'null'}, ${clip ? q('/sample/icon.png') : 'null'}, array['database','auth']::text[], ${ago(M - at)}, ${ago(M - at)}, ${q(k % 3 ? 'web' : 'editor')});`);
  }
  const eid = (slug) => `(select id from entries where city=${q(city)} and slug=${q(slug)})`;
  // public votes from minute 14 (the counts stay hidden to 60), weighted so each city has an order
  const voters = 25 + ((ci * 13) % 40);
  const tallies = new Map();
  for (let v = 0; v < voters; v++) {
    const email = `bd.${city}.v${v}@hackday.test`;
    out.push(`insert into people (email, name) values (${q(email)}, null);`);
    const seen = new Set();
    for (let j = 0; j < 1 + Math.floor(rnd() * 3); j++) {
      const m = 14 + rnd() * (now - 14); const open = ents.filter((x) => x.at < m); if (!open.length) continue;
      let s = open.reduce((a, b) => a + b.w, 0) * rnd(), pick = open[0];
      for (const x of open) { s -= x.w; if (s <= 0) { pick = x; break; } }
      if (seen.has(pick.slug)) continue; seen.add(pick.slug);
      tallies.set(pick.slug, (tallies.get(pick.slug) || 0) + 1);
      out.push(`insert into votes (entry, person, kind, n, created_at) values (${eid(pick.slug)}, ${pid(email)}, 'public', 1, ${ago(M - m)});`);
      if (rnd() < 0.5) out.push(`insert into reactions (entry, person, kind, created_at) values (${eid(pick.slug)}, ${pid(email)}, ${q(['fire', 'mind', 'love', 'lol', 'clap', 'ship'][Math.floor(rnd() * 6)])}, ${ago(M - m)}) on conflict do nothing;`);
    }
  }
  // two judges per city after minute 60, 10 votes each worth 5
  if (now > 60 && ents.length > 2) for (let j = 0; j < 2; j++) {
    const email = `bd.${city}.judge${j}@hackday.test`;
    out.push(`insert into people (email, name) values (${q(email)}, ${q('Judge ' + (j + 1) + ' ' + city)});`);
    out.push(`insert into roles (person, role, event, city, budget) values (${pid(email)}, 'judge', ${q(EV)}, ${q(city)}, 10);`);
    const given = [[ents[(j + ci) % ents.length], 4], [ents[(j + ci + 2) % ents.length], 3]];
    for (const [e, k] of given) { tallies.set(e.slug, (tallies.get(e.slug) || 0) + k * 5); out.push(`insert into votes (entry, person, kind, n, created_at) values (${eid(e.slug)}, ${pid(email)}, 'judge', ${k}, ${ago(M - 61 - j)});`); }
  }
  // one entry whose checks need a host's look, where a city has enough
  if (ents.length > 4) out.push(`insert into entry_checks (entry, score, signals, notes, checked_at) values (${eid(ents[3].slug)}, 0.45, ${q(JSON.stringify([{ id: 'no-supabase', w: 0.45, say: 'The page called no Supabase project while it was captured.' }]))}::jsonb, '[]'::jsonb, now());`);
  const best = [...tallies].sort((a, b) => b[1] - a[1])[0];
  if (M >= 90 && best) top.push({ city, slug: best[0], v: best[1] });
});
if (MODE === 'picked') {
  top.sort((a, b) => b.v - a.v).slice(0, 3).forEach((t, i) =>
    out.push(`insert into pick (event, place, entry) values (${q(EV)}, ${i + 1}, (select id from entries where city=${q(t.city)} and slug=${q(t.slug)}));`));
  out.push(`update events set picks_shown_at=now() where id=${q(EV)};`);
}
// a host and a scout for London and a super admin, to sign in as (the stand-in sign-in at /dev/sign-in)
for (const [email, name, role, city] of [['bd.host.london@hackday.test', 'London host', 'host', 'london'], ['bd.scout.london@hackday.test', 'London scout', 'scout', 'london'], ['bd.admin@hackday.test', 'Admin', 'super', null]]) {
  out.push(`insert into people (email, name) values (${q(email)}, ${q(name)});`);
  out.push(`insert into roles (person, role, event, city, budget) values (${pid(email)}, ${q(role)}, ${role === 'super' ? 'null' : q(EV)}, ${city ? q(city) : 'null'}, 50);`);
}
out.push('commit;');

// the local stack's database container is named after the project id in supabase/config.toml
const conf = readFileSync(path.resolve(import.meta.dirname, '../config.toml'), 'utf8');
const id = conf.match(/^project_id\s*=\s*"([^"]+)"/m)?.[1] || 'hackday';
const run = spawnSync('docker', ['exec', '-i', 'supabase_db_' + id, 'psql', '-U', 'postgres', '-q', '-v', 'ON_ERROR_STOP=1'], { input: out.join('\n'), encoding: 'utf8' });
if (run.status !== 0) { console.error(run.stderr || run.error?.message || 'psql failed'); process.exit(1); }
const live = CITIES.filter((_, i) => AT[i] >= 0 && AT[i] < 90).map((c) => c + ' ' + AT[CITIES.indexOf(c)] + ' min');
console.log('Seeded: ' + MODE + '. Building now: ' + (live.join(', ') || 'none') + '.');
console.log('Reload the pages. The day snapshots are kept for up to a minute; the desk updates at once.');
