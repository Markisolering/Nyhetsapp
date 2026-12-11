import { all, get, run, S, J } from './db.js';
import { seedRows, LICENSED_TEMPLATES } from './seed/sources.js';
import { CATEGORY_KEYS } from './categories.js';

const FIELDS = ['name', 'url', 'type', 'homepage', 'country', 'language', 'categories', 'priority', 'interval_sec', 'reliability', 'importance', 'media_group', 'source_kind', 'enabled', 'config', 'notes', 'is_demo'];

export function cleanSource(input) {
  const s = {};
  for (const f of FIELDS) if (input[f] !== undefined) s[f] = input[f];
  if (s.categories !== undefined) s.categories = S((Array.isArray(s.categories) ? s.categories : String(s.categories).split(',')).map((c) => String(c).trim()).filter((c) => CATEGORY_KEYS.includes(c)));
  if (s.config !== undefined && typeof s.config !== 'string') s.config = S(s.config);
  for (const n of ['priority', 'interval_sec', 'reliability', 'importance']) if (s[n] !== undefined && s[n] !== null && s[n] !== '') s[n] = Math.round(Number(s[n]));
  if (s.interval_sec === '' || s.interval_sec === 0) s.interval_sec = null;
  if (s.priority !== undefined) s.priority = Math.min(3, Math.max(1, s.priority));
  for (const n of ['reliability', 'importance']) if (s[n] !== undefined) s[n] = Math.min(100, Math.max(0, s[n]));
  if (s.enabled !== undefined) s.enabled = s.enabled ? 1 : 0;
  if (s.country) s.country = String(s.country).toUpperCase().slice(0, 3);
  if (s.url !== undefined) { const u = new URL(s.url); if (!/^https?:$/.test(u.protocol)) throw new Error('Endast http(s)-URL:er tillåts'); s.url = u.toString(); }
  return s;
}

export function createSource(input) {
  const s = cleanSource({ type: 'rss', country: 'SE', language: 'sv', categories: [], priority: 2, reliability: 70, importance: 50, source_kind: 'general', enabled: 1, ...input });
  if (!s.name || !s.url) throw new Error('Namn och URL krävs');
  const keys = Object.keys(s);
  const r = run(`INSERT INTO sources (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')}) ON CONFLICT(url) DO NOTHING`, ...keys.map((k) => s[k]));
  return r.changes ? Number(r.lastInsertRowid) : null;
}

export function updateSource(id, input) {
  const s = cleanSource(input);
  const keys = Object.keys(s);
  if (!keys.length) return;
  run(`UPDATE sources SET ${keys.map((k) => `${k}=?`).join(',')}, next_fetch_at=0 WHERE id=?`, ...keys.map((k) => s[k]), id);
}

export function deleteSource(id) { run('DELETE FROM sources WHERE id=?', id); }

export function seedSourcesIfEmpty() {
  if (get('SELECT COUNT(*) n FROM sources WHERE is_demo=0').n > 0) return 0;
  let n = 0;
  for (const s of seedRows()) if (createSource(s)) n++;
  for (const t of LICENSED_TEMPLATES) if (createSource(t)) n++;
  return n;
}

export function sourceHealth(s, now = Date.now()) {
  if (!s.enabled) return 'inactive';
  if (s.is_demo) return s.last_new_item_at ? 'ok' : 'pending';
  if (s.consecutive_errors >= 5) return 'broken';
  if (s.consecutive_errors > 0) return 'failing';
  if (!s.last_success_at) return 'pending';
  if (s.last_new_item_at && now - s.last_new_item_at > 7 * 86400_000) return 'stale';
  if (!s.last_new_item_at && s.last_success_at && now - s.created_at > 3 * 86400_000) return 'stale';
  return 'ok';
}

export function listSources() {
  const rows = all(`SELECT s.*, (SELECT COUNT(*) FROM articles a WHERE a.source_id=s.id AND a.discovered_at > ?) AS items_24h
    FROM sources s ORDER BY s.priority, s.name`, Date.now() - 86400_000);
  return rows.map((s) => ({ ...s, categories: J(s.categories, []), config: J(s.config, {}), health: sourceHealth(s), etag: undefined, websub_secret: undefined }));
}
