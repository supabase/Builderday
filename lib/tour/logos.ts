/**
 * Brand logo assets live in /public/tour-logos/<slug>.svg — dropped in by hand
 * from each vendor's official brand kit (never hotlinked). Rendering is
 * graceful: a missing file falls back to the monogram chip, so the console
 * works before/without any assets.
 */

const SLUG_OVERRIDES: Record<string, string> = {
  "Microsoft Entra ID": "entra",
  "Google Workspace": "google-workspace",
  PingIdentity: "ping",
  // Products shown under their maker's mark.
  "Claude Code": "claude",
  "GitHub Copilot": "github",
};

export function brandSlug(name: string): string {
  return (
    SLUG_OVERRIDES[name] ?? name.toLowerCase().replace(/[^a-z0-9]+/g, "-")
  );
}

export function monogram(name: string): string {
  if (name === "X") return "X";
  const words = name.split(" ");
  return words.length > 1
    ? (words[0][0] + words[1][0]).toUpperCase()
    : name.slice(0, 2);
}
