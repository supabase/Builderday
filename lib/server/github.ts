/* github.ts: GitHub's public REST API, read with our read-only token when it is let in, without it when an organisation
   refuses tokens by its own rules (an enterprise that caps a token's lifetime, say); public repositories can be read
   either way. Time-limited; null when GitHub could not be asked (rate limit, down), so a check waits instead of passing
   or failing. */
const T = 6000;
export type GhOut<J> = { status: number; json: J | null };

/* GITHUB_TOKEN may hold several tokens, comma-separated, each from a different GitHub account (GitHub counts 5,000 an
   hour per account, so two tokens of one account share one allowance). Each is asked in turn; one that GitHub says has
   none left rests until its hour turns (their reset time), and when all rest, nothing is asked: callers then wait
   instead of spending calls that cannot answer. Kept per server instance. */
/* one token per GitHub account (each account has its own 5,000 calls an hour): GITHUB_TOKEN, then GITHUB_TOKEN_2 to _6 */
const TOKENS = [...new Set([process.env.GITHUB_TOKEN, ...[2, 3, 4, 5, 6].map((n) => process.env['GITHUB_TOKEN_' + n])].flatMap((v) => (v || '').split(',')).map((t) => t.trim()).filter(Boolean))];
const restUntil = TOKENS.map(() => 0);
let turn = 0, limitedUntil = 0;
export const githubLimited = () => Date.now() < limitedUntil;
/* the next token with calls left, or '' to ask without one (no tokens set) */
function nextToken(): { i: number; t: string } | null {
  if (!TOKENS.length) return { i: -1, t: '' };
  for (let k = 0; k < TOKENS.length; k++) {
    const i = (turn + k) % TOKENS.length;
    if (Date.now() >= restUntil[i]) { turn = i + 1; return { i, t: TOKENS[i] }; }
  }
  limitedUntil = Math.min(...restUntil);
  return null;
}

/* the repository's own record and its tree at HEAD are asked by the submit's repo step, the key check and the fair-play
   checks within seconds of each other: one answer serves them all for 20 seconds (per server instance). Push logs and
   commits are always asked fresh. */
const SHARE = 20_000, shared = new Map<string, { at: number; p: Promise<GhOut<unknown> | null> }>();
const shareable = (path: string) => /^\/repos\/[\w.-]+\/[\w.-]+(\/git\/trees\/HEAD\?recursive=1)?$/.test(path);
export async function gh<J = unknown>(path: string): Promise<GhOut<J> | null> {
  if (!shareable(path)) return ask<J>(path);
  const now = Date.now(), hit = shared.get(path);
  if (hit && now - hit.at < SHARE) return hit.p as Promise<GhOut<J> | null>;
  if (shared.size > 400) for (const [k, v] of shared) if (now - v.at >= SHARE) shared.delete(k);
  const p = ask<J>(path);
  shared.set(path, { at: now, p });
  p.then((r) => { if (!r) shared.delete(path); });   /* GitHub not answering is not kept */
  return p;
}
async function ask<J>(path: string): Promise<GhOut<J> | null> {
  if (githubLimited()) return null;
  const at = path.startsWith('https://') ? path : 'https://api.github.com' + path;
  for (let tries = 0; tries <= TOKENS.length; tries++) {
    const tk = nextToken(); if (!tk) return null;
    const h: Record<string, string> = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'SupabaseBuilderDay/1' };
    if (tk.t) h.authorization = 'Bearer ' + tk.t;
    try {
      let r = await fetch(at, { headers: h, cache: 'no-store', signal: AbortSignal.timeout(T) });
      /* none left on this token: it rests until its reset, and the next token is asked */
      if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') {
        const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
        const until = Number.isFinite(reset) && reset > Date.now() ? Math.min(reset, Date.now() + 15 * 60_000) : Date.now() + 60_000;
        if (tk.i >= 0) { restUntil[tk.i] = until; continue; }
        limitedUntil = until; return null;
      }
      /* a 401, or a 403 with calls left, is an organisation refusing tokens by its own rules: public repositories read without one */
      if ((r.status === 401 || r.status === 403) && h.authorization) {
        delete h.authorization;
        r = await fetch(at, { headers: h, cache: 'no-store', signal: AbortSignal.timeout(T) });
      }
      if (r.status === 404 || r.status === 409 || r.status === 451) return { status: r.status, json: null };
      if (!r.ok) return null;
      return { status: r.status, json: (await r.json()) as J };
    } catch { return null; }
  }
  return null;
}

/* a file at a commit, as text (raw.githubusercontent.com, outside the API's rate limit); capped */
export async function ghRaw(owner: string, name: string, sha: string, path: string, cap = 200_000): Promise<string | null> {
  try {
    const r = await fetch('https://raw.githubusercontent.com/' + owner + '/' + name + '/' + sha + '/' + path.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store', signal: AbortSignal.timeout(T) });
    if (!r.ok) return null;
    const t = await r.text();
    return t.slice(0, cap);
  } catch { return null; }
}

export function repoName(repo: string): { owner: string; name: string } | null {
  const m = /github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#]|$)/i.exec(repo || '');
  return m ? { owner: m[1], name: m[2] } : null;
}
