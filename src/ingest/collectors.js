// Modulärt register över insamlingsmetoder. Nya metoder registreras här.
import { httpGet, robotsAllowed } from './http.js';
import { parseFeed } from './parse.js';
import { stripHtml, decodeEntities } from '../util/text.js';

async function feedCollector(source) {
  const headers = {};
  if (source.etag) headers['If-None-Match'] = source.etag;
  if (source.last_modified) headers['If-Modified-Since'] = source.last_modified;
  const cfg = source.configObj || {};
  if (cfg.headers) Object.assign(headers, cfg.headers); // t.ex. licensierade byråflöden (nyckel läses från env, se nedan)
  if (cfg.authEnv && process.env[cfg.authEnv]) headers.Authorization = `${cfg.authScheme || 'Bearer'} ${process.env[cfg.authEnv]}`;
  const res = await httpGet(source.url, { headers });
  if (res.status === 304) return { status: 304, items: [], notModified: true };
  if (res.status === 429 || res.status === 503) { const ra = Number(res.headers.get('retry-after')); const e = new Error(`HTTP ${res.status}`); e.status = res.status; e.retryAfterSec = isNaN(ra) ? 600 : ra; throw e; }
  if (res.status >= 400) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  const feed = parseFeed(res.body, res.headers.get('content-type') || '');
  return { status: res.status, items: feed.items, etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified'), hub: feed.hub, self: feed.self || source.url };
}

// Webbplatser utan RSS: hämta sida, följ robots.txt, extrahera länkar som matchar mönster
async function htmlCollector(source) {
  const cfg = source.configObj || {};
  const robots = await robotsAllowed(source.url);
  if (!robots.allowed) { const e = new Error('robots.txt tillåter inte automatiserad insamling'); e.status = 403; e.permanent = true; throw e; }
  const res = await httpGet(source.url);
  if (res.status >= 400) { const e = new Error(`HTTP ${res.status}`); e.status = res.status; throw e; }
  const pattern = cfg.linkPattern ? new RegExp(cfg.linkPattern) : null;
  const items = []; const seen = new Set();
  const re = /<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi; let m;
  while ((m = re.exec(res.body)) && items.length < (cfg.maxItems || 60)) {
    let href; try { href = new URL(decodeEntities(m[1]), res.url || source.url).toString(); } catch { continue; }
    if (pattern && !pattern.test(href)) continue;
    if (!pattern && new URL(href).origin !== new URL(source.url).origin) continue;
    const title = stripHtml(m[2]);
    if (title.length < (cfg.minTitleLength || 25) || seen.has(href)) continue;
    seen.add(href);
    items.push({ guid: href, url: href, title, summary: '', author: '', publishedAt: null, categories: [] });
  }
  return { status: res.status, items };
}

export const COLLECTORS = {
  rss: feedCollector,
  atom: feedCollector,
  json: feedCollector,  // JSON Feed / generiska nyhets-API:er
  api: feedCollector,   // licensierade byråflöden via HTTP med nyckel i miljövariabel
  html: htmlCollector,
};

export function registerCollector(type, fn) { COLLECTORS[type] = fn; }
