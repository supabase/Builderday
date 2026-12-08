'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { StillSheet } from '@/components/forms/sheet';
import { SignInBody, signInArt, type SignInOpts } from '@/components/forms/sign-in-sheet';
import { SubmitForm, EntryCover, DoneView, GoneView, NotListedView, type SubmitLook } from '@/components/forms/submit-sheet';
import { CARD_RATIO, ShareBody, ShareCover } from '@/components/forms/share-sheet';
import { at as withBase } from '@/lib/routes';
import { AccountBody, accountArt } from '@/components/account/account';
import { PassBody, passFrame } from '@/components/air/city';
import { ArtLookProvider, useArtLook } from '@/components/forms/sheet-art';
import { PROJECT_LOOKS, type ProjectLook } from '@/components/forms/art-config';
import { useReacts } from '@/components/air/reacts';
import { DEF, world, type CityWorld, type Row } from '@/lib/city';
import { SAMPLE_CAPTURE, type Project } from '@/lib/data';
import type { Entry, Me } from '@/components/forms/store';
import { CITIES } from '@/lib/day-data';
import { testId } from '@/lib/test-run';
import '@/components/forms/forms.css';
import '@/components/board/board.css';
import '@/components/day/rank-view.css';
import '@/components/air/air.css';

/* Every sheet in every state, drawn by the real components with test data, at their real widths. The look of the
   stub is the saved one (saved/sheet.config.json). Nothing here sends anything: the presses do nothing or go nowhere. */

const KINDS: [string, string][] = [['project', 'Project'], ['signin', 'Sign in'], ['account', 'Account'], ['submit', 'Submit'], ['share', 'Share'], ['in', 'Sign-in pages']];
const noop = () => {};

function Card({ note, label, wide, art, cover, ratio, children }: { note: string; label: string; wide?: boolean; art?: Parameters<typeof StillSheet>[0]['art']; cover?: ReactNode; ratio?: number; children: ReactNode }) {
  return (
    <figure className="m-0 grid content-start gap-2">
      <figcaption className="max-w-[480px] font-mono text-xs leading-[1.5] text-ink-3">{note}</figcaption>
      <StillSheet label={label} wide={wide} art={art} cover={cover} ratio={ratio}>{children}</StillSheet>
    </figure>
  );
}

export function Gallery({ kind, look: asked }: { kind: string; look?: string }) {
  const saved = useArtLook(), look = PROJECT_LOOKS.includes(asked as ProjectLook) ? asked as ProjectLook : saved.project;
  return (
    <ArtLookProvider value={{ ...saved, project: look }}>
    <main className="min-h-dvh bg-ground px-4 py-8 text-ink md:px-8">
      <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm" aria-label="Sheets">
        <b className="font-medium">Every sheet</b>
        {KINDS.map(([k, t]) => <a key={k} href={'?kind=' + k} aria-current={k === kind ? 'page' : undefined} className={k === kind ? 'text-ink underline underline-offset-4' : 'text-ink-2'}>{t}</a>)}
        <a className="ml-auto text-ink-3" href="/dev/sheets">The stub’s knobs</a>
      </nav>
      {kind === 'project' ? <nav className="mt-3 flex gap-x-5 text-sm" aria-label="Project sheet look">
        {PROJECT_LOOKS.map((l) => <a key={l} href={'?kind=project&look=' + l} aria-current={l === look ? 'page' : undefined} className={l === look ? 'text-ink underline underline-offset-4' : 'text-ink-2'}>{l.charAt(0).toUpperCase() + l.slice(1)}{l === saved.project ? ' (saved)' : ''}</a>)}
      </nav> : null}
      <div className="mt-8 flex flex-wrap items-start gap-x-10 gap-y-12">
        {kind === 'project' ? <Projects /> : kind === 'signin' ? <SignIns /> : kind === 'account' ? <Accounts /> : kind === 'submit' ? <Submits /> : kind === 'share' ? <Shares /> : <InPages />}
      </div>
    </main>
    </ArtLookProvider>
  );
}

/* a city's id as this site has it: the test run's places are test-<city> */
function cid(id: string): string { return (CITIES.find((c) => c.id === id || c.id === testId(id)) ?? CITIES[0]).id; }

