'use client';
import { useRef, useState } from 'react';
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from '@ui-sdk/react/collapsible';
import { away } from '@/lib/routes';
import { MCP_ON, RULES } from '@/lib/hackday-server';
import { LUMA_LIVE, lumaHref } from '@/lib/luma';
import { EVENT } from '@/lib/day-data';
import { SupabaseMark } from '@/components/shared/supabase-mark';
import { useForms } from '@/components/forms/forms-provider';
import { useFormsState, useMe } from '@/components/forms/store';
import { useWrite } from './motion';
import { Away, EditorLine, Live } from './checklist';
import { TOOLS } from './prep';
import './checklist.css';

/* Get ready, short: one thing is needed before the day (a place on Luma's list), the day itself in two lines, and
   everything else folded into one optional head start. Signing in can wait for the door; the accounts and the editor
   line are there for whoever wants them, never as homework. `more` opens the head start from the start. With `signin`
   false the page offers no way to sign in: the head start keeps only the accounts, and everyone reads the signed-out page. */

export function FoldShort({ city, cityId, auto, step, more, signin = true }: { city: string; cityId: string; auto: boolean; step: number; more: 'closed' | 'open'; signin?: boolean }) {
  const forms = useForms(), fs = useFormsState(), signedIn = signin && fs.signedIn, me = useMe(), pass = signin ? me?.pass ?? null : null;
  const root = useRef<HTMLElement>(null);
  useWrite(root, auto ? step : 0, 0.15, auto);
  const [waiting, setWaiting] = useState(false);
  const placed = signedIn && !!pass, seen = pass?.editorSeen ?? null, mine = pass?.cityName || city;
  const signIn = () => { forms?.signIn({ title: 'Sign in to ' + EVENT.short }); };
  const account = () => { forms?.account('ready'); };
  const wait = auto ? '' : undefined;
  return (
    <section ref={root} id="ready" className="pf-part rd rd-short" data-part="ready" aria-labelledby="ready-h">
      <h2 id="ready-h" className="pf-h">Get ready</h2>
      <p className="rd-lede">One thing before the day. Everything else can wait until you’re there.</p>
      <ol className="rd-steps" data-sk-skip="">
        <li data-s={placed ? 'done' : 'now'} data-pf-wait={wait}>
          <span className="rd-tick" aria-hidden="true" />
          <div className="rd-step" data-me-dep="">
            <h3>{placed ? <>You’re on the list for {pass!.cityName}</> : <>Register for {city} on Luma</>}<span className="rd-vh">{placed ? ', done' : ', the one thing to do'}</span></h3>
            {placed
              ? <p className="rd-who">Signed in as <b>{fs.email}</b>. <button type="button" className="rd-link" onClick={account} aria-haspopup="dialog">Your account</button></p>
              : signedIn
              ? <><p className="rd-who">Signed in as <b>{fs.email}</b>, which isn’t on a list yet.</p>
                  <p className="rd-row">
                    {LUMA_LIVE ? <a className="rd-key" href={lumaHref(cityId)} {...away(lumaHref(cityId))}>Register on Luma<span className="rd-vh"> (opens in a new tab)</span></a> : null}
                    <button type="button" className="rd-link" onClick={account} aria-haspopup="dialog">Registered with another email?</button>
                  </p></>
              : <><p>Already registered? Then you’re set.</p>
                  {LUMA_LIVE ? <p className="rd-row"><a className="rd-key" href={lumaHref(cityId)} {...away(lumaHref(cityId))}>Register on Luma<span className="rd-vh"> (opens in a new tab)</span></a></p> : null}</>}
          </div>
        </li>
        <li data-s="later" data-pf-wait={wait}>
          <span className="rd-tick" aria-hidden="true" />
          <div className="rd-step">
            <h3>On the day</h3>
            <p>Bring your laptop. A host checks you in, you sign in with Supabase, build, and submit on {mine}’s page. Your repository:</p>
            <ul className="rd-rules">{RULES.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        </li>
      </ol>
      {/* the heading takes the page's screen and arrival like every section's; the steps under it stay plain (data-sk-skip).
         the head start: closed by default, so the section reads as two lines; native details, so it opens with the keyboard and a reader */}
      <Collapsible className="rd-more" data-sk-skip="" defaultOpen={more === 'open'} data-pf-wait={wait}>
        <CollapsibleTrigger className="rd-more-s"><span className="rd-more-t">A head start</span><span className="rd-more-k">Optional</span><span className="rd-more-x" aria-hidden="true" /></CollapsibleTrigger>
        <CollapsiblePanel className="rd-more-b" hiddenUntilFound><ul className="rd-extra">
          {signin ? <li style={{ ['--i' as string]: 0 }}>
            <div data-me-dep=""><h4>Sign in now</h4><p>{signedIn ? <>Done, as <b>{fs.email}</b>.</> : 'Saves a minute at the door.'}</p></div>
            {!signedIn && forms ? <button type="button" data-me-dep="" className="rd-sb" onClick={signIn} aria-haspopup="dialog"><span className="rd-sb-mark"><SupabaseMark /></span>Continue with Supabase</button> : null}
          </li> : null}
          <li style={{ ['--i' as string]: signin ? 1 : 0 }}>
            <div><h4>Have your accounts</h4><p>No time for sign-ups on the day.</p></div>
            <p className="rd-links">{TOOLS.map((t) => <a key={t.id} href={t.href} {...away(t.href)}><span className="rd-links-t">{t.name.replace(' project', '')}</span><Away /><span className="rd-vh"> (opens in a new tab)</span></a>)}</p>
          </li>
          {/* the editor server needs a sign-in, so it goes with it */}
          {signin && MCP_ON ? <li className="rd-extra-ed" style={{ ['--i' as string]: 2 }}>
            <div><h4>Submit from your editor</h4><p>The browser needs nothing. To submit by asking your editor instead, add the Builder Day server.</p></div>
            <div className="rd-extra-line">
              <EditorLine url={fs.editor} signedIn={signedIn} onCopy={() => setWaiting(true)} />
              {fs.editor ? <Live s={seen ? 'on' : waiting ? 'wait' : 'idle'} seen={seen} city={mine} /> : null}
            </div>
          </li> : null}
        </ul></CollapsiblePanel>
      </Collapsible>
    </section>
  );
}
