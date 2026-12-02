import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cardImage, type CardData } from '@/lib/card/card';
import type { CardLook } from '@/lib/card/look';

/* GET /dev/card?l=<look as JSON>&s=<sample>: the share card for the bench (/dev/cards), drawn from a look that is not
   saved yet and a made-up project. Development only. */
const shot = () => 'data:image/jpeg;base64,' + readFileSync(join(process.cwd(), 'public/sample/shot.jpg')).toString('base64');
const SAMPLES: { label: string; data: () => CardData }[] = [
  { label: 'Voting closed: 1st', data: () => ({ name: 'Gig map', pitch: 'Every gig in town on one map, updated as venues post.', handle: 'ana', city: 'seoul', cityName: 'Seoul', place: 1, of: 24, votes: 126, shot: shot() }) },
  { label: 'Live, no screenshot yet', data: () => ({ name: 'Gig map', pitch: 'Every gig in town on one map, updated as venues post.', handle: 'ana', city: 'seoul', cityName: 'Seoul' }) },
  { label: 'Live, a long name', data: () => ({ name: 'Queue for Night Shifts and Weekend Rotas', pitch: 'Swap a shift in two taps.', handle: 'jintar_k', city: 'rosario', cityName: 'Rosario', shot: shot() }) },
  { label: 'Voting closed: in the final', data: () => ({ name: 'Tide table', pitch: 'Surf times for the whole coast.', handle: 'maria', city: 'manta', cityName: 'Manta', place: 2, of: 18, votes: 88, status: 'In the final', shot: shot() }) },
];

export async function GET(req: Request) {
  if (process.env.NODE_ENV === 'production') return new Response('Not found', { status: 404 });
  const q = new URL(req.url).searchParams;
  let look: Partial<CardLook> = {}; try { look = JSON.parse(q.get('l') || '{}'); } catch { /* the saved look's defaults */ }
  const s = SAMPLES[Math.max(0, Math.min(SAMPLES.length - 1, Number(q.get('s')) || 0))];
  return cardImage(s.data(), look);
}
