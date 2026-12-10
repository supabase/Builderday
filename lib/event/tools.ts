/* tools.ts: whether a commit was made by a coding agent, a bot or a platform working for the builder, and which one.
   Builder Day is solo, but tools are welcome: a commit an agent made on its own (Claude Code on the web, Copilot's
   cloud agent, Cursor's background agents, Codex, Devin, Jules, Lovable…) is the builder's, never "someone else".
   Agents commit under their own identity, so a commit is read by all three things git and GitHub record: the GitHub
   login (resolved from the email, and not always to the agent: noreply@anthropic.com is claimed by unrelated
   accounts), the author name and the email. The email and name decide; a login alone never makes a person a tool,
   except a GitHub App's [bot] login.
   Pure: lib/server/checks.ts asks it for each commit. Identities as each agent writes them (owner, 2026-12-10). */

export type Author = { login?: string | null; name?: string | null; email?: string | null };
type Rule = { tool: string; login?: RegExp; name?: RegExp; email?: RegExp };

/* the model names Claude Code writes after "Claude" (Claude Opus 4.5, Claude Sonnet 5) */
const CLAUDE_NAME = /^claude( code)?( (opus|sonnet|haiku|fable|instant)\b.*)?$/i;

const RULES: Rule[] = [
  /* Claude Code (CLI, web, GitHub Action): Claude <noreply@anthropic.com>, some versions claude-code@anthropic.com;
     the Claude GitHub App is claude[bot] */
  { tool: 'Claude', name: CLAUDE_NAME, email: /^(noreply|claude([-.+][\w.+-]*)?)@anthropic\.com$/i, login: /^claude(-code)?\[bot\]$/i },
  /* GitHub Copilot's coding agent: copilot-swe-agent[bot] <198982749+Copilot@users.noreply.github.com>, login Copilot */
  { tool: 'Copilot', name: /^((github )?copilot|copilot-swe-agent(\[bot\])?)$/i, email: /^(\d+\+)?copilot(-swe-agent\[bot\])?@users\.noreply\.github\.com$/i, login: /^copilot(-swe-agent(\[bot\])?)?$/i },
  /* Cursor's cloud and background agents: Cursor Agent <cursoragent@cursor.com> */
  { tool: 'Cursor', name: /^cursor( agent)?$/i, email: /@cursor\.(com|sh)$/i, login: /^cursor-?agent$/i },
  /* OpenAI Codex: Codex <codex@openai.com> or <codex@users.noreply.github.com>, trailers noreply@openai.com; its GitHub App is chatgpt-codex-connector[bot] */
  { tool: 'Codex', name: /^(openai )?codex( cli)?$/i, email: /^((codex|noreply)@openai\.com|codex@users\.noreply\.github\.com)$/i, login: /^(chatgpt-codex-connector|openai-codex)\[bot\]$/i },
  /* Devin (devin-ai-integration[bot]); Windsurf, its editor (Cascade) */
  { tool: 'Devin', name: /^devin( ai)?$/i, email: /@(cognition\.ai|cognition-labs\.com|devin\.ai)$/i, login: /^devin-ai-integration\[bot\]$/i },
  { tool: 'Windsurf', name: /^(windsurf|cascade)$/i, email: /@(windsurf\.com|codeium\.com)$/i },
  /* aider puts "(aider)" after the builder's own name */
  { tool: 'aider', name: /\(aider\)\s*$/i },
  /* Google: Jules (google-labs-jules[bot]), Gemini CLI and Code Assist */
  { tool: 'Jules', name: /^(google )?jules$/i, login: /^google-labs-jules\[bot\]$/i },
  { tool: 'Gemini', name: /^(google )?gemini( cli| code assist)?$/i, login: /^gemini-code-assist\[bot\]$/i },
  /* Amp (Sourcegraph), OpenHands, Kiro (AWS), Factory's Droid, Augment, Junie (JetBrains), OpenCode, Goose, Warp */
  { tool: 'Amp', name: /^amp$/i, email: /@ampcode\.com$/i },
  { tool: 'OpenHands', name: /^openhands( agent)?$/i, email: /@all-hands\.dev$/i, login: /^openhands-agent$/i },
  { tool: 'Kiro', name: /^kiro( agent)?$/i, email: /@kiro\.dev$/i },
  { tool: 'Droid', name: /^(factory )?droid$/i, email: /@factory\.ai$/i, login: /^factory-droid\[bot\]$/i },
  { tool: 'Augment', name: /^augment( agent| code)?$/i, email: /@augmentcode\.com$/i },
  { tool: 'Junie', name: /^junie$/i },
  { tool: 'OpenCode', name: /^opencode$/i, email: /@opencode\.ai$/i },
  { tool: 'Goose', name: /^goose$/i },
  { tool: 'Warp', name: /^warp( agent)?$/i, email: /@warp\.dev$/i },
  /* app builders that commit for the builder: Lovable (lovable-dev[bot], once gpt-engineer-app[bot]), v0, Bolt, Replit
     (its own noreply address), Firebase Studio, Same, Base44 */
  { tool: 'Lovable', name: /lovable|gpt-engineer/i, email: /lovable|gpt-engineer/i, login: /lovable|gpt-engineer/i },
  { tool: 'v0', name: /\bv0\b/i, email: /\bv0\b/i, login: /\bv0\b/i },
  { tool: 'Bolt', name: /\bbolt(\.new)?\b|stackblitz/i, email: /@(stackblitz\.com|bolt\.new)$/i, login: /\bbolt\b|stackblitz/i },
  { tool: 'Replit', name: /^replit( agent)?$/i, email: /replit/i, login: /replit/i },
  { tool: 'Firebase Studio', name: /^firebase studio$/i },
  { tool: 'Same', email: /@same\.(new|dev)$/i },
  { tool: 'Base44', name: /^base44$/i, email: /@base44\.com$/i },
  /* hosts and housekeeping */
  { tool: 'GitHub Actions', name: /^github-actions/i, login: /^github-actions/i, email: /github-actions/i },
  { tool: 'Vercel', name: /vercel/i, email: /vercel/i, login: /vercel/i },
  { tool: 'Netlify', name: /netlify/i, email: /netlify/i, login: /netlify/i },
  { tool: 'Dependabot', name: /dependabot/i, login: /dependabot/i, email: /dependabot/i },
  { tool: 'Renovate', name: /renovate/i, login: /renovate/i, email: /renovate/i },
  /* any GitHub App, or an account that says it is a bot */
  { tool: 'a bot', name: /\[bot\]|\bbot\b/i, login: /\[bot\]|\bbot\b/i, email: /\[bot\]@users\.noreply\.github\.com$/i },
];