/* ---------- project: Rosario's sample day at several minutes ---------- */
const W0 = world({ ...DEF, city: cid('rosario') }, {});
const at = (m: number, voted: Record<string, 1> = {}): CityWorld => world({ ...DEF, city: cid('rosario'), now: W0.x.start + m }, voted);
const LONG: Partial<Project> = { name: 'Queue for Night Shifts and Weekend Rotas', pitch: 'A typed client that lets open-source maintainers hand the pager to whoever is awake, with a calm summary of what broke while they slept.' };
function rowOf(W: CityWorld, rank: number, p: Partial<Project> = {}, extra: Partial<Row> = {}): Row {
  const o = W.ranked[Math.min(rank, W.ranked.length) - 1] ?? W.rows[0];
  return { ...o, ...extra, p: { ...o.p, ...p } };
}
function Pass({ note, W, o, hidden, more }: { note: string; W: CityWorld; o: Row; hidden?: boolean; more?: boolean }) {
  const reacts = useReacts({ city: W.city.id, live: false, hidden: !!hidden, snapAt: null, ensure: () => Promise.resolve(true) });
  const look = useArtLook().project, f = passFrame(look, o, W);
  return (
    <Card note={note} label={W.city.name} wide art={f.art} cover={f.cover}>
      <PassBody o={o} W={W} vote={noop} hidden={!!hidden} reacts={reacts} look={look} more={more ? { href: '/city/' + W.city.id, words: 'All of ' + W.city.name } : undefined} />
    </Card>
  );
}
function Projects() {
  const early = at(30), open = at(50), shown = at(75), done = at(200);
  const cap = { ...SAMPLE_CAPTURE, products: ['database', 'auth', 'realtime'] };
  return (
    <>
      <Pass note="Building, counts hidden (minute 30). A drawn picture, no clip." W={early} o={rowOf(early, 3)} hidden />
      <Pass note="Votes hidden, voting open (minute 50). With the page's clip and products." W={open} o={rowOf(open, 1, cap)} hidden />
      <Pass note="Counts shown (minute 75): 1st, with scouts, clip, products." W={shown} o={rowOf(shown, 1, cap)} />
      <Pass note="Counts shown: 2nd, and you voted for it." W={at(75, {})} o={rowOf(shown, 2, {}, { mine: 1 })} />
      <Pass note="Counts shown: 11th, no picture, no products, no icon." W={shown} o={rowOf(shown, 11, { image: undefined, clip: undefined, favicon: undefined, products: [] })} />
      <Pass note="Long name and a 140-character pitch." W={shown} o={rowOf(shown, 4, LONG)} />
      <Pass note="Closed: the final count, 1st goes to the final." W={done} o={rowOf(done, 1, cap)} />
      <Pass note="Opened from the home (a way on to the city)." W={shown} o={rowOf(shown, 3, cap)} more />
    </>
  );
}

/* ---------- sign in ---------- */
const VOTE: SignInOpts = { label: 'Vote', title: 'Sign in to vote', reason: 'One vote per project for each account.', city: cid('london'), cityName: 'London' };
function SignIns() {
  const first = useRef<HTMLButtonElement | HTMLInputElement | null>(null);
  const S = (note: string, o: SignInOpts, look: Parameters<typeof SignInBody>[0]['look']) => <Card note={note} label={o.label || 'Sign in'} art={signInArt(o)}><SignInBody o={o} firstRef={first} onSignedIn={noop} look={look} /></Card>;
  return (
    <>
      {S('On supabase.com, signed out there.', {}, { mode: 'shared', acct: null })}
      {S('On supabase.com, signed in there: only if the instant sign-in has not finished as the sheet opens.', {}, { mode: 'shared', acct: { email: 'ana@example.com', token: '' } })}
      {S('Pressed Sign in: finishing in the new tab.', {}, { mode: 'shared', acct: null, waiting: true })}
      {S('Signed in there, but it did not go through here.', {}, { mode: 'shared', acct: { email: 'ana@example.com', token: '' }, err: 'Signing in did not go through. Try again.' })}
      {S('Back from the new tab, it failed.', {}, { mode: 'shared', acct: null, err: 'Signing in did not go through. Try again.' })}
      {S('Before a first vote, in London.', VOTE, { mode: 'shared', acct: null })}
      {S('Not on supabase.com (another address).', {}, { mode: 'away' })}
    </>
  );
}

