/* mail.ts: one send(), two drivers. Every email is a row in the outbox either way.
   - resend: when RESEND_API_KEY is set. The row ends 'sent' (with Resend's id) or 'failed' (with its error).
   - outbox: when it is not. The row ends 'not_sent'; the desk's Outbox shows it with Copy link, and with
     HACKDAY_DEV_MAIL=1 the development server prints it. With MAIL_CATCHER_URL set to the local stack's mail catcher
     (Mailpit, on this machine only), the email is also delivered there, to be read in a browser while building.
     A machine without the Resend key can never mail a real address.
   Supabase's own mail is never used: codes and links come from Auth's generateLink, the email is ours. */
import { render, type MailData, type Template } from '@/lib/event/mail';
import { admin } from './supabase';
import { devMail } from './env';
import { EVENT, RUN } from '@/lib/day-data';
import { isPersona } from '@/lib/test-run';

/* the local stack's mail catcher, and only when it is on this machine */
function catcher(): string | null {
  const u = (process.env.MAIL_CATCHER_URL || '').replace(/\/+$/, '');
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(u) ? u : null;
}
async function toCatcher(url: string, to: string, mail: { subject: string; text: string; html: string }) {
  try {
    await fetch(url + '/api/v1/send', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(2000),
      body: JSON.stringify({ From: { Email: 'desk@hackday.test', Name: EVENT.name }, To: [{ Email: to }], Subject: mail.subject, Text: mail.text, HTML: mail.html }),
    });
  } catch { /* the catcher is a convenience; the outbox row is the record */ }
}

export type Sent = { id: string; status: 'sent' | 'failed' | 'not_sent'; error?: string };
/* no key: the outbox only. A machine without the key mails no real address */
export const mailDriver = () => (process.env.RESEND_API_KEY ? 'resend' : 'outbox') as 'resend' | 'outbox';
/* the site sends only what one person asked for or needs: a sign-in or claim code, or their desk role (owner,
   2026-12-01). Nothing goes to many people at once, so nothing is held. */

export async function send(to: string, template: Template, data: MailData, city?: string | null): Promise<Sent> {
  const db = admin();
  const { data: row, error } = await db.from('outbox').insert({ to_email: to.toLowerCase(), template, data, city: city || null }).select('id').single();
  if (error || !row) throw new Error('The outbox refused the email: ' + (error?.message || 'no row'));
  const mail = render(template, data);

  /* the test run sends only the codes a tester asks for, to a real address: never a role email, never a made-up person */
  const testHold = RUN === 'test' && (template === 'role' || isPersona(to));
  if (mailDriver() === 'outbox' || testHold) {
    await db.from('outbox').update({ status: 'not_sent' }).eq('id', row.id);
    const c = catcher(); if (c) await toCatcher(c, to, mail);
    if (devMail()) console.log('[outbox] ' + template + ' to ' + to + ': ' + mail.subject + (data.link ? '\n         ' + data.link : ''));
    return { id: row.id, status: 'not_sent' };
  }

  try {
    /* Resend's sandbox sender delivers only to the account's owner: in production a missing MAIL_FROM is an error, not a silent drop */
    if (!process.env.MAIL_FROM && process.env.NODE_ENV === 'production') throw new Error('MAIL_FROM is not set');
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': row.id },
      body: JSON.stringify({ from: process.env.MAIL_FROM || EVENT.name + ' <onboarding@resend.dev>', to: [to], subject: mail.subject, text: mail.text, html: mail.html }),
      signal: AbortSignal.timeout(10000),
    });
    const j = await r.json().catch(() => ({})) as { id?: string; message?: string };
    if (!r.ok) throw new Error(j.message || 'Resend answered ' + r.status);
    await db.from('outbox').update({ status: 'sent', provider_id: j.id || null, sent_at: new Date().toISOString() }).eq('id', row.id);
    return { id: row.id, status: 'sent' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.from('outbox').update({ status: 'failed', error: msg.slice(0, 500) }).eq('id', row.id);
    return { id: row.id, status: 'failed', error: msg };
  }
}
