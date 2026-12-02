/* oauth.ts: signing an editor in through the browser, the way remote MCP servers do it (OAuth 2.1 with PKCE, the MCP
   authorization spec, modelcontextprotocol.io/specification/2025-11-25/basic/authorization).

   One address for everyone (https://<host>/mcp). With no token the server answers 401 and points the editor at
   /.well-known/oauth-protected-resource on the same host, which names this host as the authorization server. The editor
   registers itself (dynamic registration, or a client metadata document at an https address), opens the sign-in page
   on the site (SITE_URL/oauth/authorize: supabase.com, where the Supabase sign-in works), the person signs in and
   presses Allow, and the editor trades the code for a token at /api/oauth/token.

   The token is the account's editor token (keys.ts makeEditorToken): no refresh, it lasts TOKEN_DAYS. Nothing is
   stored: a registered client and a code are signed notes (keys.ts seal). A code is good for five minutes, and once
   per server instance (USED); PKCE means a stolen code is useless without the editor's verifier.

   Three doors to the same server (Door):
   - root: /mcp at the root of a host we serve whole (builderday.vercel.app, a dev server). Editors find both documents
     at that root.
   - site: /mcp under the base (supabase.com/builderday/mcp), the address the install line gives. supabase.com's root
     is not ours, so the 401 points at the resource document under the base, and that names the host we serve whole as
     the authorization server (HACKDAY_MCP_ROOT, from next.config), whose document editors find at its root. The
     sign-in page is still supabase.com/builderday/oauth/authorize. An editor that ignores the 401's pointer and looks
     only at supabase.com's root cannot sign in here; it can use the root door.
   - api: /api/mcp under the base, the older address, with the base as the issuer. */
import { guarded } from './entries';
import { createHash } from 'node:crypto';
import { BASE } from '@/lib/routes';
import { siteUrl } from './env';
import { makeEditorToken, seal, unseal } from './keys';
import { admin } from './supabase';

export const TOKEN_DAYS = 30;
const CODE_MS = 5 * 60000, ASK_MS = 15 * 60000;
export const SCOPE = 'builderday';

/* the host the editor is talking to, as the editor sees it */
export function originOf(req: Request): string {
  const h = req.headers, host = (h.get('x-forwarded-host') || h.get('host') || new URL(req.url).host).split(',')[0].trim();
  const proto = (h.get('x-forwarded-proto') || new URL(req.url).protocol.replace(':', '')).split(',')[0].trim();
  return proto + '://' + host;
}
export type Door = 'root' | 'site' | 'api';
/* the host we serve whole, where the site door's editors sign in; empty on a dev server (no base: every door is root) */
const MCP_ROOT = (process.env.HACKDAY_MCP_ROOT || '').replace(/\/+$/, '');
/* the server's address as the editor called it */
export const resourceOf = (req: Request, door: Door) => originOf(req) + (door === 'root' ? '/mcp' : door === 'site' ? BASE + '/mcp' : BASE + '/api/mcp');
/* the authorization server: this host's root for root, the host we serve whole for site, the base for api */
export const issuerOf = (req: Request, door: Door) => (door === 'root' ? originOf(req) : door === 'site' && MCP_ROOT ? MCP_ROOT : originOf(req) + BASE);

export function resourceMeta(req: Request, door: Door) {
  return {
    resource: resourceOf(req, door),
    authorization_servers: [issuerOf(req, door)],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ['header'],
    resource_name: 'Builder Day',
  };
}
export function serverMeta(req: Request, door: Door) {
  const api = originOf(req) + BASE + '/api/oauth';
  return {
    issuer: issuerOf(req, door),
    authorization_endpoint: siteUrl(req) + '/oauth/authorize',
    token_endpoint: api + '/token',
    registration_endpoint: api + '/register',
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'],
    scopes_supported: [SCOPE],
    client_id_metadata_document_supported: true,
  };
}
/* the 401's pointer to the resource document (root: the address the spec asks editors to try first) */
export function challenge(req: Request, door: Door, error?: string): string {
  const meta = originOf(req) + (door === 'root' ? '/.well-known/oauth-protected-resource/mcp' : BASE + (door === 'site' ? '/api/oauth/resource/site' : '/api/oauth/resource'));
  return 'Bearer resource_metadata="' + meta + '", scope="' + SCOPE + '"' + (error ? ', error="' + error + '"' : '');
}

/* ---------------- clients ---------------- */
export type Client = { id: string; name: string; redirects: string[]; uri?: string };
const LOOPBACK = /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/.*)?$/i;

/* a redirect an editor may register: https, a loopback address on any port (RFC 8252), or the editor's own scheme
   (cursor://, vscode://). Never plain http elsewhere, never javascript: or data:. */
