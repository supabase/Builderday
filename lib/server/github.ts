/* github.ts: GitHub's public REST API, read with our read-only token when it is let in, without it when an organisation
   refuses tokens by its own rules (an enterprise that caps a token's lifetime, say); public repositories can be read
   either way. Time-limited; null when GitHub could not be asked (rate limit, down), so a check waits instead of passing
   or failing. */
const T = 6000;
export type GhOut<J> = { status: number; json: J | null };

/* when GitHub says no requests are left, nothing is asked until the hour turns (their reset time); callers then wait
   instead of spending calls that cannot answer. Kept per server instance. */
let limitedUntil = 0;
export const githubLimited = () => Date.now() < limitedUntil;

export async function gh<J = unknown>(path: string): Promise<GhOut<J> | null> {
  if (githubLimited()) return null;
  const h: Record<string, string> = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'SupabaseBuilderDay/1' };
  if (process.env.GITHUB_TOKEN) h.authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
  const at = path.startsWith('https://') ? path : 'https://api.github.com' + path;
  try {
    let r = await fetch(at, { headers: h, cache: 'no-store', signal: AbortSignal.timeout(T) });
    /* a 403 with no requests left is the rate limit, not a refused token */
    if ((r.status === 401 || (r.status === 403 && r.headers.get('x-ratelimit-remaining') !== '0')) && h.authorization) {
      delete h.authorization;
      r = await fetch(at, { headers: h, cache: 'no-store', signal: AbortSignal.timeout(T) });
    }
    if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') {
      const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
      limitedUntil = Number.isFinite(reset) && reset > Date.now() ? Math.min(reset, Date.now() + 15 * 60_000) : Date.now() + 60_000;
    }
    if (r.status === 404 || r.status === 409 || r.status === 451) return { status: r.status, json: null };
    if (!r.ok) return null;
    return { status: r.status, json: (await r.json()) as J };
  } catch { return null; }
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
