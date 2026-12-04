/* github.ts: GitHub's public REST API, read with our read-only token when it is let in, without it when an organisation
   refuses tokens by its own rules (an enterprise that caps a token's lifetime, say); public repositories can be read
   either way. Time-limited; null when GitHub could not be asked (rate limit, down), so a check waits instead of passing
   or failing. */
const T = 6000;
/* etag: '<token>:<GitHub's ETag>', kept by a caller to ask again for free (GitHub does not count an answer of "not
   changed" (304), but only for the token that got the ETag). status 304 reaches a caller only when it passed an etag this
   instance has no copy of. */
export type GhOut<J> = { status: number; json: J | null; etag?: string };

/* one token per GitHub account (each account has its own 5,000 REST calls and 5,000 GraphQL points an hour): GITHUB_TOKEN,
   then GITHUB_TOKEN_2 to _6, each may also hold several comma-separated. Each is asked in turn; one that GitHub says has
   none left rests until its hour turns (their reset time), and when all rest, nothing is asked: callers then wait
   instead of spending calls that cannot answer. Kept per server instance, REST and GraphQL apart. */
const TOKENS = [...new Set([process.env.GITHUB_TOKEN, ...[2, 3, 4, 5, 6].map((n) => process.env['GITHUB_TOKEN_' + n])].flatMap((v) => (v || '').split(',')).map((t) => t.trim()).filter(Boolean))];
type Pool = { rest: number[]; turn: number; until: number };
const REST: Pool = { rest: TOKENS.map(() => 0), turn: 0, until: 0 }, QL: Pool = { rest: TOKENS.map(() => 0), turn: 0, until: 0 };
export const githubLimited = () => Date.now() < REST.until;
/* the next token with calls left, or '' to ask without one (no tokens set); want: that token if it has calls left */
function nextToken(P: Pool, want = -1): { i: number; t: string } | null {
  if (!TOKENS.length) return { i: -1, t: '' };
  if (want >= 0 && want < TOKENS.length && Date.now() >= P.rest[want]) return { i: want, t: TOKENS[want] };
  for (let k = 0; k < TOKENS.length; k++) {
    const i = (P.turn + k) % TOKENS.length;
    if (Date.now() >= P.rest[i]) { P.turn = i + 1; return { i, t: TOKENS[i] }; }
  }
  P.until = Math.min(...P.rest);
  return null;
}
function rest(P: Pool, i: number, r: Response) {
  const reset = Number(r.headers.get('x-ratelimit-reset')) * 1000;
  const until = Number.isFinite(reset) && reset > Date.now() ? Math.min(reset, Date.now() + 15 * 60_000) : Date.now() + 60_000;
  if (i >= 0) P.rest[i] = until; else P.until = until;
}

/* answers kept per instance with their ETag: asked again, GitHub says "not changed" for free and the copy is used */
const MEMO_MAX = 400, MEMO_BYTES = 1_500_000;
const memo = new Map<string, { tok: number; etag: string; json: unknown }>();
function remember(path: string, tok: number, etag: string | null, json: unknown, bytes: number) {
  if (!etag || tok < 0 || bytes > MEMO_BYTES) return;
  memo.delete(path); memo.set(path, { tok, etag, json });
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value as string);
}
const splitTag = (tag?: string | null) => { const k = tag ? tag.indexOf(':') : -1; return k > 0 ? { tok: Number(tag!.slice(0, k)), etag: tag!.slice(k + 1) } : null; };

/* the repository's own record and its tree at HEAD are asked by the submit's repo step, the key check and the fair-play
   checks within seconds of each other: one answer serves them all for 20 seconds (per server instance). */
