import type { Metadata } from 'next';
import { EVENT } from '@/lib/day-data';
import { pageMeta } from '@/lib/meta';
import { RULES_PAGE } from '@/lib/info/rules';
import { Anchor, Blocks, InfoPage } from '@/components/info/info';

const TITLE = `Rules · ${EVENT.name}`;
const DESCRIPTION = 'The Builder Day rules: who can take part, the 90 minutes, what you build and submit, voting, the pitch round, prizes and fair play.';
export const metadata: Metadata = pageMeta(TITLE, DESCRIPTION);

/* The rules, section by section, each with its own address. */
export default function Rules() {
  return (
    <InfoPage title="Rules" lede="How Builder Day works, in every city: who can take part, what you build, how votes count and who wins." other={{ href: '/faq', words: 'See all questions' }} parts={RULES_PAGE.map((s) => ({ id: s.id, title: s.title }))}>
      {RULES_PAGE.map((s) => (
        <section key={s.id} className="inf-sec" aria-labelledby={s.id}>
          <Anchor id={s.id} level={2}>{s.title}</Anchor>
          {s.lede ? <p className="inf-sec-lede">{s.lede}</p> : null}
          <Blocks blocks={s.body} />
        </section>
      ))}
    </InfoPage>
  );
}
