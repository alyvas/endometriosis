#!/usr/bin/env node
/**
 * serve.mjs — tiny static server for the exported web app (dist/).
 *
 * Two things python's http.server doesn't do, both of which cause "the site
 * looks broken / stale" bugs:
 *   1. no-store cache headers — so a rebuilt bundle is never masked by a cached
 *      index.html pointing at a now-deleted content-hashed bundle;
 *   2. SPA fallback — unknown routes (deep links / refresh on /find-care) serve
 *      index.html instead of 404, so client-side routing works.
 *
 * USAGE  node e2e/serve.mjs [port]   (default 8099)
 */
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const PORT = parseInt(process.argv[2] || process.env.PORT || '8099', 10);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.map': 'application/json',
};

async function tryFile(p) { try { const s = await stat(p); return s.isFile() ? p : null; } catch { return null; } }

const server = createServer(async (req, res) => {
  const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = await tryFile(join(ROOT, urlPath));
  if (!file && !extname(urlPath)) file = await tryFile(join(ROOT, urlPath + '.html')); // /find-care -> find-care.html
  if (!file) file = await tryFile(join(ROOT, 'index.html'));                            // SPA fallback
  if (!file) { res.writeHead(404); res.end('not found'); return; }
  const body = await readFile(file);
  res.writeHead(200, {
    'Content-Type': TYPES[extname(file)] || 'application/octet-stream',
    'Cache-Control': 'no-store, no-cache, must-revalidate', // always serve the freshest build
  });
  res.end(body);
});
server.listen(PORT, () => console.log(`[serve] dist/ on http://localhost:${PORT} (no-store, SPA fallback)`));
