/* npx tsx --test lib/event/tools.test.ts */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toolOf, sortCommits } from './tools';

/* identities as the agents write them (each agent's docs, issue trackers and real commits) */
const AGENTS: [string, { login?: string | null; name?: string; email?: string }][] = [
  /* Claude Code on the web, as a Seoul entry's commits on the day (login claude) */
  ['Claude', { login: null, name: 'Claude', email: 'noreply@anthropic.com' }],
  ['Claude', { login: 'claude', name: 'Claude', email: 'noreply@anthropic.com' }],
  /* GitHub has tied noreply@anthropic.com to unrelated accounts: the email still decides */
  ['Claude', { login: 'Panchajanya1999', name: 'Claude', email: 'noreply@anthropic.com' }],
  ['Claude', { login: 'cjsys-ux', name: 'Claude Code', email: 'claude-code@anthropic.com' }],
  ['Claude', { login: null, name: 'Claude Opus 4.5', email: 'noreply@anthropic.com' }],
  ['Claude', { login: 'claude[bot]', name: 'claude[bot]', email: '209825114+claude[bot]@users.noreply.github.com' }],
  ['Copilot', { login: 'Copilot', name: 'copilot-swe-agent[bot]', email: '198982749+Copilot@users.noreply.github.com' }],
  ['Copilot', { login: null, name: 'copilot-swe-agent[bot]', email: '198982749+Copilot@users.noreply.github.com' }],
  ['Cursor', { login: 'cursoragent', name: 'Cursor Agent', email: 'cursoragent@cursor.com' }],
  ['Cursor', { login: null, name: 'Cursor Agent', email: 'cursoragent@cursor.com' }],
  ['Codex', { login: null, name: 'Codex', email: 'codex@openai.com' }],
  /* Codex as a Seoul entry's commits on the day: GitHub ties the address to an unrelated account, codex */
  ['Codex', { login: 'codex', name: 'Codex', email: 'codex@users.noreply.github.com' }],
  ['Codex', { login: null, name: 'someone', email: 'codex@users.noreply.github.com' }],
  ['Codex', { login: 'chatgpt-codex-connector[bot]', name: 'chatgpt-codex-connector[bot]', email: '199175422+chatgpt-codex-connector[bot]@users.noreply.github.com' }],
  ['Devin', { login: 'devin-ai-integration[bot]', name: 'devin-ai-integration[bot]', email: '158243242+devin-ai-integration[bot]@users.noreply.github.com' }],
  ['Devin', { login: null, name: 'Devin AI', email: 'devin@cognition.ai' }],
  ['aider', { login: null, name: 'Ada Lovelace (aider)', email: 'ada@example.com' }],
  ['Jules', { login: 'google-labs-jules[bot]', name: 'google-labs-jules[bot]', email: '161369871+google-labs-jules[bot]@users.noreply.github.com' }],
  ['Lovable', { login: 'lovable-dev[bot]', name: 'lovable-dev[bot]', email: '180405335+lovable-dev[bot]@users.noreply.github.com' }],
  ['Lovable', { login: 'gpt-engineer-app[bot]', name: 'gpt-engineer-app[bot]', email: '159125892+gpt-engineer-app[bot]@users.noreply.github.com' }],
  ['v0', { login: 'v0[bot]', name: 'v0[bot]', email: '175036219+v0[bot]@users.noreply.github.com' }],
  ['Replit', { login: null, name: 'ada', email: '12345678-ada@users.noreply.replit.com' }],
  ['Amp', { login: null, name: 'Amp', email: 'amp@ampcode.com' }],
  ['OpenHands', { login: 'openhands-agent', name: 'openhands', email: 'openhands@all-hands.dev' }],
  ['Windsurf', { login: null, name: 'Cascade', email: 'cascade@windsurf.com' }],
  ['Gemini', { login: null, name: 'Gemini CLI', email: 'gemini-cli@example.com' }],
  ['Kiro', { login: null, name: 'Kiro', email: 'agent@kiro.dev' }],
  ['Droid', { login: 'factory-droid[bot]', name: 'Factory Droid', email: 'droid@factory.ai' }],
  ['Augment', { login: null, name: 'Augment Agent', email: 'agent@augmentcode.com' }],
  ['GitHub Actions', { login: 'github-actions[bot]', name: 'github-actions[bot]', email: '41898282+github-actions[bot]@users.noreply.github.com' }],
  ['Vercel', { login: 'vercel[bot]', name: 'vercel[bot]', email: '35613825+vercel[bot]@users.noreply.github.com' }],
  ['Dependabot', { login: 'dependabot[bot]', name: 'dependabot[bot]', email: '49699333+dependabot[bot]@users.noreply.github.com' }],
  ['a bot', { login: 'some-new-agent[bot]', name: 'some-new-agent[bot]', email: '1+some-new-agent[bot]@users.noreply.github.com' }],
];

