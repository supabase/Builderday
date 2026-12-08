'use client';
import { type CSSProperties, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { chapterOf } from '@/lib/tour/slides';
import { TOUR_DIAGRAM } from '@/lib/tour/diagram';
import type { TourChapter } from '@/lib/tour/types';
import { ProductBadge } from './badge';
import { StackBuild } from './stack-build';
import { PLACE, ZONE, localTime } from '@/lib/places';
import type { DuetPlace } from './proofs';
import { prefetchStats } from './proofs';
import { CustomerWall } from './proofs';
import { AuthProviders, AuthTableProof, TeamNotesProof, EnrichProof, IdentityProof, RealtimeDuet, StatsProof, StorageProof, StudioProof, TableProof, VectorProof, ComputeProof, MultigresProof } from './proofs';
import { loadFlowDiagram } from './flow-diagram-loader';
import { TourProvider } from './tenant';
import { useTour } from './session';
import { useTone } from '@/components/stage/tone';
import { Moves } from '@/components/shared/moves';
import './tour.css';

/* A platform-tour chapter as a slide on the wall: the console's chapter frame (badge, headline, the live proof),
   laid out at the wall's own size (its pixels, --px, as the wall's scenes are), in the tour's own styles (tour.css, scoped to
   .tour-root). The wall's presses step the chapter (lib/tour/slides.ts stepsOfChapter), as the arrow keys did in
   the console.
   The scene's data names the chapter: { chapter: 'database' }. */

/* the wall's own frame: the same margins as the wall's scenes, under the logo bar (components/stage/stage.css) */
const FRAME: CSSProperties = { position: 'absolute', inset: 0 };
const PAD: CSSProperties = { padding: 'calc(var(--sy) + 102 * var(--px)) var(--sx) var(--sy)' };
const FlowDiagram = dynamic(loadFlowDiagram, { ssr: false });

/* the wall's scene props this needs (components/stage/intro.tsx SceneProps) */
/* the chapters that read the tour project live; the rest (the opening build, the diagram) draw without it */
const LIVE = ['stats', 'table', 'auth-jwt', 'auth-select', 'storage', 'functions', 'realtime', 'vector', 'studio'];

type Props = { s: { data: { chapter?: string }; title: string }; step: number; city: { id: string } };

export function TourChapterScene({ s, step, city }: Props) {
  /* the wall's tone: dark, or the console's light projector theme */
  const tone = useTone();
  const chapter = chapterOf(s.data.chapter);
  const { tour, ready, session } = useTour(city.id);
  // the closing chapter's facts and logos load while the tour runs, so they are there when it arrives
  useEffect(() => { if (ready) void prefetchStats(); }, [ready]);
  return (
    <div className={'tour-root ' + (tone === 'light' ? 'projector' : 'dark')} style={{ position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 1 }} data-chapter={chapter?.slug}>
      <div style={FRAME}>
        {!chapter ? (
          <Note text={'No tour chapter called “' + (s.data.chapter ?? '') + '”.'} />
        ) : !ready && LIVE.includes(chapter.proof ?? '') ? null : !tour && LIVE.includes(chapter.proof ?? '') ? (
          <Note text="The platform tour’s Supabase project is not set up on this server." />
        ) : (
          <Moves><TourProvider tour={tour}>
            <main className="flex h-full flex-col" style={PAD}>
              {/* every chapter's title sits in the same spot: content runs from the top, and the badge row is kept
                  even when a chapter has no badge */}
              <div key={chapter.slug} className={'float-in' + (chapter.proof === 'stack-build' || chapter.proof === 'stats' ? ' my-auto' : '')}>
                {chapter.proof === 'stack-build' || chapter.proof === 'stats' ? null : (
                <header>
                  {chapter.product ? (
                    <span className="flex h-9 items-center gap-3">
                      <ProductBadge product={chapter.product} label={chapter.badge} />
                      {chapter.status ? <span className="rounded-full border px-2.5 py-0.5 font-mono text-xs text-foreground">{chapter.status}</span> : null}
                    </span>
                  ) : (
                    <span className="block h-9" aria-hidden />
                  )}
                  <h1 className="mt-4 max-w-4xl text-[calc(var(--px)*64)] leading-[1.1] tracking-[-0.015em] [text-wrap:balance]">{chapter.title}</h1>
                </header>
                )}
                {chapter.proof ? (
                  <div className={chapter.proof === 'stack-build' || chapter.proof === 'stats' ? '' : 'mt-8'}>
                    <Proof chapter={chapter} step={step} session={session} city={city.id} />
                  </div>
                ) : null}
              </div>
            </main>
          </TourProvider></Moves>
        )}
      </div>
    </div>
  );
}

function Proof({ chapter, step, session, city }: { chapter: TourChapter; step: number; session: string | null; city: string }) {
  switch (chapter.proof) {
    case 'stack-build': return <StackBuild step={step} opener={chapter.stack} />;
    case 'stats': return <StatsProof />;
    case 'customers': return <CustomerWall />;
    case 'table': return <TableProof sessionSlug={session} />;
    case 'auth-jwt':
      return (
        <div className="space-y-6">
          <AuthTableProof />
          <div className="pt-5"><AuthProviders /></div>
        </div>
      );
    case 'auth-select': return <TeamNotesProof />;
    case 'storage': return <StorageProof sessionSlug={session} />;
    case 'functions': return <EnrichProof sessionSlug={session} />;
    case 'realtime': return <RealtimeDuet sessionSlug={session} step={step} places={duetPlaces(city)} />;
    case 'vector': return <VectorProof />;
    case 'studio': return <StudioProof />;
    case 'compute': return <ComputeProof />;
    case 'multigres': return <MultigresProof step={step} />;
    case 'diagram': {
      const i = Math.min(step, TOUR_DIAGRAM.steps.length - 1), cur = TOUR_DIAGRAM.steps[i];
      return (
        <div className="flex flex-col gap-4">
          <div className="h-[calc(var(--px)*560)] overflow-hidden rounded-xl border"><FlowDiagram diagram={TOUR_DIAGRAM} step={cur} stepIndex={i} /></div>
          <p className="max-w-4xl text-lg leading-relaxed text-muted-foreground"><span className="font-medium text-foreground">{cur.title}. </span>{cur.narration}</p>
        </div>
      );
    }
    default: return null;
  }
}

function Note({ text }: { text: string }) {
  return <div className="flex h-full items-center justify-center px-16 text-center text-2xl text-muted-foreground">{text}</div>;
}

/* Realtime's two browsers: one here, one in the Builder Day city farthest away, each with its local time. */
function cityName(id: string) {
  const base = id === 'internal' ? 'london' : id;
  return base.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}
function duetPlaces(id: string): [DuetPlace, DuetPlace] {
  const here = PLACE[id] ?? PLACE.london;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dist = ([a, b]: [number, number]) =>
    Math.acos(Math.min(1, Math.sin(rad(here[0])) * Math.sin(rad(a)) + Math.cos(rad(here[0])) * Math.cos(rad(a)) * Math.cos(rad(b - here[1]))));
  const far = Object.keys(PLACE).filter((k) => k !== 'internal').sort((x, y) => dist(PLACE[y]) - dist(PLACE[x]))[0];
  const now = Date.now();
  const at = (c: string) => ({ name: cityName(c), time: localTime(ZONE[c] ? c : 'london', now) });
  return [at(id), at(far)];
}
