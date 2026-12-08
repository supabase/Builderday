import type { Metadata } from 'next';
import { EVENT } from '@/lib/day-data';
import { pageMeta } from '@/lib/meta';
import { FAQ } from '@/lib/info/faq';
import { Anchor, Blocks, InfoPage, shown } from '@/components/info/info';

const TITLE = `Questions · ${EVENT.name}`;
const DESCRIPTION = 'Every question about Builder Day: the day, building, submitting, voting, the pitches and prizes, and fair play.';
export const metadata: Metadata = pageMeta(TITLE, DESCRIPTION);

/* a question's address: its words, short */
const qid = (q: string) => q.toLowerCase().replace(/’/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 8).join('-');

/* The FAQ: every question in its group, each with its own address. The day pages' Questions link here. */
export default function Faq() {
  return (
    <InfoPage title="Questions" lede="Everything about Builder Day, from what it is to how the winner is picked." other={{ href: '/rules', words: 'Read the rules' }} parts={FAQ.map((g) => ({ id: g.id, title: g.title }))}>
      {FAQ.map((g) => (
        <section key={g.id} className="inf-sec" aria-labelledby={g.id}>
          <Anchor id={g.id} level={2}>{g.title}</Anchor>
          {g.lede ? <p className="inf-sec-lede">{g.lede}</p> : null}
          {g.items.filter(shown).map((x) => (
            <div key={x.q} className="inf-q">
              <Anchor id={qid(x.q)} level={3}>{x.q}</Anchor>
              <Blocks blocks={x.a} />
            </div>
          ))}
        </section>
      ))}
    </InfoPage>
  );
}
