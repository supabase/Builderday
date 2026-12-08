'use client';
import { useState } from 'react';
import { at } from '@/lib/routes';
import { ArrowLink } from '@/components/shared/arrow-link';
import { FAQ } from '@/lib/info/faq';

/* Questions: the seven as an open table (question left, answer right, a rule between rows, one column on a phone),
   each row with its own anchor. Lab modes: an index (the questions as a list, one answer shown at a time), and
   reveal (each answer stays covered until its question is pressed). Every answer is in the page's HTML in every
   mode. */

const slug = (q: string) => 'q-' + q.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/* the way on to the whole FAQ and the rules, under any Questions section */
export function QuestionsMore() {
  return (
    <p className="pf-faq-more">
      <ArrowLink href={at('/faq')}>See more questions</ArrowLink>
      <ArrowLink href={at('/rules')}>Read the rules</ArrowLink>
    </p>
  );
}

/* the landing page's Questions: the first few basics from the FAQ (lib/info/faq.ts), then the way on to all of them */
const BASICS = ['What is Builder Day?', 'Do I need to be a developer?', 'What does it cost?', 'What do I need to bring?'];
const plain = (t: string) => t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
export function FoldFaq() {
  const how = FAQ.flatMap((g) => g.items).filter((x) => BASICS.indexOf(x.q) >= 0)
    .map((x): [string, string] => [x.q, x.a.filter((b): b is string => typeof b === 'string').map(plain).join(' ')]);
  return (
    <section id="questions" className="pf-part pf-q" data-part="questions" aria-labelledby="questions-h">
      <h2 id="questions-h" className="pf-h">Questions</h2>
      <FoldQuestions how={how} mode="open" />
      <QuestionsMore />
    </section>
  );
}

export function FoldQuestions({ how, mode }: { how: [string, string][]; mode: 'open' | 'index' | 'reveal' }) {
  const [sel, setSel] = useState(0), [open, setOpen] = useState<Set<number>>(() => new Set());
  if (mode === 'index') {
    return (
      <div className="pf-qi">
        <ul className="pf-qi-list">
          {how.map(([q], i) => <li key={q}><button type="button" aria-pressed={i === sel} aria-controls="pf-qi-a" onClick={() => setSel(i)}>{q}</button></li>)}
        </ul>
        <div id="pf-qi-a" className="pf-qi-a" aria-live="polite">
          {how.map(([q, a], i) => <div key={q} id={slug(q)} hidden={i !== sel}><h3>{q}</h3><p>{a}</p></div>)}
        </div>
      </div>
    );
  }
  return (
    <dl className="pf-faq" data-mode={mode}>
      {how.map(([q, a], i) => (
        <div key={q} id={slug(q)} className="pf-faq-row" data-shut={mode === 'reveal' && !open.has(i) ? '' : undefined}>
          <dt>{mode === 'reveal'
            ? <button type="button" aria-expanded={open.has(i)} onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>{q}</button>
            : q}</dt>
          <dd>{a}</dd>
        </div>
      ))}
    </dl>
  );
}