const clean = (v?: string | null) => (v || '').trim();

/* which tool made this commit, or null for a person */
export function toolOf(a: Author): string | null {
  const login = clean(a.login), name = clean(a.name), email = clean(a.email).toLowerCase();
  for (const r of RULES) {
    if ((r.email && email && r.email.test(email)) || (r.name && name && r.name.test(name)) || (r.login && login && r.login.test(login))) return r.tool;
  }
  return null;
}
export const byTool = (a: Author) => toolOf(a) !== null;

/* ---- who made the commits ---- */
type Commit = { author?: { login?: string } | null; commit: { author?: { name?: string; email?: string; date?: string } } };
export type Sorted = {
  /* every dated commit, and whether it is the builder's (theirs or a tool's) */
  marks: { at: number; mine: boolean }[];
  /* before the start (less the early margin): the builder's own, and other people's */
  ownOld: number; foreignOld: number; firstOld: number; foreignBy: string[];
  /* from the start: other people, and the tools that committed (with how many) */
  others: string[]; tools: [string, number][];
};
/* me: the owner's and the pushers' GitHub logins, lowercase; from: the start less the early margin; fork: a fork's
   older commits are its parent's and are not counted */
export function sortCommits(list: Commit[], me: Set<string>, from: number, fork = false): Sorted {
  const ms = (v?: string) => (v ? new Date(v).getTime() : NaN);
  /* an email is the builder's once GitHub has tied it to one of their logins in this history */
  const mineEmail = new Set<string>();
  list.forEach((x) => { if (x.author?.login && me.has(x.author.login.toLowerCase()) && x.commit.author?.email) mineEmail.add(x.commit.author.email.toLowerCase()); });
  const isMine = (x: Commit) => (x.author?.login ? me.has(x.author.login.toLowerCase()) : mineEmail.has((x.commit.author?.email || '').toLowerCase()));
  const toolFor = (x: Commit) => toolOf({ login: x.author?.login, name: x.commit.author?.name, email: x.commit.author?.email });
  const out: Sorted = { marks: [], ownOld: 0, foreignOld: 0, firstOld: Infinity, foreignBy: [], others: [], tools: [] };
  const foreignBy = new Set<string>(), others = new Set<string>(), tools = new Map<string, number>();
  list.forEach((x) => {
    const t = ms(x.commit.author?.date);
    if (!Number.isFinite(t)) return;
    const mine = isMine(x), tool = mine ? null : toolFor(x);
    out.marks.push({ at: t, mine: mine || tool !== null });
    const who = x.author?.login || x.commit.author?.name || x.commit.author?.email || 'someone';
    if (t < from) {
      if (fork) return;
      if (mine) { out.ownOld++; out.firstOld = Math.min(out.firstOld, t); }
      else if (!tool) { out.foreignOld++; foreignBy.add(who); out.firstOld = Math.min(out.firstOld, t); }
    } else if (tool) tools.set(tool, (tools.get(tool) || 0) + 1);
    else if (!mine) others.add(who);
  });
  out.foreignBy = [...foreignBy]; out.others = [...others]; out.tools = [...tools];
  return out;
}
