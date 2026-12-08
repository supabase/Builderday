/* The stage's shapes, as the two tables hold them: a city's deck is rows of `scenes`, and
   what is on the wall now is one `stage` row per city. Both drivers (the local one for the lab, the Realtime one for
   the real pages) move the same shapes, so the wall and the remote never know which one they are on. Pure. */

export type SceneKind =
  | 'doors' | 'welcome' | 'speaker' | 'question' | 'needs' | 'tour' | 'say' | 'line' | 'deadline' | 'rules' | 'prizes' | 'submit' | 'questions'
  | 'building' | 'voting' | 'showcase' | 'top3' | 'final'
  /* the Supabase tour (what Supabase is, proven by the event's own data) and How it works (the block on its timeline) */
  | 'supabase' | 'how'
  /* a host's own slides: words (a heading and up to three lines), a link (opens in a new tab while the wall holds a
     card), and a product (a Supabase product's name, one line, a picture, and its link as a QR) */
  | 'words' | 'link' | 'product'
  /* a platform-tour chapter (components/tour, lib/tour/slides.ts) */
  | 'chapter'
  /* The founders' intro message, between Doors and Welcome (lib/stage/video.ts) */
  | 'video';


export type SceneData = {
  /* welcome: the hosts' names */ hosts?: string[];
  /* speaker */ name?: string; role?: string; line?: string; picture?: string;
  /* words */ heading?: string; lines?: string[];
  /* link */ url?: string; label?: string;
  /* product: heading (its name), line, picture, and url (shown as a QR on the wall) */
  /* video: the language of its captions */ lang?: 'en' | 'es' | 'fr';
  /* a city may name the tool on the wall ("your editor" when unset) */ editor?: string;
  /* chapter: which platform-tour chapter (lib/tour/content.ts slug) */ chapter?: string;
};

/* a row of `scenes` */
export type SceneRow = { id: string; city: string; position: number; kind: SceneKind; title: string; data: SceneData; notes: string; hidden: boolean };

/* the `timer` json on the stage row. ends_at and paused_left are the plan's (the talk timer of the top 3); the rest
   are this build's, kept in the same json until the row has columns of its own:
   - qr: the QR shown over any scene;
   - deadline: the deadline the wall said when it flipped (scene 9), in ms; Start building ends there;
   - view: what the building and voting boards show (null: they take turns);
   - show: the project the showcase is on, counted by the host's presses (null: it walks them on its own). */
export type BoardView = 'arrivals' | 'pulse' | 'top10' | 'chart' | 'moments' | 'world';
export const BOARD_VIEWS: [BoardView, string][] = [['arrivals', 'Latest'], ['pulse', 'Pulse'], ['top10', 'Top 10'], ['chart', 'Chart'], ['moments', 'Moments'], ['world', 'Cities']];
/* Live's views: auto (the wall moves between them), overview, chart, ranking, spot (one project) */
export type LiveView = 'auto' | 'overview' | 'chart' | 'ranking' | 'spot';
export const LIVE_VIEWS: [LiveView, string][] = [['auto', 'Auto'], ['overview', 'Overview'], ['chart', 'Chart'], ['ranking', 'Ranking'], ['spot', 'Spotlight']];
/* live: the view a host set (null or auto: the wall's own); pick: the project a host put in the spotlight (its id), and
   when (it lets go after a minute) */
export type StageTimer = { ends_at?: number | null; paused_left?: number | null; qr?: boolean; deadline?: number | null; view?: BoardView | null; show?: number | null; live?: LiveView | null; pick?: string | null; pick_at?: number | null;
  /* a tour key pressed on the remote's copy of the wall: the wall presses its own key n, once, if it still shows that scene */
  press?: { n: number; at: number; scene: string | null } | null };

/* the `stage` row */
export type StageRow = { city: string; scene: string; step: number; timer: StageTimer; chart_on: boolean; blank: boolean; updated_at: number; updated_by: string | null };

/* the live times on the city row, as ms (the host sets them by starting the clock); planned_start is what the pages
   show before. room_code is what the wall shows beside the QR. */
export type CityLive = {
  id: string; planned_start: number; build_min: number; vote_after: number;
  build_start: number | null; build_end: number | null; vote_end: number | null;
  room_code: string | null; submissions_paused: boolean; voting_paused: boolean;
  /* the door's two counts for Doors ("142 on the list, 61 here"); null where the backend has none */
  listed: number | null; here: number | null;
  /* the place's partners on the foot band ("Hosted by supabase × …"), in order; empty: Supabase alone */
  partners?: Partner[];
  /* the place's time zone from its row (IANA); Builder Day's cities also have theirs in the code (lib/places.ts) */
  zone?: string | null;
};

/* what a screen or a remote is told: the deck, the row, the city, and how the link is doing */
export type Link = 'local' | 'live' | 'connecting' | 'reconnecting' | 'off';
export type StageSnap = { deck: SceneRow[]; row: StageRow; city: CityLive; link: Link; screens: number; can: { drive: boolean; super: boolean } };

/* what a press asks for */
/* where the wall was when a key was pressed: a press made on an old view (two remotes, a slow link) is refused */
export type Seen = { scene: string | null; step: number };
export type StageAction =
  | { t: 'next' } | { t: 'back' } | { t: 'jump'; i: number }
  | { t: 'blank' } | { t: 'qr' } | { t: 'chart' }
  | { t: 'start' } | { t: 'add'; min: number } | { t: 'close' }
  | { t: 'talk' }
  | { t: 'view'; v: BoardView | null } | { t: 'show'; d: -1 | 0 | 1 }
  | { t: 'live'; v: LiveView } | { t: 'pick'; id: string | null }
  | { t: 'press'; n: number };

/* a partner on the foot band: its name (the logo's alt) and its logo, an app path or a full address, in its own colours */
/* h: the logo's height beside Supabase's 40 px lockup, as the city covers set it (DevKorea 40, Dreambase 21) */
export type Partner = { name: string; logo: string; h?: number };
/* how many partners a place shows after Supabase, as on Luma; the stage, the desk and the server keep to it */
export const MAX_PARTNERS = 2;