/* ---------- account ---------- */
const ME: Me = {
  signedIn: true, email: 'ana@example.com', name: 'Ana', roles: [], entry: null, votes: {}, scouting: {}, editor: { url: 'https://zwyb.supabase.co/functions/v1/mcp/9f2c4a' },
  pass: { city: cid('london'), cityName: 'London', source: 'luma', checkedIn: false, start: '2026-12-10T18:00:00Z', offset: 0, editorSeen: null },
};
/* minutes from now, for a building that is on */
const SOON = (m: number) => new Date(Date.now() + m * 60000).toISOString();
function Accounts() {
  const A = (note: string, me: Me | null, extra: Partial<Parameters<typeof AccountBody>[0]> = {}) => <Card note={note} label="Your account" wide art={accountArt(me)}><AccountBody me={me} email={me?.email} onSignOut={noop} onSignIn={noop} {...extra} /></Card>;
  return (
    <>
      {A('1 · A voter before the day: signed in, no place.', { ...ME, pass: null, open: false }, { claimLook: 'closed' })}
      {A('2 · A voter on the day: signed in, no place.', { ...ME, pass: null, open: true }, { claimLook: 'closed' })}
      {A('3 · A builder before the day: on the list for London.', { ...ME, open: false })}
      {A('4 · A builder on the day: London building, checked in.', { ...ME, open: true, pass: { ...ME.pass!, checkedIn: true, start: SOON(-30), buildStart: SOON(-30) } })}
      {A('Signed out.', null)}
      {A('On the list for London, not checked in, editor not connected.', ME)}
      {A('Checked in, editor connected.', { ...ME, pass: { ...ME.pass!, checkedIn: true, editorSeen: '2026-12-09T14:02:00Z' } })}
      {A('A host for London.', { ...ME, roles: [{ id: 'r1', role: 'host', city: cid('london'), budget: 0 }] })}
      {A('Signed in, no place: the claim, closed.', { ...ME, pass: null }, { claimLook: 'closed' })}
      {A('Claim: the Luma email.', { ...ME, pass: null }, { claimLook: 'email' })}
      {A('Claim: the code.', { ...ME, pass: null }, { claimLook: 'code' })}
      {A('A place just moved here by a claim.', ME, { moved: { cityName: 'London', replaced: 'Toronto' } })}
    </>
  );
}

/* ---------- submit ---------- */
const WHO = { handle: 'ana', email: 'ana@example.com' };
const MINE: Entry = { id: 'e1', handle: 'ana', slug: 'gig-map', name: 'Gig map', pitch: 'Every gig in town on one map, updated as venues post.', repo: 'https://github.com/ana/gig-map', demo: 'https://gig-map.vercel.app', video: '', city: cid('manta'), cityName: 'Manta', deadline: '2026-12-10T17:00:00Z', picture: null, createdAt: '', updatedAt: '' };
/* your entry once in, as the page read it at the press */
const TAKEN: Entry = { ...MINE, handle: 'Ana Ruiz', createdAt: '2026-12-10T16:41:00Z', picture: SAMPLE_CAPTURE.image!, clip: SAMPLE_CAPTURE.clip!, favicon: SAMPLE_CAPTURE.favicon!, products: ['database', 'auth', 'realtime'] };
const FILLED = { demo: 'https://gig-map.vercel.app', repo: 'https://github.com/ana/gig-map', rules: true };
function Submits() {
  const r2 = useRef<HTMLInputElement>(null), r3 = useRef<HTMLButtonElement>(null);
  const o = { city: cid('manta'), cityName: 'Manta', deadline: '2026-12-10T17:00:00Z', off: -300 };
  const F = (note: string, look: SubmitLook, extra: { mine?: Entry | null; room?: boolean } = {}) => (
    <Card note={note} label={extra.mine ? 'Your entry · Manta' : 'Entry · Manta'} wide art={{ city: cid('manta') }} cover={extra.mine && (extra.mine.clip || extra.mine.picture) ? <EntryCover e={extra.mine} /> : undefined}>
      <SubmitForm o={o} who={WHO} mine={extra.mine ?? null} cityName="Manta" demoRef={r2} roomRef={r3} needRoom={!!extra.room} onSaved={noop} onDeleted={noop} onShare={noop} look={{ live: true, ...look }} />
    </Card>
  );
  return (
    <>
      {F('Not checked in yet: the door step.', {}, { room: true })}
      {F('Door step, pressed too early.', { hostSaid: 'Not yet. Show a host your email, then try again.' }, { room: true })}
      {F('A new entry, empty.', {})}
      {F('Reading the link to your app.', { f: { demo: FILLED.demo }, peek: { url: FILLED.demo, icon: '', title: '', desc: '', busy: true } })}
      {F('Filled, the link to your app read: the name it will show under.', { f: FILLED, peek: { url: FILLED.demo, icon: SAMPLE_CAPTURE.favicon!, title: 'Gig map · every gig in town', desc: 'Every gig in town on one map.', busy: false } })}
      {F('The page has no title: the entry gets a number.', { f: FILLED, peek: { url: FILLED.demo, icon: '', title: '', desc: '', busy: false } })}
      {F('Every field wrong.', { f: { demo: 'gig-map', repo: 'github.com/ana' }, err: { demo: 'Check the link to your app. Use a full address, like https://my-app.vercel.app.', repo: 'Use the GitHub link to the repo, like https://github.com/you/project.', rules: 'Check the box to confirm you built this during Builder Day.' } })}
      {F('Sending.', { f: FILLED, busy: true })}
      {F('Closed while filling it in.', { f: FILLED, closed: true })}
      {F('Your entry: the clip and what the page read, as voters see it.', {}, { mine: TAKEN })}
      {F('Your entry, still being checked: no Share, no city page link yet.', {}, { mine: { ...TAKEN, held: true } })}
      {F('Your entry, a still only (no clip).', {}, { mine: { ...TAKEN, clip: null, products: [] } })}
      {F('Your entry before its screenshot: the globe stub.', {}, { mine: MINE })}
      <Card note="Submitted." label="Submitted" wide art={{ city: cid('manta') }}><DoneView entry={MINE} cityName="Manta" again={noop} share={noop} /></Card>
      <Card note="Deleted." label="Entry" wide art={{ city: cid('manta') }}><GoneView cityName="Manta" /></Card>
      <Card note="Signed in, on no list." label="Entry" wide art={{}}><NotListedView /></Card>
    </>
  );
}

