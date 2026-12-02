import { pageMeta } from '@/lib/meta';
import { InCard } from '@/components/forms/in-card';
import { FormsProvider } from '@/components/forms/forms-provider';
import { Connect } from '@/components/forms/connect';
import { EVENT } from '@/lib/day-data';
import { backendOn } from '@/lib/server/env';
import { appAt, checkAsk, clientLabel } from '@/lib/server/oauth';

export const metadata = { ...pageMeta('Connect your editor · ' + EVENT.name, 'Sign in to let your editor submit to ' + EVENT.name + '.'), robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

/* /oauth/authorize: an editor's sign-in (lib/server/oauth.ts). It names the editor and where the answer goes, asks the
   person to sign in if they are not, and waits for Allow. Errors that come before the editor's redirect is checked
   stay here. */
type Q = Record<string, string | string[] | undefined>;
export default async function Authorize({ searchParams }: { searchParams: Promise<Q> }) {
  const raw = await searchParams, q: Record<string, string> = {};
  Object.entries(raw).forEach(([k, v]) => { if (typeof v === 'string') q[k] = v; });
  if (!backendOn()) return <InCard word="Editor" title="Not open here" text="Signing in from an editor is not open on this site." />;
  const a = await checkAsk(q);
  if (!a.ok) return (
    <InCard word="Editor" title="This sign-in can’t go on" text={a.error}>
      {a.back ? <a className="fm-b w-full" href={a.back}>Back to your editor</a> : null}
    </InCard>
  );
  let to = '', web = false;
  const app = appAt(a.ask.r);
  if (app) to = app;
  else try { const u = new URL(a.ask.r); web = u.protocol === 'https:' && !/^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname); to = u.protocol === 'https:' ? u.host : /^(127\.0\.0\.1|localhost|\[::1\])$/.test(u.hostname) ? 'this computer' : u.protocol.replace(':', ''); } catch { to = ''; }
  return <FormsProvider live signin><Connect editor={clientLabel(a.client, a.ask.r)} to={to} web={web} ask={a.sealed} /></FormsProvider>;
}
