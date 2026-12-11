import crypto from 'node:crypto';
import { all, get, run, J, S, tx } from '../db.js';
import { config, PRIORITY_TIERS } from '../config.js';
import { COLLECTORS } from './collectors.js';
import { canonicalUrl, sha1, titleKey, minhash, detectLang, detectWireOrigin } from '../util/text.js';
import { log } from '../log.js';
import { bus } from '../bus.js';
import { httpGet } from './http.js';

const BACKFILL_MAX_AGE_MS = 48 * 3600_000;
let running = 0;
let timer = null;
const inFlight = new Set();

export function baseInterval(source) {
  return (source.interval_sec || PRIORITY_TIERS[source.priority]?.intervalSec || 150) * 1000;
}

/** Nästa hämtning: basintervall ± jitter, backoff vid fel, mild utglesning för tysta flöden. */
export function nextFetchDelay(source, { error = false, retryAfterSec = 0, quietHours = 0 } = {}) {
  const base = baseInterval(source);
  if (error) {
    const n = Math.min((source.consecutive_errors || 0) + 1, 8);
    return Math.max(retryAfterSec * 1000, Math.min(base * 2 ** n, 3600_000));
  }
  let d = base;
  if (quietHours > 12) d = Math.min(base * 2, base + 300_000); // aldrig mer än +5 min för tysta flöden
  const jitter = d * 0.1 * (Math.random() * 2 - 1);
  return Math.round(d + jitter);
}

