'use client';
import { Fragment, createContext, useCallback, useContext, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ShareProject } from '@/lib/forms';
import { emit, store, useDriver, type Entry } from './store';
import { useSigninOn } from './supabase';
import { SignInSheet, quickIn, type SignInOpts, type Who } from './sign-in-sheet';
import { SubmitSheet, type SubmitOpts } from './submit-sheet';
import { ShareSheet } from './share-sheet';
import { AccountSheet } from '@/components/account/account';

/* The forms a page can open: sign-in, the sign-in step before a vote, submit, share. Each returns a promise
   that settles when its sheet has closed, so a page asks and waits ("is this person a voter?") without knowing how
   the sheet works. The data goes through store.ts, the one boundary an API replaces later. */
export type Forms = {
  signIn: (o?: SignInOpts) => Promise<Who | null>;
  /* the account sheet (components/account): the place, the editor line, a different email, Sign out */
  account: (here?: string) => Promise<void>;
  ensureVoter: () => Promise<boolean>;
  submit: (o: SubmitOpts) => Promise<Entry | null>;
  share: (p: ShareProject) => Promise<void>;
  signOut: () => Promise<void>;
  reset: () => void;
};
const FormsContext = createContext<Forms | null>(null);
/* null outside a provider: a page without forms counts a vote locally */
export function useForms(): Forms | null { return useContext(FormsContext); }

type Open = { key: number; el: ReactElement };
/* live: the site has a backend and this is a real page, so the forms talk to the server (store.ts, live driver);
   otherwise they use the stand-in in the browser, as the labs always do. signin: signing in is on for the site
   (saved/fold.config.json); ?signin=1 turns it on for one tab (supabase.ts, useSigninOn) */
export function FormsProvider({ children, live = false, signin = false }: { children: ReactNode; live?: boolean; signin?: boolean }) {
  useDriver(live, useSigninOn(signin ? 'on' : 'off'));
  const [open, setOpen] = useState<Open[]>([]);
  const seq = useRef(0), signInRun = useRef<Promise<Who | null> | null>(null), submitRun = useRef<Promise<Entry | null> | null>(null);

  /* opens one sheet on top of any already open; settles with what the sheet hands back as it closes */
  const show = useCallback(<T,>(render: (done: (v: T) => void) => ReactElement): Promise<T> => new Promise<T>((resolve) => {
    const key = ++seq.current;
    const done = (v: T) => { setOpen((l) => l.filter((x) => x.key !== key)); resolve(v); };
    setOpen((l) => l.concat({ key, el: render(done) }));
  }), []);

  const forms = useMemo<Forms>(() => {
    /* signed in on supabase.com: in without a sheet if that takes a moment; if it takes longer, the sheet opens and shows
       "Signing you in…" (it finishes the same sign-in, shared in the store) */
    const quick = (o: SignInOpts): Promise<Who | null> => {
      const q = quickIn().catch(() => null);
      return Promise.race([q, new Promise<'slow'>((r) => window.setTimeout(() => r('slow'), 350))])
        .then((w) => (w && w !== 'slow' ? w : show<Who | null>((done) => <SignInSheet o={o} done={done} />)));
    };
    const emailStep = (o: SignInOpts): Promise<Who | null> => {
      const s = store.session(); if (s) return Promise.resolve({ handle: s.handle, email: s.email });
      if (signInRun.current) return signInRun.current;
      /* signed in on supabase.com already: in at once, no sheet; the sheet opens only when there is something to do */
      const run = quick(o).then((r) => { signInRun.current = null; return r; });
      signInRun.current = run; return run;
    };
    const share = (p: ShareProject) => show<void>((done) => <ShareSheet p={p} done={() => done()} />);
    const projectOf = (e: Entry): ShareProject => ({ name: e.name, pitch: e.pitch, handle: e.handle, city: e.city, cityName: e.cityName, slug: e.slug, picture: e.picture });
    const submit = (o: SubmitOpts): Promise<Entry | null> => {
      if (submitRun.current) return submitRun.current;
      /* Fix it, from a refused submit's steps: the sheet closes, then opens again on the form. It waits for this run to
         end (the sheet's exit done and the run let go), or the new open would find this one still running and do nothing */
      const again = () => { void run.then(() => { submit(o); }); };
      const run: Promise<Entry | null> = emailStep({ label: 'Submit', title: 'Sign in to submit your project', reason: 'Your entry belongs to your account, so only you can submit it.', city: o.city, cityName: o.cityName }).then((who) => (who ? show<Entry | null>((done) => <SubmitSheet o={o} who={who} done={done} again={again} share={(e) => { share(projectOf(e)); }} />) : null))
        .then((r) => { submitRun.current = null; return r; });
      submitRun.current = run; return run;
    };
    return {
      signIn: (o?: SignInOpts) => emailStep(o || {}),
      account: (here?: string) => show<void>((done) => <AccountSheet here={here} done={() => done()} />),
      ensureVoter: () => {
        const s = store.session(); if (s && s.voter) return Promise.resolve(true);
        const o: SignInOpts = { label: 'Vote', title: 'Sign in to vote', reason: 'One vote per project for each account.' };
        /* signed in but not yet confirmed as a voter: the email step runs anyway (emailStep would pass the session through) */
        if (s) return quick(o).then((r) => !!r);
        return emailStep(o).then((r) => !!r);
      },
      submit,
      share,
      signOut: () => store.signOut().then(emit),
      reset: () => { store.reset(); emit(); },
    };
  }, [show]);

  return (
    <FormsContext.Provider value={forms}>
      {children}
      {open.length ? createPortal(open.map((x) => <Fragment key={x.key}>{x.el}</Fragment>), document.body) : null}
    </FormsContext.Provider>
  );
}
