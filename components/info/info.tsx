/* The text pages (the FAQ, the rules): one reading column, the contents beside it on a wide window (and under the
   title on a phone), every heading its own address. Server-rendered; only the contents' "you are here" is client. */
import type { ReactNode } from 'react';
import Link from 'next/link';
import { at, away, newTab } from '@/lib/routes';
import { MCP_ON } from '@/lib/hackday-server';
import type { Block } from '@/lib/info/blocks';
import { InfoContents } from './contents';
import { ArrowLink, BackLink } from '@/components/shared/arrow-link';
import './info.css';

/* a paragraph's text with its [words](address) links; an address starting with / is this site's own page */
function Rich({ t }: { t: string }) {
  const out: ReactNode[] = [], re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(t))) {
    if (m.index > last) out.push(t.slice(last, m.index));
    const href = m[2].startsWith('/') ? at(m[2]) : m[2];
    out.push(<a key={m.index} href={href} {...away(href)}>{m[1]}<span className="sr-only">{newTab(href)}</span></a>);
    last = m.index + m[0].length;
  }
  if (last < t.length) out.push(t.slice(last));
  return <>{out}</>;
}

export const shown = <T extends { when?: 'mcp' }>(x: T) => !x.when || MCP_ON;

export function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((b, i) => <BlockView key={i} b={b} />)}</>;
}
function BlockView({ b }: { b: Block }) {
  if (typeof b === 'string') return <p><Rich t={b} /></p>;
  if ('when' in b) return MCP_ON ? <BlockView b={b.then} /> : null;
  if ('list' in b) return <ul>{b.list.map((x) => <li key={x}><Rich t={x} /></li>)}</ul>;
  return (
    <div className="inf-table" role="region" aria-label={b.table.head.join(' and ')} tabIndex={0}>
      <table>
        <thead><tr><th scope="col">{b.table.head[0]}</th><th scope="col">{b.table.head[1]}</th></tr></thead>
        <tbody>{b.table.rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{v}</td></tr>)}</tbody>
      </table>
    </div>
  );
}

/* a heading that is its own link, so any question or rule can be shared by its address */
export function Anchor({ id, level, children }: { id: string; level: 2 | 3; children: ReactNode }) {
  const H = level === 2 ? 'h2' : 'h3';
  return <H id={id} className="inf-anchor"><a href={'#' + id}>{children}</a></H>;
}

export function InfoPage({ title, lede, other, parts, children }: { title: string; lede: string; other: { href: string; words: string }; parts: { id: string; title: string }[]; children: ReactNode }) {
  return (
    <div className="inf">
      <main className="inf-main">
        <p className="inf-back"><BackLink href="/">Supabase Builder Day</BackLink></p>
        <header className="inf-head">
          <h1>{title}</h1>
          <p className="inf-lede">{lede}</p>
          <p className="inf-other"><ArrowLink href={other.href} inSite>{other.words}</ArrowLink></p>
        </header>
        <InfoContents parts={parts} />
        <div className="inf-body">{children}</div>
        <p className="inf-foot">Still not sure? Ask your host on the day, or read the <Link href="/code-of-conduct">Code of Conduct</Link>.</p>
      </main>
    </div>
  );
}
