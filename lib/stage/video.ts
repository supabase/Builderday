/* The founders' intro message on the stage (owner, 2026-12-08): one video, with its captions in English, Spanish or French.
   The files live in the public `stage-video` bucket (supabase/scripts/upload-intro-video.mjs puts them there), never
   in the repo. Each city plays the language it speaks; a host can change it on the desk. Pure. */

export type VideoLang = 'en' | 'es' | 'fr';
export const VIDEO_LANGS: [VideoLang, string][] = [['en', 'English'], ['es', 'Spanish'], ['fr', 'French']];
export const isVideoLang = (v: unknown): v is VideoLang => v === 'en' || v === 'es' || v === 'fr';

/* the places that speak Spanish or French; every other place plays the English captions */
const SPEAKS: Record<string, VideoLang> = {
  rosario: 'es', santiago: 'es', manta: 'es', 'san-salvador': 'es', 'mexico-city': 'es',
  nouakchott: 'fr',
};
export const langOf = (city: string): VideoLang => SPEAKS[city] ?? 'en';

/* the file of a language, as the bucket serves it */
export const INTRO_FILE = (lang: VideoLang) => 'intro/founders-intro-' + lang + '.mp4';
export function introUrl(lang: VideoLang): string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  return base + '/storage/v1/object/public/stage-video/' + INTRO_FILE(lang);
}
