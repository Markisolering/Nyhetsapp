import express from 'express';
import path from 'node:path';
import { config, EDITORIAL_STATUSES, SCORE_DIMENSIONS, PRIORITY_TIERS } from '../config.js';
import { CATEGORIES, REGIONS } from '../categories.js';
import { all, get, run, J, S } from '../db.js';
import { bus } from '../bus.js';
import { queryEvents, eventDetail } from './events.js';
import { listSources, createSource, updateSource, deleteSource } from '../sources.js';
import { fetchSource, verifyWebSubSignature, insertItems } from '../ingest/scheduler.js';
import { parseOpml, toOpml, parseFeed } from '../ingest/parse.js';
import { addFeedback, revertFeedback, listFeedback } from '../pipeline/feedback.js';
import { allCategorySettings, saveCategorySettings, allAdjustments, DEFAULT_ALERT_THRESHOLDS } from '../pipeline/settings.js';
import { ALERT_TYPES } from '../pipeline/alerts.js';
import { missedReport, resolveRange } from '../analysis/missed.js';
import { adminStats } from '../analysis/stats.js';
import { aiAvailable } from '../ai/client.js';
import { log } from '../log.js';
import { processOnce } from '../pipeline/worker.js';

const wrap = (fn) => (req, res) => { try { const r = fn(req, res); if (r instanceof Promise) r.catch((e) => fail(res, e)); } catch (e) { fail(res, e); } };
function fail(res, e) { log.warn('API-fel', { error: e.message }); if (!res.headersSent) res.status(e.status || 400).json({ error: e.message }); }

