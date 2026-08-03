/**
 * app.config.js — app.json, plus a baseUrl injected only when EXPO_BASE_URL is set.
 *
 * WHY THIS EXISTS: GitHub Pages serves a project site from a SUBPATH
 * (alyvann.github.io/endometriosis/), so every asset URL the bundler emits has to be prefixed
 * or the page loads blank. Expo does that via `experiments.baseUrl`.
 *
 * But hardcoding the prefix in app.json would break everything local: `npm run web`, and
 * `tests/serve.mjs` + `tests/site-test.mjs`, all serve dist/ from the ROOT. So the prefix is
 * applied only when the environment asks for it — the deploy workflow sets EXPO_BASE_URL, and
 * nothing else does. With the variable unset this file returns app.json unchanged.
 *
 *   local / tests   npx expo export --platform web
 *   Pages build     EXPO_BASE_URL=/endometriosis npx expo export --platform web
 */
const app = require('./app.json');

module.exports = () => {
  const baseUrl = (process.env.EXPO_BASE_URL || '').trim();
  if (!baseUrl) return app.expo;
  return {
    ...app.expo,
    experiments: { ...(app.expo.experiments || {}), baseUrl: baseUrl.replace(/\/$/, '') },
  };
};