/* people: none of them is a tool, even with a name close to one */
const PEOPLE: { login?: string | null; name?: string; email?: string }[] = [
  { login: 'claudedupont', name: 'Claude Dupont', email: 'claude.dupont@gmail.com' },
  { login: 'claude', name: 'Claude Monet', email: 'claude@monet.fr' },
  { login: null, name: 'Claudia', email: 'claudia@example.com' },
  { login: 'devinsmith', name: 'Devin Smith', email: 'devin@smith.dev' },
  { login: 'ampersand', name: 'Amparo', email: 'amparo@example.com' },
  { login: 'droidfan', name: 'Droidfan', email: 'droid@fan.io' },
  { login: 'someone', name: 'Someone at OpenAI', email: 'someone@openai.com' },
  { login: 'someone2', name: 'Someone at Anthropic', email: 'someone@anthropic.com' },
  { login: 'jules-verne', name: 'Jules Verne', email: 'jules@verne.fr' },
  { login: 'copilotfan', name: 'Pilot', email: 'pilot@example.com' },
  { login: null, name: 'Jane Doe', email: 'jane@example.com' },
];

test('every coding agent and bot is a tool', () => {
  for (const [tool, a] of AGENTS) assert.equal(toolOf(a), tool, JSON.stringify(a));
});

test('people are never tools', () => {
  for (const a of PEOPLE) assert.equal(toolOf(a), null, JSON.stringify(a));
});

test('empty or missing fields are a person', () => {
  assert.equal(toolOf({}), null);
  assert.equal(toolOf({ login: '', name: ' ', email: '' }), null);
});

const START = Date.parse('2026-12-10T19:30:00Z'), EARLY = 15 * 60000;
const at = (min: number) => new Date(START + min * 60000).toISOString();
const c = (login: string | null, name: string, email: string, min: number) => ({ author: login ? { login } : null, commit: { author: { name, email, date: at(min) } } });
const ME = new Set(['ada']);

test('the screenshot: a builder and Claude Code on the web committing by itself is not "someone else"', () => {
  const list = [
    c('ada', 'Ada', 'ada@example.com', 2),
    c('claude', 'Claude', 'noreply@anthropic.com', 20),
    c(null, 'Claude', 'noreply@anthropic.com', 25),
    c('ada', 'Ada', 'ada@example.com', 40),
    c('cursoragent', 'Cursor Agent', 'cursoragent@cursor.com', 50),
    c('Copilot', 'copilot-swe-agent[bot]', '198982749+Copilot@users.noreply.github.com', 60),
  ];
  const s = sortCommits(list, ME, START - EARLY);
  assert.deepEqual(s.others, []);
  assert.deepEqual(s.tools, [['Claude', 2], ['Cursor', 1], ['Copilot', 1]]);
  assert.ok(s.marks.every((m) => m.mine), 'every dot is filled on the desk');
  assert.equal(s.ownOld + s.foreignOld, 0);
});

test('a second person is still flagged next to the agents', () => {
  const list = [c('ada', 'Ada', 'ada@example.com', 2), c('claude', 'Claude', 'noreply@anthropic.com', 20), c('bob', 'Bob', 'bob@example.com', 30), c(null, 'Carol', 'carol@example.com', 31)];
  const s = sortCommits(list, ME, START - EARLY);
  assert.deepEqual(s.others, ['bob', 'Carol']);
  assert.deepEqual(s.tools, [['Claude', 1]]);
  assert.deepEqual(s.marks.map((m) => m.mine), [true, true, false, false]);
});

