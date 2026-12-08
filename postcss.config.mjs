import { fileURLToPath } from 'node:url';

/* the tour's own stylesheet is scoped to its box (components/tour/postcss-scope.cjs); every other file passes through.
   The plugin is named by its full path: the bundler's PostCSS loader does not resolve a relative one. */
const tourScope = fileURLToPath(new URL('./components/tour/postcss-scope.cjs', import.meta.url));

const config = {
  plugins: { '@tailwindcss/postcss': {}, [tourScope]: {} },
};

export default config;
