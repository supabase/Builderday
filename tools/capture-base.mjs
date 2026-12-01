// capture-base.mjs: builds the sandbox that reads demo pages (lib/server/capture.ts) and saves it as a snapshot that
// never expires: Playwright's Chromium with its system packages, and ffmpeg. Prints the snapshot id to set as
// CAPTURE_SNAPSHOT. Run once per Vercel project (the snapshot belongs to the project the credentials are for):
//   VERCEL_OIDC_TOKEN=... node tools/capture-base.mjs        (a token from `vercel env pull` into a file of your own)
// About a minute. Run it again after changing the Playwright version below.
import { Sandbox } from '@vercel/sandbox';

const PLAYWRIGHT = '1.65.1';
const t = Date.now(), log = (...a) => console.log(((Date.now() - t) / 1000).toFixed(1) + 's', ...a);
const sb = await Sandbox.create({ timeout: 20 * 60 * 1000, resources: { vcpus: 2 } });
const run = async (cmd, args, o = {}) => {
  const r = await sb.runCommand({ cmd, args, ...o });
  log(args.join(' ').slice(0, 90), '→', r.exitCode);
  if (r.exitCode) { console.error((await r.stderr()).slice(-2000)); throw new Error('step failed'); }
};
try {
  await run('sh', ['-c', 'npm init -y >/dev/null && npm i playwright@' + PLAYWRIGHT + ' >/dev/null']);
  await run('sh', ['-c', 'mkdir -p /opt/pw && PLAYWRIGHT_BROWSERS_PATH=/opt/pw npx playwright install --with-deps chromium && chmod -R a+rx /opt/pw'], { sudo: true });
  await run('sh', ['-c', 'apt-get install -y ffmpeg >/dev/null'], { sudo: true });
  const snap = await sb.snapshot({ expiration: 0 });
  log('done');
  console.log('\nCAPTURE_SNAPSHOT=' + snap.snapshotId);
} finally { await sb.stop().catch(() => {}); }