test('an email GitHub tied to the builder counts as theirs, even without a login', () => {
  const list = [c('ada', 'Ada', 'ada@work.com', 2), c(null, 'Ada', 'ada@work.com', 5)];
  const s = sortCommits(list, ME, START - EARLY);
  assert.deepEqual(s.others, []);
  assert.deepEqual(s.tools, []);
});

test('old commits: the builder’s own, other people’s, and an agent’s before the start', () => {
  const list = [c('ada', 'Ada', 'ada@example.com', -60), c('bob', 'Bob', 'bob@example.com', -90), c(null, 'Claude', 'noreply@anthropic.com', -120), c('ada', 'Ada', 'ada@example.com', 10)];
  const s = sortCommits(list, ME, START - EARLY);
  assert.equal(s.ownOld, 1);
  assert.equal(s.foreignOld, 1);
  assert.deepEqual(s.foreignBy, ['bob']);
  assert.equal(s.firstOld, START - 90 * 60000);
  /* an agent's old commit is not someone else's history, and not counted as a tool commit of the day */
  assert.deepEqual(s.tools, []);
});

test('within the early margin is the day', () => {
  const s = sortCommits([c(null, 'Claude', 'noreply@anthropic.com', -10), c('bob', 'Bob', 'bob@example.com', -14)], ME, START - EARLY);
  assert.deepEqual(s.tools, [['Claude', 1]]);
  assert.deepEqual(s.others, ['bob']);
  assert.equal(s.foreignOld, 0);
});

test('a fork’s older commits are its parent’s', () => {
  const s = sortCommits([c('bob', 'Bob', 'bob@example.com', -600), c('ada', 'Ada', 'ada@example.com', 5)], ME, START - EARLY, true);
  assert.equal(s.foreignOld, 0);
  assert.equal(s.ownOld, 0);
  assert.equal(s.marks.length, 2);
});

test('commits without a date are skipped', () => {
  const s = sortCommits([{ author: { login: 'bob' }, commit: { author: { name: 'Bob', email: 'bob@example.com' } } }], ME, START - EARLY);
  assert.deepEqual(s, { marks: [], ownOld: 0, foreignOld: 0, firstOld: Infinity, foreignBy: [], others: [], tools: [] });
});

/* authors with no GitHub login (a git email not on their account), as on the day */
test('no login, the name is the owner’s login: the builder (andreusxcarvalho/supacity)', () => {
  const me = new Set(['andreusxcarvalho']);
  const list = [1, 8, 15, 20, 25].map((m) => c(null, 'andreusxcarvalho', 'andreus8376@gmail.com', m));
  const s = sortCommits(list, me, START - EARLY);
  assert.deepEqual(s.others, []);
  assert.ok(s.marks.every((m) => m.mine));
});

test('no login, the name spelled another way still names the login', () => {
  const cases: [string, string, string][] = [
    ['shaikhsharukh', 'Sharukh Shaikh', 'sharukh@mail.com'],
    ['shubham000000', 'shubham', 's@x.com'],
    ['misolove', 'misolove-gsuda', 'm@x.com'],
    ['johnjheejin', 'Heejin Jeong', 'hj@x.com'],
    ['ada', 'A', '123+ada@users.noreply.github.com'],
    ['lovelace', 'A L', 'lovelace@work.com'],
  ];
  for (const [login, name, email] of cases) {
    const s = sortCommits([c(null, name, email, 5), c('stranger', 'Stranger', 'st@x.com', 9)], new Set([login]), START - EARLY);
    assert.deepEqual(s.others, ['stranger'], login + ' / ' + name);
  }
});

test('no login and nothing like the builder, but the only author of the day: the builder', () => {
  const s = sortCommits([c(null, 'Weng Siong', 'ws@mail.com', 5), c(null, 'Weng Siong', 'ws@mail.com', 30)], new Set(['dylon-chan']), START - EARLY);
  assert.deepEqual(s.others, []);
});