const SHARE = 20_000, shared = new Map<string, { at: number; p: Promise<unknown> }>();
function share<R>(key: string, make: () => Promise<R | null>): Promise<R | null> {
  const now = Date.now(), hit = shared.get(key);
  if (hit && now - hit.at < SHARE) return hit.p as Promise<R | null>;
  if (shared.size > 400) for (const [k, v] of shared) if (now - v.at >= SHARE) shared.delete(k);
  const p = make();
  shared.set(key, { at: now, p });
  p.then((r) => { if (!r) shared.delete(key); });   /* GitHub not answering is not kept */
  return p;
}
const shareable = (path: string) => /^\/repos\/[\w.-]+\/[\w.-]+(\/git\/trees\/HEAD\?recursive=1)?$/.test(path);
/* etag: one a caller kept from an earlier answer (lib/server/checks.ts keeps the push log's) */
export async function gh<J = unknown>(path: string, o: { etag?: string | null } = {}): Promise<GhOut<J> | null> {
  if (!shareable(path) || o.etag) return ask<J>(path, o.etag);
  return share('rest:' + path, () => ask<J>(path));
}
async function ask<J>(path: string, kept?: string | null): Promise<GhOut<J> | null> {
  if (githubLimited()) return null;
  const at = path.startsWith('https://') ? path : 'https://api.github.com' + path;
  const m = memo.get(path), given = splitTag(kept);
  /* the copy this instance holds, or the ETag the caller kept: asked with the token that got it */
  const cond = m ? { tok: m.tok, etag: m.etag } : given;
  for (let tries = 0; tries <= TOKENS.length; tries++) {
    const tk = nextToken(REST, tries === 0 && cond ? cond.tok : -1); if (!tk) return null;
    const h: Record<string, string> = { accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'SupabaseBuilderDay/1' };
    if (tk.t) h.authorization = 'Bearer ' + tk.t;
    if (cond && tk.i === cond.tok) h['if-none-match'] = cond.etag;
    try {
      let r = await fetch(at, { headers: h, cache: 'no-store', signal: AbortSignal.timeout(T) });
      if (r.status === 304 && cond) {
        const tag = tk.i + ':' + cond.etag;
        if (m && m.tok === tk.i) { memo.delete(path); memo.set(path, m); return { status: 200, json: m.json as J, etag: tag }; }
        return { status: 304, json: null, etag: tag };
      }
      /* none left on this token: it rests until its reset, and the next token is asked */
      if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') {
        rest(REST, tk.i, r);
        if (tk.i >= 0) continue;
        return null;
      }
      /* a 401, or a 403 with calls left, is an organisation refusing tokens by its own rules: public repositories read without one */
      let tok = tk.i;
      if ((r.status === 401 || r.status === 403) && h.authorization) {
        delete h.authorization; delete h['if-none-match']; tok = -1;
        r = await fetch(at, { headers: h, cache: 'no-store', signal: AbortSignal.timeout(T) });
      }
      if (r.status === 404 || r.status === 409 || r.status === 451) return { status: r.status, json: null };
      if (!r.ok) return null;
      const text = await r.text(), json = JSON.parse(text) as J, etag = r.headers.get('etag');
      remember(path, tok, etag, json, text.length);
      return { status: r.status, json, ...(etag && tok >= 0 ? { etag: tok + ':' + etag } : {}) };
    } catch { return null; }
  }
  return null;
}

/* GitHub's GraphQL API: its own allowance (5,000 points an hour a token, apart from the REST calls). null when it could not
   be asked (no token, rate limit, down, an organisation refusing the token): callers then ask REST. */
async function ql<J>(query: string, variables: Record<string, unknown>): Promise<{ data: J | null; errors?: { type?: string }[] } | null> {
  if (!TOKENS.length || Date.now() < QL.until) return null;
  for (let tries = 0; tries < TOKENS.length; tries++) {
    const tk = nextToken(QL); if (!tk) return null;
    try {
      const r = await fetch('https://api.github.com/graphql', { method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(T),
        headers: { authorization: 'Bearer ' + tk.t, 'content-type': 'application/json', 'user-agent': 'SupabaseBuilderDay/1' }, body: JSON.stringify({ query, variables }) });
      if (r.status === 403 || r.status === 429) { rest(QL, tk.i, r); continue; }
      if (!r.ok) return null;
      const j = (await r.json()) as { data: J | null; errors?: { type?: string }[] };
      if (j.errors?.some((e) => e.type === 'RATE_LIMITED')) { rest(QL, tk.i, r); continue; }
      return j;
    } catch { return null; }
  }
  return null;
}