/* ---------- share ---------- */
/* the share body reads the page's colours as it mounts, so it is drawn in the browser only, as on the site */
function Shares() {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(true); }, []); // eslint-disable-line react-hooks/set-state-in-effect
  return on ? <ShareStates /> : null;
}
function ShareStates() {
  const l1 = useRef<HTMLButtonElement>(null);
  /* the cards come from the share card's bench (made-up projects; the gallery's slugs are not on the sample day) */
  const S = (note: string, p: Parameters<typeof ShareBody>[0]['p'], s: number) => <Card note={note} label="Share" wide cover={<ShareCover p={p} card={withBase('/dev/card?s=' + s)} />} ratio={CARD_RATIO}><ShareBody p={p} linkRef={l1} /></Card>;
  return (
    <>
      {S('With its picture (the screenshot of the preview).', { name: 'Gig map', pitch: 'Every gig in town on one map, updated as venues post.', handle: 'ana', city: cid('seoul'), cityName: 'Seoul', slug: 'gig-map', picture: SAMPLE_CAPTURE.image }, 0)}
      {S('Just submitted: the picture is still being taken.', { name: 'Gig map', handle: 'ana', city: cid('seoul'), cityName: 'Seoul', slug: 'gig-map' }, 1)}
      {S('A long name.', { name: LONG.name!, handle: 'jintar_k', city: cid('rosario'), cityName: 'Rosario', slug: 'queue', picture: SAMPLE_CAPTURE.image }, 2)}
    </>
  );
}

/* ---------- the sign-in pages: the real pages, framed ---------- */
function InPages() {
  const pages: [string, string][] = [['/in?e=used', 'A used or old link.'], ['/in?e=failed', 'Sign-in failed.'], ['/in?e=offline', 'Sign-in not open on this site.'], ['/in?e=supabase', 'An old personal link.'], ['/in?e=anything', 'An unknown code.'], ['/in/confirm?th=abc', 'From the code email: press to finish.'], ['/in/confirm', 'The email link without its code.']];
  return <>{pages.map(([u, n]) => (
    <figure key={u} className="m-0 grid gap-2"><figcaption className="font-mono text-xs text-ink-3">{n} {u}</figcaption>
      <iframe title={n} src={u} className="h-[640px] w-[600px] max-w-[calc(100vw-32px)] border border-[var(--c-line)]" loading="lazy" /></figure>
  ))}</>;
}