test('the only-author rule never covers a second person or a known one', () => {
  /* two unlinked authors: neither is known to be the builder */
  const two = sortCommits([c(null, 'Weng Siong', 'ws@mail.com', 5), c(null, 'Bob', 'bob@mail.com', 9)], new Set(['dylon-chan']), START - EARLY);
  assert.deepEqual(two.others.sort(), ['Bob', 'Weng Siong']);
  /* the builder commits by login too: an unlinked stranger stays someone else */
  const known = sortCommits([c('ada', 'Ada', 'ada@x.com', 5), c(null, 'Bob', 'bob@mail.com', 9)], ME, START - EARLY);
  assert.deepEqual(known.others, ['Bob']);
  /* someone with their own GitHub login is never the builder */
  const linked = sortCommits([c('muhammadhassan253', 'M H', 'mh@x.com', 5)], new Set(['ayazahmad01']), START - EARLY);
  assert.deepEqual(linked.others, ['muhammadhassan253']);
});

test('short or generic words do not match a login', () => {
  const s = sortCommits([c(null, 'Bob', 'me@x.com', 5), c('ada', 'Ada', 'ada@x.com', 6)], new Set(['ada', 'bobby-tables']), START - EARLY);
  assert.deepEqual(s.others, ['Bob']);
});

test('a second account named after the builder’s login is theirs; a short or unlike one is not', () => {
  const s = sortCommits([c('misolove-gsuda', 'HyuckJae Lee', 'h@x.com', 5)], new Set(['misolove']), START - EARLY);
  assert.deepEqual(s.others, []);
  const t = sortCommits([c('adam', 'Adam', 'a@x.com', 5), c('ada', 'Ada', 'ada@x.com', 6)], ME, START - EARLY);
  assert.deepEqual(t.others, ['adam']);
});

/* one person's laptop and GitHub account, flagged as two people on the day (2026-12-10) */
test('an unlinked commit that shares an address with the builder’s is theirs (jngyoo/parsel)', () => {
  const s = sortCommits([
    c('jngyoo', 'jngyoo', 'ujin.jg@gmail.com', 5),
    c(null, 'jngyoo', 'jeong-yujin@jeong-yujin-ui-MacBookAir-2.local', 9),
    c(null, '정유진', 'jeong-yujin@jeong-yujin-ui-MacBookAir-2.local', 12),
  ], new Set(['jngyoo']), START - EARLY);
  assert.deepEqual(s.others, []);
});

test('an unlinked commit with the builder’s name on another address is theirs (w3njun/armchair-var)', () => {
  const s = sortCommits([c('w3njun', 'Xavier Liew', 'liewxavier@gmail.com', 5), c(null, 'Xavier Liew', 'liewxavier@outlook.com', 9)], new Set(['w3njun']), START - EARLY);
  assert.deepEqual(s.others, []);
});

test('an unlinked name inside the builder’s address is theirs (letstakeabreak/room-select-star)', () => {
  const s = sortCommits([c('letstakeabreak', 'Aaron Ko', 'kogibeom12@gmail.com', 5), c(null, 'gibeom', 'gibeom@example.com', 9)], new Set(['letstakeabreak']), START - EARLY);
  assert.deepEqual(s.others, []);
});

test('GitHub’s bare noreply address is no login (sofyan985/dr-dr)', () => {
  const s = sortCommits([c('noreply', 'Dot Media', 'noreply@users.noreply.github.com', 5)], new Set(['sofyan985']), START - EARLY);
  assert.deepEqual(s.others, []);
});

test('nothing shared with the builder stays someone else', () => {
  const s = sortCommits([c('fr0zen3301', 'X', 'rikudosanin@icloud.com', 5), c(null, 'Khamidullo', 'obukisan17@gmail.com', 9)], new Set(['fr0zen3301']), START - EARLY);
  assert.deepEqual(s.others, ['Khamidullo']);
  const t = sortCommits([c('ada', 'Ada', 'ada@x.com', 5), c(null, 'Bob', 'bob@x.com', 9), c(null, 'Ada', 'ada@home.com', 10)], ME, START - EARLY);
  assert.deepEqual(t.others, ['Bob']);
});
