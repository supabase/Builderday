'use client';
import { FoldQuestions, QuestionsMore } from '@/components/preview/fold/questions';
import { FAQ } from '@/lib/info/faq';
import type { Block } from '@/lib/info/blocks';
import { MCP_ON } from '@/lib/hackday-server';

/* Questions on the day pages, in the preview's open table: the ones people ask on the day, taken word for word from
   the FAQ (lib/info/faq.ts), so the two never say different things. The whole FAQ and the rules are a link away. */
const DAY = [
  'How does voting work?',
  'Who are the scouts?',
  'When can I see who is winning?',
  'What decides the top 3?',
  'Can I push to my repo after I submit?',
  'What happens at minute 90?',
  'When are the global winners announced?',
];

/* an answer as one paragraph: its links as their words, a list as its lines */
const plain = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
function text(blocks: Block[]): string {
  return blocks.map((b) => typeof b === 'string' ? plain(b) : 'list' in b ? b.list.map(plain).join(' ') : 'when' in b ? (MCP_ON ? text([b.then]) : '') : '').filter(Boolean).join(' ');
}
const HOW: [string, string][] = DAY.map((q) => FAQ.flatMap((g) => g.items).find((x) => x.q === q)).filter((x) => !!x)
  .map((x) => [x!.q, text(x!.a)]);

export function DayQuestions() {
  return (
    <section id="questions" className="pf-part pf-q oa-part" data-part="questions" aria-labelledby="questions-h">
      <h2 id="questions-h" className="pf-h">Questions</h2>
      <FoldQuestions how={HOW} mode="open" />
      <QuestionsMore />
    </section>
  );
}
