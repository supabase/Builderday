/* data.ts: sample content for the home and the city pages.

   PLACEHOLDER DATA. None of this is confirmed:
   - SAMPLE_PROJECTS: twenty sample projects. Names, pitches, handles, repos and demo links are made up. day-data.ts
     seeds every city's entries from this list in this order, so reordering it changes every city's winner. */

import { at } from './routes';

export type Project = {
  id: number;
  name: string;
  pitch: string;
  handle: string;
  repo: string;
  demo: string;
  /* generated in day-data.ts, not one of the twenty */
  gen?: boolean;
  /* a real screenshot URL, once there is one */
  image?: string;
  /* a live entry's stored slug: unique in its city, so two entries with the same name keep their own addresses */
  slug?: string;
  /* read from the demo page: its icon, a scroll clip, the Supabase products it called (keys, lib/reactions.ts) */
  favicon?: string; clip?: string; products?: string[];
  /* how long the clip runs, ms (from the page reader); the stage holds a project for one play of it */
  clipMs?: number;
  /* reactions by kind; undefined while hidden or on the sample day (which seeds its own) */
  reacts?: Partial<Record<string, number>>;
};

const ROWS: [string, string, string][] = [
  ['Rowboat', 'Natural-language migrations that diff and explain themselves', 'mara.dev'],
  ['Pulse Table', 'A spreadsheet where every cell is a Realtime channel', 'tomasz_k'],
  ['Keyring', 'Passkey-only auth starter with recovery that does not suck', 'ines.builds'],
  ['Shelf', 'S3-style bucket browser with versioned undo, in one file', 'kofi'],
  ['Lull', 'Edge function that turns your cron jobs into a calm daily brief', 'yuki.tables'],
  ['Vec Garden', 'Plant-care helper on pgvector and your own photos', 'noor.codes'],
  ['Wall of Hands', 'A live shared canvas for 1,000 cursors, throttled on purpose', 'lars.sh'],
  ['Rowlock', 'Visual RLS policy tester. Pick a user, see the rows', 'amara.xyz'],
  ['Tidepool', 'Turn a CSV into a typed API in about 30 seconds', 'jules_b'],
  ['Quill Mail', 'Magic links with a handwriting font and no tracking pixels', 'petra.dev'],
  ['Dropbox Jr', 'Resumable uploads that survive a train tunnel', 'hiro.ts'],
  ['Sentry Pup', 'Edge function that watches your logs and barks in plain English', 'bea.codes'],
  ['Cache Me', 'A playable explainer of what Postgres does with your query', 'omar.sql'],
  ['Jam Room', 'Presence-only music room, nothing is stored', 'sana.wav'],
  ['Echo', 'Voice notes that become searchable rows', 'ravi.m'],
  ['Tiny Vault', 'Secrets manager for solo devs, 90 lines of SQL', 'ada_l'],
  ['Lantern', 'Accessibility checker that files its own issues', 'elif.dev'],
  ['Plot Twist', 'Generates seed data that looks like a real startup', 'finn.dev'],
  ['Gatekeeper', 'Role-based access for hackathon demos, one toggle', 'zoe.tsx'],
  ['Bucket List', 'Public gallery of what people stored this week', 'leo.fm'],
];

export const SAMPLE_PROJECTS: Project[] = ROWS.map((r, i) => {
  const slug = r[0].toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return { id: i + 1, name: r[0], pitch: r[1], handle: r[2], repo: 'github.com/' + r[2].replace(/[^a-z0-9]/gi, '') + '/' + slug, demo: slug + '.vercel.app' };
});
/* what the capture reads from a demo page, from a real one (supabase.com/launch-week): the sample day gives it to each
   city's winner, so first place shows the still, the icon and the scroll clip */
export const SAMPLE_CAPTURE: Pick<Project, 'image' | 'favicon' | 'clip'> = { image: at('/sample/shot.jpg'), favicon: at('/sample/icon.png'), clip: at('/sample/clip.mp4') };