/* a repository in one GraphQL query (1 point): its record, the last 100 commits on its default branch, and its newest
   deploy's addresses. The same shapes as the REST answers it replaces (/repos/x, /commits, /deployments, /statuses). */
export type RepoRecord = { created_at?: string; fork?: boolean; private?: boolean; default_branch?: string; html_url?: string; owner?: { login?: string };
  parent?: { full_name?: string; created_at?: string; html_url?: string }; template_repository?: { full_name?: string; html_url?: string; owner?: { login?: string } } | null };
export type RepoCommit = { sha: string; html_url?: string; author?: { login?: string } | null; commit: { author?: { name?: string; email?: string; date?: string } } };
export type RepoSnap = { status: 404 } | { status: 200; repo: RepoRecord; commits: RepoCommit[]; deploys: number; deployUrls: string[] };
const SNAP = `query($o:String!,$n:String!){repository(owner:$o,name:$n){createdAt isFork isPrivate url owner{login}
  parent{nameWithOwner createdAt url} templateRepository{nameWithOwner url owner{login}}
  defaultBranchRef{name target{... on Commit{history(first:100){nodes{oid url author{name email date user{login}}}}}}}
  deployments(first:1,orderBy:{field:CREATED_AT,direction:DESC}){totalCount nodes{statuses(first:5){nodes{environmentUrl logUrl}}}}}}`;
type SnapQ = { repository: null | { createdAt: string; isFork: boolean; isPrivate: boolean; url: string; owner: { login: string };
  parent: { nameWithOwner: string; createdAt: string; url: string } | null; templateRepository: { nameWithOwner: string; url: string; owner: { login: string } } | null;
  defaultBranchRef: { name: string; target: { history?: { nodes: { oid: string; url: string; author: { name: string | null; email: string | null; date: string | null; user: { login: string } | null } | null }[] } } } | null;
  deployments: { totalCount: number; nodes: { statuses: { nodes: { environmentUrl: string | null; logUrl: string | null }[] } }[] } } };
export function repoSnap(owner: string, name: string): Promise<RepoSnap | null> {
  return share('ql:' + (owner + '/' + name).toLowerCase(), async () => {
    const j = await ql<SnapQ>(SNAP, { o: owner, n: name });
    if (!j) return null;
    const g = j.data?.repository;
    if (!g) return j.errors?.some((e) => e.type === 'NOT_FOUND') ? { status: 404 as const } : null;
    const commits: RepoCommit[] = (g.defaultBranchRef?.target?.history?.nodes || []).map((c) => ({ sha: c.oid, html_url: c.url,
      author: c.author?.user ? { login: c.author.user.login } : null,
      commit: { author: { name: c.author?.name || undefined, email: c.author?.email || undefined, date: c.author?.date || undefined } } }));
    return { status: 200 as const, commits, deploys: g.deployments.totalCount,
      deployUrls: g.deployments.nodes.flatMap((d) => d.statuses.nodes.flatMap((s) => [s.environmentUrl, s.logUrl])).filter((u): u is string => !!u),
      repo: { created_at: g.createdAt, fork: g.isFork, private: g.isPrivate, html_url: g.url, owner: { login: g.owner.login }, default_branch: g.defaultBranchRef?.name,
        parent: g.parent ? { full_name: g.parent.nameWithOwner, created_at: g.parent.createdAt, html_url: g.parent.url } : undefined,
        template_repository: g.templateRepository ? { full_name: g.templateRepository.nameWithOwner, html_url: g.templateRepository.url, owner: { login: g.templateRepository.owner.login } } : null } };
  });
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