export function insertItems(source, items, now = Date.now()) {
  let created = 0; const newIds = [];
  const firstFetch = !source.last_success_at;
  tx(() => {
    for (const it of items) {
      if (!it.title || !it.url) continue;
      const canon = canonicalUrl(it.url);
      const pub = it.publishedAt && it.publishedAt <= now + 3600_000 ? it.publishedAt : null;
      if (pub && now - pub > BACKFILL_MAX_AGE_MS) continue; // för gammalt för bevakningen
      const exists = get('SELECT id FROM articles WHERE source_id=? AND (canonical_url=? OR (guid IS NOT NULL AND guid=?))', source.id, canon, it.guid || '\u0000');
      if (exists) continue;
      const text = `${it.title}. ${it.summary || ''}`;
      const flags = [];
      if (firstFetch) flags.push('backfill');
      const r = run(`INSERT OR IGNORE INTO articles (source_id,url,canonical_url,guid,title,summary,author,lang,published_at,discovered_at,content_hash,title_key,shingles,flags,wire_origin,is_demo)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        source.id, it.url, canon, it.guid || null, it.title.slice(0, 500), (it.summary || '').slice(0, 2000), (it.author || '').slice(0, 200) || null,
        detectLang(text, source.language || 'sv'), pub, now, sha1(`${it.title}|${(it.summary || '').slice(0, 300)}`.toLowerCase()), titleKey(it.title),
        S(minhash(text)), S(flags), detectWireOrigin(`${it.summary || ''} ${it.author || ''}`), source.is_demo ? 1 : 0);
      if (r.changes) { created++; newIds.push(Number(r.lastInsertRowid)); }
    }
    if (created) run('UPDATE sources SET items_total = items_total + ?, last_new_item_at=? WHERE id=?', created, now, source.id);
  });
  return { created, newIds };
}

export async function fetchSource(source) {
  const started = Date.now();
  source.configObj = J(source.config, {});
  const collector = COLLECTORS[source.type] || COLLECTORS.rss;
  try {
    const res = await collector(source);
    const { created } = res.items?.length ? insertItems(source, res.items) : { created: 0 };
    const quietHours = source.last_new_item_at ? (Date.now() - source.last_new_item_at) / 3600_000 : 0;
    run(`UPDATE sources SET last_fetch_at=?, last_success_at=?, last_error=NULL, consecutive_errors=0, next_fetch_at=?,
         etag=COALESCE(?,etag), last_modified=COALESCE(?,last_modified), websub_hub=COALESCE(?,websub_hub), websub_topic=COALESCE(?,websub_topic) WHERE id=?`,
      started, Date.now(), Date.now() + nextFetchDelay(source, { quietHours: created ? 0 : quietHours }),
      res.etag || null, res.lastModified || null, res.hub || null, res.self || null, source.id);
    run('INSERT INTO fetch_log (source_id,at,ok,http_status,items,new_items,ms) VALUES (?,?,?,?,?,?,?)', source.id, started, 1, res.status, res.items?.length || 0, created, Date.now() - started);
    if (created) bus.emit('ingest', { sourceId: source.id, created });
    if (res.hub && config.publicUrl && (!source.websub_expires || source.websub_expires < Date.now() + 86400_000)) subscribeWebSub({ ...source, websub_hub: res.hub, websub_topic: res.self || source.url }).catch(() => {});
    return { ok: true, created, items: res.items?.length || 0 };
  } catch (e) {
    const msg = e.name === 'AbortError' ? 'Tidsgräns överskreds' : (e.message || String(e));
    const errors = (source.consecutive_errors || 0) + 1;
    run('UPDATE sources SET last_fetch_at=?, last_error=?, consecutive_errors=?, next_fetch_at=? WHERE id=?',
      started, msg.slice(0, 500), errors, Date.now() + (e.permanent ? 24 * 3600_000 : nextFetchDelay(source, { error: true, retryAfterSec: e.retryAfterSec || 0 })), source.id);
    run('INSERT INTO fetch_log (source_id,at,ok,http_status,items,new_items,ms,error) VALUES (?,?,?,?,?,?,?,?)', source.id, started, 0, e.status || null, 0, 0, Date.now() - started, msg.slice(0, 300));
    if (errors === 3 || errors === 10) log.warn('Källa fallerar upprepade gånger', { source: source.name, errors, error: msg });
    return { ok: false, error: msg };
  }
}

async function tick() {
  const now = Date.now();
  const free = config.fetchConcurrency - running;
  if (free <= 0) return;
  const due = all(`SELECT * FROM sources WHERE enabled=1 AND is_demo=0 AND next_fetch_at <= ? ORDER BY priority ASC, next_fetch_at ASC LIMIT ?`, now, free + inFlight.size);
  for (const s of due) {
    if (inFlight.has(s.id) || running >= config.fetchConcurrency) continue;
    inFlight.add(s.id); running++;
    fetchSource(s).finally(() => { inFlight.delete(s.id); running--; });
  }
}

export function startScheduler() {
  if (timer) return;
  timer = setInterval(() => tick().catch((e) => log.error('Schemaläggarfel', { error: e.message })), 1000);
  log.info('Insamling startad', { concurrency: config.fetchConcurrency });
}
export function stopScheduler() { clearInterval(timer); timer = null; }
export function schedulerStats() { return { running, inFlight: inFlight.size }; }

// ---------- WebSub (push) ----------
export async function subscribeWebSub(source) {
  const secret = source.websub_secret || crypto.randomBytes(16).toString('hex');
  const callback = `${config.publicUrl}/websub/${source.id}`;
  const body = new URLSearchParams({ 'hub.mode': 'subscribe', 'hub.topic': source.websub_topic, 'hub.callback': callback, 'hub.secret': secret, 'hub.lease_seconds': String(7 * 86400) });
  const res = await fetch(source.websub_hub, { method: 'POST', body, headers: { 'User-Agent': config.userAgent } });
  if (res.status === 202 || res.status === 204) {
    run('UPDATE sources SET websub_secret=?, websub_expires=? WHERE id=?', secret, Date.now() + 7 * 86400_000, source.id);
    log.info('WebSub-prenumeration begärd', { source: source.name, hub: source.websub_hub });
  }
}

export function verifyWebSubSignature(source, rawBody, header) {
  if (!source.websub_secret || !header) return false;
  const [algo, sig] = header.split('=');
  if (!['sha1', 'sha256', 'sha384', 'sha512'].includes(algo)) return false;
  const expected = crypto.createHmac(algo, source.websub_secret).update(rawBody).digest('hex');
  return sig && expected.length === sig.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
}

// ---------- Redaktionens egna publiceringar (för analys av missade nyheter) ----------
export async function fetchOwnPublished() {
  if (!config.ownPublishedFeed) return;
  try {
    const { parseFeed } = await import('./parse.js');
    const res = await httpGet(config.ownPublishedFeed);
    const feed = parseFeed(res.body, res.headers.get('content-type') || '');
    for (const it of feed.items) run('INSERT OR IGNORE INTO own_published (url,title,published_at,discovered_at) VALUES (?,?,?,?)', canonicalUrl(it.url), it.title, it.publishedAt || Date.now(), Date.now());
  } catch (e) { log.warn('Kunde inte hämta egna publiceringar', { error: e.message }); }
}
