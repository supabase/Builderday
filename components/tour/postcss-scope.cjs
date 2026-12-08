/* The tour's stylesheet (components/tour/tour.css) is its own Tailwind build with the console's theme, which is not
   Builder Day's (the site clears Tailwind's default theme and names its own colours). This plugin keeps the two apart:
   in tour.css only, every rule is put under .tour-root (the box the tour's slides render in) and taken out of its
   cascade layer, so the tour's utilities win inside that box over the wall's own rules, and nothing reaches outside it.
   Every other CSS file passes through untouched. */

const FILE = /[\\/]components[\\/]tour[\\/]tour\.css$/;
const ROOT = '.tour-root';

function scope(sel) {
  const s = sel.trim();
  if (!s) return s;
  if (s === ':root' || s === ':host' || s === 'html' || s === 'body' || s === ':root, :host') return ROOT;
  if (s.startsWith(ROOT)) return s;
  if (/^(html|body|:root|:host)\b/.test(s)) return s.replace(/^(html|body|:root|:host)/, ROOT);
  return ROOT + ' ' + s;
}

module.exports = () => ({
  postcssPlugin: 'tour-scope',
  OnceExit(root) {
    const file = root.source && root.source.input && root.source.input.file;
    if (!file || !FILE.test(file)) return;
    /* out of the layers, keeping source order: unlayered rules beat the wall's (unlayered) rules on specificity alone */
    root.walkAtRules('layer', (at) => {
      if (at.nodes && at.nodes.length) at.replaceWith(at.nodes);
      else at.remove();
    });
    root.walkRules((rule) => {
      let p = rule.parent, skip = false;
      /* a keyframe step, or a nested rule (&:hover), which is already under its scoped parent */
      while (p) { if ((p.type === 'atrule' && /keyframes$/.test(p.name)) || p.type === 'rule') skip = true; p = p.parent; }
      if (skip) return;
      rule.selectors = rule.selectors.map(scope);
    });
  },
});
module.exports.postcss = true;
