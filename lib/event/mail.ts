/* mail.ts: the three emails, as words. Plain sentences, one link each, the city and its local time in the subject.
   Pure, so the desk's outbox can show exactly what was (or would have been) sent. The words become a
   letter here; lib/email/layout.ts sets the letter in the saved look (saved/email.config.json).

   code      your six-digit code, with a link that does the same (only while the email sign-in switch is on)
   role      you are a host or a scout, with the desk link
   claim     a six-digit code to the address a place is listed under, when a Supabase account adds that address
   Nothing goes out when someone registers on Luma (owner, 2026-11-25): they sign in with Supabase and find their place. */
import { CITIES, EVENT } from '@/lib/day-data';
import { CODE } from '@/lib/places';
import { layout, type Letter } from '@/lib/email/layout';
import { clampEmail, type EmailLook } from '@/lib/email/look';
import saved from '@/saved/email.config.json';

export type Template = 'code' | 'role' | 'claim';

export type MailData = {
  city?: string;          /* the city's name */
  when?: string;          /* the start in the city's own time, "09:00 on 10 December" */
  link?: string;          /* the one link */
  code?: string;          /* six digits */
  role?: 'host' | 'scout' | 'super';
  name?: string;          /* the person's public name, when known */
  account?: string;       /* claim: the email of the account asking for the place */
  roles?: string;         /* claim: the desk roles under this email, in words ("host for London") */
};
export type Mail = { subject: string; text: string; html: string };

const ROLE: Record<string, string> = { host: 'a host', scout: 'a scout', super: 'a super admin' };
const SAVED = clampEmail(saved as Partial<EmailLook>);
const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const DAY = EVENT.day + ' ' + MON[EVENT.month - 1];

/* the city's id from its name (the outbox stores the name), for the globe and the three letters */
const idOf = (name?: string) => (name ? CITIES.find((c) => c.name === name)?.id ?? null : null);

function letter(t: Template, d: MailData): Letter {
  const city = d.city || 'your city', id = idOf(d.city), code3 = id ? CODE[id] : '';
  const hi = d.name ? 'Hi ' + d.name + ', ' : '';
  const time = d.when ? d.when.split(' on ')[0] : '';
  const stub = (k: string) => [EVENT.name, ...(d.city ? [d.city] : []), DAY + (time ? ' ' + time : ''), k].filter(Boolean);
  const board = (status: string) => (d.city ? { city: d.city, code: code3 || '—', starts: time ? time + ' local' : DAY, status } : undefined);
  /* the scouts' votes open scoutAt minutes after building starts. The host starts building in the room, often after
     the doors open, so the time is said in minutes, never as a clock time */
  const opens = () => {
    const at = EVENT.scoutAt ?? EVENT.publicAt;
    return at ? ' ' + at + ' minutes after your host starts building' : '';
  };
  const why = (s: string) => s + ' ' + EVENT.name + ', ' + EVENT.day + ' December ' + EVENT.year + '.';
  switch (t) {
    case 'code': return {
      subject: (d.code ? d.code + ' is your code' : 'Your code') + ' for ' + EVENT.name,
      pre: 'Type it in the sign-in sheet. It works for an hour.',
      word: d.code || 'IN', stub: [EVENT.name, DAY, 'Sign in'],
      head: 'Your sign-in code', code: d.code || '',
      lines: ['Type it in the sign-in sheet. It works for an hour.'],
      link: d.link ? { href: d.link, label: 'Sign in with a link instead' } : undefined,
      after: ['If you did not ask for a code, ignore this email.'],
      why: why('Someone asked to sign in with this email at'),
    };
    case 'role': {
      const role = d.role || 'host';
      return {
        subject: 'You are ' + ROLE[role] + (d.city ? ' for ' + d.city : '') + ' at ' + EVENT.name,
        pre: 'You were added as ' + ROLE[role] + (d.city ? ' for ' + d.city : ' for every city') + '.',
        word: role === 'super' ? 'DESK' : role.toUpperCase(), stub: stub(role === 'scout' ? 'Scout' : role === 'super' ? 'Desk' : 'Host'), board: board(role === 'scout' ? 'Scout' : 'Host'),
        head: hi + (hi ? 'you' : 'You') + ' were added as ' + ROLE[role] + (d.city ? ' for ' + d.city : ' for every city') + '.',
        /* Builder Day: a scout votes like everyone, with the same Vote key and the same votes, each counting more */
        lines: [role === 'scout' ? 'You vote on the city page with the Vote key, like everyone: ' + (EVENT.voteBudget ?? 'unlimited') + ' votes in a city, one per project' + (EVENT.scoutWeight > 1 ? ', and each of yours counts ' + EVENT.scoutWeight + ' times' : '') + '. Voting opens on the city pages' + (opens() || ' when your host starts building') + '. Only you know you are a scout.'
          : 'The desk is where you run the day: the guest list, the entries, the stage and the door.',
          'Sign in with the Supabase account that uses this email. Does yours use another? Sign in with it, open your account and add this email there.'],
        link: d.link ? { href: d.link, label: role === 'scout' ? 'Open ' + (d.city || 'the cities') : 'Open the desk' } : undefined,
        why: why('You are getting this because this email was added to the team for'),
      };
    }
    case 'claim': {
      /* what moves with the code: the place in a city, the desk roles, or both */
      const place = d.city ? 'your place in ' + city : '', roles = d.roles ? 'your role as ' + d.roles : '';
      const what = [place, roles].filter(Boolean).join(' and ') || 'your place';
      const What = what[0].toUpperCase() + what.slice(1);
      return {
        subject: (d.code ? d.code + ' is your code' : 'Your code') + ' to add this email to your account',
        pre: What + (place && roles ? ' are' : ' is') + ' under this email. The code works for 15 minutes.',
        word: d.code || 'ADD', stub: stub('Add email'), board: board('Add email'),
        head: 'Your code to add this email', code: d.code || '',
        lines: [(d.account || 'Someone signed in to Supabase') + ' asked to add this email to their Supabase account. ' + What + ' would move with it.',
          'If that was you, type the code on the page that asked for it. It works for 15 minutes.'],
        after: ['If it was not you, ignore this email. Nothing moves.'],
        why: why(What + (place && roles ? ' are' : ' is') + ' under this email at'),
      };
    }
  }
}

/* the email as sent: the letter in the saved look (or the lab's), the globe facing the city */
export function render(t: Template, d: MailData, look: EmailLook = SAVED): Mail {
  const l = letter(t, d), { html, text } = layout(l, look, idOf(d.city));
  return { subject: l.subject, html, text };
}
