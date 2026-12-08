import type { Metadata } from 'next';
import { BackLink } from '@/components/shared/arrow-link';
import { EVENT } from '@/lib/day-data';
import { pageMeta } from '@/lib/meta';
import './conduct.css';

const TITLE = `Code of Conduct · ${EVENT.name}`;
const DESCRIPTION = 'How we expect everyone to behave at Builder Day, in every city, and how to report a problem.';
export const metadata: Metadata = pageMeta(TITLE, DESCRIPTION);

const MAIL = 'community@supabase.com';
const mail = (subject: string) => `mailto:${MAIL}?subject=${encodeURIComponent(subject)}`;

/* The code of conduct: plain text on the page's ground, linked from every footer. */
export default function CodeOfConduct() {
  return (
    <main className="coc">
      <p className="coc-back"><BackLink href="/">{EVENT.name}</BackLink></p>
      <h1>Code of Conduct</h1>
      <p>
        Supabase is committed to creating events where participants feel welcome, respected, and safe. All attendees,
        speakers, sponsors, hosts, and staff are expected to behave professionally and courteously. This applies to Builder
        Day events in every city, including afterparties and event chats.
      </p>

      <h2>Expected behavior</h2>
      <ul>
        <li>Treat all participants with respect.</li>
        <li>Avoid disruptive, intimidating, or inappropriate behavior.</li>
        <li>Comply with all event and venue rules and instructions.</li>
      </ul>

      <h2>Unacceptable behavior</h2>
      <ul>
        <li>Harassment, threats, or discrimination of any kind.</li>
        <li>Disruptive or aggressive conduct.</li>
        <li>Inappropriate or unwanted physical or verbal attention.</li>
        <li>Photographing or recording someone who has asked not to be recorded.</li>
      </ul>
      <p>
        Supabase reserves the right to take any action deemed appropriate, including removal from the event without
        refund, in response to violations of this policy.
      </p>

      <h2>Media and photography</h2>
      <p>
        We may photograph and record Builder Day events and use this material for promotional or documentation purposes.
        If you prefer not to appear, tell us at registration or tell any staff member or host at the event. You don&rsquo;t
        need to give a reason. To ask us to remove a photo or recording of you, email{' '}
        <a href={mail('Photo removal request')}>{MAIL}</a> with the subject &ldquo;Photo removal request&rdquo;.
      </p>

      <h2>Virtual events and online conduct</h2>
      <p>
        This Code also applies to virtual event spaces, including livestreams, chats, forums, or video calls. Participants
        must:
      </p>
      <ul>
        <li>Use appropriate and respectful language.</li>
        <li>Not spam, troll, or derail discussions.</li>
        <li>Refrain from sharing screenshots or recordings without permission.</li>
      </ul>
      <p>Supabase may remove access for participants who violate these terms.</p>

      <h2>Reporting</h2>
      <p>
        If you experience or witness behavior that violates this Code of Conduct, tell a Supabase staff member or the event
        host, or email <a href={mail('Code of Conduct report')}>{MAIL}</a> at any time with the subject &ldquo;Code of
        Conduct report&rdquo;. If your concern is about a host or staff member, please use the email. We take every report
        seriously, share details only with the people who need them, and do not tolerate retaliation against anyone who
        reports.
      </p>
    </main>
  );
}