function redirectOk(u: string): boolean {
  if (LOOPBACK.test(u)) return true;
  let p: URL; try { p = new URL(u); } catch { return false; }
  if (p.hash) return false;
  if (p.protocol === 'https:') return true;
  return /^[a-z][a-z0-9+.-]*:$/.test(p.protocol) && !['http:', 'javascript:', 'data:', 'file:', 'blob:', 'vbscript:'].includes(p.protocol);
}

/* dynamic registration: the client's id is its own signed record, so nothing is stored */
export function register(body: Record<string, unknown>): { ok: true; out: Record<string, unknown> } | { ok: false; error: string; description: string } {
  const redirects = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((x): x is string => typeof x === 'string').slice(0, 10) : [];
  if (!redirects.length) return { ok: false, error: 'invalid_redirect_uri', description: 'redirect_uris is required.' };
  const bad = redirects.find((r) => !redirectOk(r) || r.length > 500);
  if (bad) return { ok: false, error: 'invalid_redirect_uri', description: 'Not an allowed redirect: ' + bad };
  const name = typeof body.client_name === 'string' ? body.client_name.slice(0, 60) : '';
  const uri = typeof body.client_uri === 'string' && /^https:\/\//.test(body.client_uri) ? body.client_uri.slice(0, 200) : undefined;
  const id = 'c_' + seal('client', { n: name, r: redirects, ...(uri ? { u: uri } : {}) });
  return { ok: true, out: {
    client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name || undefined, redirect_uris: redirects,
    grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'none',
  } };
}

/* a client metadata document (an https client_id), read once per instance for ten minutes */
const DOCS = new Map<string, { at: number; c: Client | null }>();
async function fromDocument(url: string): Promise<Client | null> {
  const hit = DOCS.get(url); if (hit && Date.now() - hit.at < 600000) return hit.c;
  let c: Client | null = null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.hash || u.username || u.password) throw new Error('address');
    /* through the same guard as a project's page: public addresses only, checked at connection time */
    const r = await guarded(url, 'application/json', 20001);
    if (!r || r.body.length > 20000) throw new Error('size');
    const text = new TextDecoder().decode(r.body);
    const doc = JSON.parse(text) as Record<string, unknown>;
    const redirects = Array.isArray(doc.redirect_uris) ? doc.redirect_uris.filter((x): x is string => typeof x === 'string' && redirectOk(x)) : [];
    if (doc.client_id === url && redirects.length) c = { id: url, name: typeof doc.client_name === 'string' ? doc.client_name.slice(0, 60) : u.hostname, redirects, uri: typeof doc.client_uri === 'string' ? doc.client_uri : undefined };
  } catch { c = null; }
  if (DOCS.size > 500) DOCS.clear();
  DOCS.set(url, { at: Date.now(), c });
  return c;
}

export async function clientOf(id: string): Promise<Client | null> {
  if (id.startsWith('https://')) return fromDocument(id);
  if (!id.startsWith('c_')) return null;
  const r = unseal<{ n: string; r: string[]; u?: string }>('client', id.slice(2));
  return r ? { id, name: r.n, redirects: r.r, uri: r.u } : null;
}
/* the redirect asked for must be one the client registered; a loopback one may differ only in its port */
export function redirectFor(c: Client, asked: string): boolean {
  if (c.redirects.includes(asked)) return true;
  const m = LOOPBACK.exec(asked); if (!m) return false;
  return c.redirects.some((r) => { const n = LOOPBACK.exec(r); return !!n && (n[1] || '/') === (m[1] || '/') && new URL(r).hostname === new URL(asked).hostname; });
}
/* apps that answer on their own website: the redirect's host is what proves it is them (the code goes nowhere else),
   so the sign-in page names the app, not "a website" */
const APP_HOSTS: Record<string, string> = { 'claude.ai': 'Claude', 'claude.com': 'Claude' };
export function appAt(redirect: string): string | null {
  try { const u = new URL(redirect); return u.protocol === 'https:' ? APP_HOSTS[u.hostname] || null : null; } catch { return null; }
}
/* what the sign-in page names the editor: its own name, else the redirect's host or scheme */
export function clientLabel(c: Client, redirect: string): string {
  const app = appAt(redirect); if (app) return app;
  /* a name is the client's own word; one that answers to a website carries that website's address with it */
  if (c.name) { try { const u = new URL(redirect); if (u.protocol === 'https:' && !LOOPBACK.test(redirect)) return c.name + ' (' + u.host + ')'; } catch { /* no address */ } return c.name; }
  try { const u = new URL(redirect); return LOOPBACK.test(redirect) ? 'An app on this computer' : u.protocol === 'https:' ? u.host : u.protocol.replace(':', ''); } catch { return 'An editor'; }
}

/* ---------------- the sign-in page and Allow ---------------- */
export type Ask = { c: string; r: string; ch: string; st: string; res: string; x: number };
export type AskCheck = { ok: true; client: Client; ask: Ask; sealed: string } | { ok: false; error: string; back?: string };