function requireAdmin(req, res, next) {
  if (!config.adminToken || req.get('x-admin-token') === config.adminToken) return next();
  res.status(401).json({ error: 'Admin-token krävs' });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Referrer-Policy', 'no-referrer'); next(); });

  // WebSub (push) – rå kropp krävs för signaturkontroll
  app.get('/websub/:id', (req, res) => {
    const s = get('SELECT * FROM sources WHERE id=?', Number(req.params.id));
    if (!s || req.query['hub.topic'] !== s.websub_topic) return res.status(404).end();
    if (req.query['hub.mode'] === 'subscribe' && req.query['hub.lease_seconds']) run('UPDATE sources SET websub_expires=? WHERE id=?', Date.now() + Number(req.query['hub.lease_seconds']) * 1000, s.id);
    res.type('text/plain').send(String(req.query['hub.challenge'] || ''));
  });
  app.post('/websub/:id', express.raw({ type: '*/*', limit: '5mb' }), (req, res) => {
    const s = get('SELECT * FROM sources WHERE id=?', Number(req.params.id));
    if (!s) return res.status(404).end();
    if (!verifyWebSubSignature(s, req.body, req.get('x-hub-signature-256') || req.get('x-hub-signature'))) return res.status(202).end(); // ignorera osignerat (spec: 2xx)
    try { const feed = parseFeed(req.body.toString('utf8'), req.get('content-type') || ''); const r = insertItems(s, feed.items); if (r.created) { bus.emit('ingest', { sourceId: s.id, created: r.created, push: true }); processOnce(); } } catch (e) { log.warn('WebSub-tolkning misslyckades', { source: s.name, error: e.message }); }
    res.status(204).end();
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/meta', (req, res) => res.json({
    demoMode: config.demoMode, aiAvailable: aiAvailable(), categories: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, { label: v.label, subcategories: v.subcategories }])),
    statuses: EDITORIAL_STATUSES, dimensions: SCORE_DIMENSIONS, regions: [...new Set(Object.values(REGIONS))], alertTypes: ALERT_TYPES, tiers: PRIORITY_TIERS, adminTokenRequired: Boolean(config.adminToken),
  }));

  // --- Händelser ---
  app.get('/api/events', wrap((req, res) => res.json({ events: queryEvents(req.query), at: Date.now() })));
  app.get('/api/events/:id', wrap((req, res) => { const d = eventDetail(Number(req.params.id)); if (!d) return res.status(404).json({ error: 'Saknas' }); res.json(d); }));
  app.post('/api/events/:id/feedback', wrap((req, res) => res.json({ id: addFeedback(Number(req.params.id), req.body.label, req.body.note || null, req.body.user || null) })));
  app.get('/api/feedback', wrap((req, res) => res.json({ feedback: listFeedback(), adjustments: allAdjustments() })));
  app.post('/api/feedback/:id/revert', wrap((req, res) => res.json({ ok: revertFeedback(Number(req.params.id)) })));

  // --- Livestream (Server-Sent Events) ---
  app.get('/api/stream', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write(`event: hello\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`);
    let pending = new Set(); let flushT = null;
    const flush = () => { flushT = null; if (pending.size) { res.write(`event: events\ndata: ${JSON.stringify({ ids: [...pending] })}\n\n`); pending = new Set(); } };
    const onEvent = (e) => { pending.add(e.id); if (!flushT) flushT = setTimeout(flush, 1500); };
    const onAlert = (a) => res.write(`event: alert\ndata: ${JSON.stringify(a)}\n\n`);
    const onIngest = (i) => res.write(`event: ingest\ndata: ${JSON.stringify(i)}\n\n`);
    bus.on('event', onEvent); bus.on('alert', onAlert); bus.on('ingest', onIngest);
    const hb = setInterval(() => res.write(`: ping\n\n`), 25000);
    req.on('close', () => { clearInterval(hb); clearTimeout(flushT); bus.off('event', onEvent); bus.off('alert', onAlert); bus.off('ingest', onIngest); });
  });

  // --- Varningar ---
  app.get('/api/alerts', wrap((req, res) => res.json({ alerts: all(`SELECT a.*, e.primary_category FROM alerts a LEFT JOIN events e ON e.id=a.event_id ORDER BY a.at DESC LIMIT ?`, Math.min(500, Number(req.query.limit) || 100)), unread: get('SELECT COUNT(*) n FROM alerts WHERE read_at IS NULL').n })));
  app.post('/api/alerts/read', wrap((req, res) => { if (req.body.id) run('UPDATE alerts SET read_at=? WHERE id=?', Date.now(), req.body.id); else run('UPDATE alerts SET read_at=? WHERE read_at IS NULL', Date.now()); res.json({ ok: true }); }));

  // --- Sparade filter och bevakningsprofiler ---
  app.get('/api/filters', wrap((req, res) => res.json({ filters: all('SELECT * FROM saved_filters ORDER BY name').map((f) => ({ ...f, query: J(f.query, {}) })) })));
  app.post('/api/filters', wrap((req, res) => { const { name, kind = 'filter', query = {}, alert = 0 } = req.body; if (!name) throw new Error('Namn krävs'); const r = run('INSERT INTO saved_filters (name,kind,query,alert,created_at) VALUES (?,?,?,?,?)', name, kind, S(query), alert ? 1 : 0, Date.now()); res.json({ id: Number(r.lastInsertRowid) }); }));
  app.delete('/api/filters/:id', wrap((req, res) => { run('DELETE FROM saved_filters WHERE id=?', Number(req.params.id)); res.json({ ok: true }); }));

  // --- Kategorier: vikter och varningströsklar ---
  app.get('/api/categories', wrap((req, res) => res.json({ settings: allCategorySettings(), defaults: Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.weights])), alertDefaults: DEFAULT_ALERT_THRESHOLDS })));
  app.put('/api/categories/:key', requireAdmin, wrap((req, res) => { if (!CATEGORIES[req.params.key]) throw new Error('Okänd kategori'); saveCategorySettings(req.params.key, req.body); res.json({ ok: true }); }));

  // --- Källor ---
  app.get('/api/sources', wrap((req, res) => res.json({ sources: listSources() })));
  app.post('/api/sources', requireAdmin, wrap((req, res) => { const id = createSource(req.body); if (!id) throw new Error('Källan finns redan'); res.json({ id }); }));
  app.put('/api/sources/:id', requireAdmin, wrap((req, res) => { updateSource(Number(req.params.id), req.body); res.json({ ok: true }); }));
  app.delete('/api/sources/:id', requireAdmin, wrap((req, res) => { deleteSource(Number(req.params.id)); res.json({ ok: true }); }));
  app.post('/api/sources/:id/fetch', requireAdmin, wrap(async (req, res) => { const s = get('SELECT * FROM sources WHERE id=?', Number(req.params.id)); if (!s) throw new Error('Saknas'); res.json(await fetchSource(s)); }));
  app.get('/api/sources/:id/log', wrap((req, res) => res.json({ log: all('SELECT * FROM fetch_log WHERE source_id=? ORDER BY at DESC LIMIT 50', Number(req.params.id)) })));
  app.post('/api/sources/import-opml', requireAdmin, express.text({ type: '*/*', limit: '5mb' }), wrap((req, res) => {
    const body = typeof req.body === 'string' ? req.body : req.body?.opml || '';
    const defaults = J(req.query.defaults, {}) || {};
    let created = 0, skipped = 0;
    for (const o of parseOpml(body)) { try { if (createSource({ ...defaults, name: o.name, url: o.url, homepage: o.homepage, language: o.language || defaults.language || 'sv', notes: o.folder ? `OPML-mapp: ${o.folder}` : null })) created++; else skipped++; } catch { skipped++; } }
    res.json({ created, skipped });
  }));
  app.get('/api/sources/export-opml', wrap((req, res) => res.type('text/x-opml').attachment('nyhetsradar-kallor.opml').send(toOpml(all('SELECT * FROM sources WHERE is_demo=0')))));

  // --- Analys och administration ---
  app.get('/api/analysis/report', wrap((req, res) => res.json(missedReport(resolveRange(req.query)))));
  app.get('/api/admin/stats', wrap((req, res) => res.json(adminStats())));
  app.get('/api/admin/logs', wrap((req, res) => res.json({ logs: log.recent(300, req.query.level) })));
  app.get('/healthz', (req, res) => res.json({ ok: true, at: Date.now() }));

  app.use(express.static(path.resolve('public'), { maxAge: '5m' }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.resolve('public/index.html')));
  return app;
}
