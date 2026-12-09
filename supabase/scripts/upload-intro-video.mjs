// upload-intro-video.mjs: puts the founders' intro message in the public `stage-video` bucket, one file per caption language
// (intro/founders-intro-en.mp4, -es, -fr), where the stage plays it from (lib/stage/video.ts). The files are made from the
// 4K masters at 1080p, about 45 MB each:
//   ffmpeg -i MASTER.mp4 -vf scale=1920:-2 -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -c:a aac -b:a 160k -movflags +faststart founders-intro-en.mp4
// Run against the local stack, or against production by setting SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY:
//   node supabase/scripts/upload-intro-video.mjs <folder with founders-intro-en.mp4, founders-intro-es.mp4, founders-intro-fr.mp4>
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { env } from './env.mjs';

const dir = process.argv[2];
if (!dir) { console.error('Name the folder with the three videos.'); process.exit(2); }
const e = process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
  ? { NEXT_PUBLIC_SUPABASE_URL: process.env.SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY }
  : env();
const base = e.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, '');
for (const lang of ['en', 'es', 'fr']) {
  const name = 'founders-intro-' + lang + '.mp4', body = await readFile(join(dir, name));
  const r = await fetch(base + '/storage/v1/object/stage-video/intro/' + name, {
    method: 'POST',
    headers: { apikey: e.SUPABASE_SERVICE_ROLE_KEY, Authorization: 'Bearer ' + e.SUPABASE_SERVICE_ROLE_KEY, 'Content-Type': 'video/mp4', 'x-upsert': 'true', 'cache-control': '3600' },
    body,
  });
  console.log((r.ok ? 'ok   ' : 'FAIL ') + name + ' (' + Math.round(body.length / 1048576) + ' MB)' + (r.ok ? '' : ' · ' + r.status + ' ' + (await r.text())));
}
console.log('Played from ' + base + '/storage/v1/object/public/stage-video/intro/');