/* the page's query, checked. Errors before the redirect is known stay on the page (never sent to an unchecked
   address); after it, the editor hears them on its redirect. */
export async function checkAsk(q: Record<string, string>): Promise<AskCheck> {
  const id = q.client_id || '', redirect = q.redirect_uri || '';
  const client = id ? await clientOf(id) : null;
  if (!client) return { ok: false, error: 'This editor is not registered with Builder Day. Remove the server from your editor and add it again.' };
  if (!redirect || !redirectFor(client, redirect)) return { ok: false, error: 'This sign-in asks to go back to an address the editor did not register. Start again from your editor.' };
  const back = (err: string) => withQuery(redirect, { error: err, state: q.state || undefined });
  if (q.response_type !== 'code') return { ok: false, error: 'This editor asked for a kind of sign-in we do not offer.', back: back('unsupported_response_type') };
  if (!q.code_challenge || q.code_challenge_method !== 'S256') return { ok: false, error: 'This editor did not send the check we need (PKCE with S256).', back: back('invalid_request') };
  const ask: Ask = { c: client.id, r: redirect, ch: q.code_challenge, st: q.state || '', res: q.resource || '', x: Date.now() + ASK_MS };
  return { ok: true, client, ask, sealed: seal('ask', ask) };
}

export function withQuery(url: string, q: Record<string, string | undefined>): string {
  const u = new URL(url);
  Object.entries(q).forEach(([k, v]) => { if (v) u.searchParams.set(k, v); });
  return u.toString();
}

/* Allow (or Cancel) on the page: the code goes back to the editor's redirect */
export function answerAsk(sealed: string, person: string | null): { ok: true; to: string } | { ok: false; error: string } {
  const a = unseal<Ask>('ask', sealed);
  if (!a) return { ok: false, error: 'This sign-in is not one of ours. Start again from your editor.' };
  if (Date.now() > a.x) return { ok: false, error: 'This sign-in waited too long. Start again from your editor.' };
  if (!person) return { ok: true, to: withQuery(a.r, { error: 'access_denied', state: a.st || undefined }) };
  const code = seal('code', { p: person, c: a.c, r: a.r, ch: a.ch, res: a.res, x: Date.now() + CODE_MS, n: Math.random().toString(36).slice(2) });
  return { ok: true, to: withQuery(a.r, { code, state: a.st || undefined }) };
}

/* ---------------- the token ---------------- */
const USED = new Map<string, number>();
type TokenOut = { ok: true; body: Record<string, unknown> } | { ok: false; error: string; description: string; status?: number };
export async function exchange(f: Record<string, string>): Promise<TokenOut> {
  if (f.grant_type !== 'authorization_code') return { ok: false, error: 'unsupported_grant_type', description: 'Only authorization_code.' };
  const c = unseal<{ p: string; c: string; r: string; ch: string; res: string; x: number; n: string }>('code', f.code || '');
  if (!c || Date.now() > c.x) return { ok: false, error: 'invalid_grant', description: 'The code is not good, or ran out. Sign in again.' };
  if (f.client_id && f.client_id !== c.c) return { ok: false, error: 'invalid_grant', description: 'The code was given to another client.' };
  if (f.redirect_uri && f.redirect_uri !== c.r) return { ok: false, error: 'invalid_grant', description: 'redirect_uri does not match.' };
  const v = f.code_verifier || '';
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(v) || createHash('sha256').update(v).digest('base64url') !== c.ch) return { ok: false, error: 'invalid_grant', description: 'code_verifier does not match.' };
  const now = Date.now();
  USED.forEach((at, k) => { if (at < now) USED.delete(k); });
  if (USED.has(c.n)) return { ok: false, error: 'invalid_grant', description: 'The code was used already.' };
  USED.set(c.n, c.x);
  const { data } = await admin().from('people').select('id, editor_version').eq('id', c.p).maybeSingle();
  if (!data) return { ok: false, error: 'invalid_grant', description: 'That account is gone.' };
  const ends = now + TOKEN_DAYS * 86400000;
  return { ok: true, body: { access_token: makeEditorToken(c.p, data.editor_version ?? 0, ends), token_type: 'Bearer', expires_in: Math.floor((ends - now) / 1000), scope: SCOPE } };
}

/* every editor token of this account stops (sign_out, and Sign out on the site) */
export async function endEditorTokens(person: string): Promise<void> {
  const { data } = await admin().from('people').select('editor_version').eq('id', person).maybeSingle();
  if (data) await admin().from('people').update({ editor_version: (data.editor_version ?? 0) + 1 }).eq('id', person);
}

/* the OAuth answers are read by editors, from anywhere */
export const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version', 'cache-control': 'no-store' };
