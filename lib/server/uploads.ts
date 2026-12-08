/* Files the desk uploads for the stage: a speaker's or a product's picture, a partner's logo. One public bucket, `stage`
   (the wall reads them with no sign-in); only this server writes to it, after the desk has checked the person's role. */
import { admin } from './supabase';

export type StageFileKind = 'picture' | 'logo';
const TYPES: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const MAX = 5 * 1024 * 1024;

/* where the bucket's files are served from; an address starting here is one of ours */
export function stageFiles(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '') + '/storage/v1/object/public/stage/';
}

/* an SVG is only taken when it is a drawing: no scripts, no event handlers, nothing fetched from elsewhere */
function plainSvg(text: string): boolean {
  if (!/<svg[\s>]/i.test(text)) return false;
  return !/<script|<foreignObject|\son[a-z]+\s*=|javascript:|<iframe|<embed|<object|xlink:href\s*=\s*["']?(?!#)|\shref\s*=\s*["']?(?!#)/i.test(text);
}

export async function storeStageFile(city: string, kind: StageFileKind, file: File): Promise<{ url: string } | { error: string }> {
  const ext = TYPES[file.type];
  if (!ext || (ext === 'svg' && kind !== 'logo')) return { error: kind === 'logo' ? 'Use a PNG, JPEG, WebP or SVG file.' : 'Use a PNG, JPEG or WebP picture.' };
  if (file.size > MAX) return { error: 'That file is over 5 MB. Use a smaller one.' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === 'svg' && !plainSvg(new TextDecoder().decode(bytes))) return { error: 'That SVG has scripts or links in it. Export it again as a plain drawing, or use a PNG.' };
  const path = city + '/' + kind + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6) + '.' + ext;
  const db = admin(), { error } = await db.storage.from('stage').upload(path, bytes, { contentType: file.type, upsert: false, cacheControl: '31536000' });
  if (error) return { error: 'The file did not upload. Try again.' };
  return { url: db.storage.from('stage').getPublicUrl(path).data.publicUrl };
}
