import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupEvalDb, loadStories } from './eval/harness.js';
import { EVAL_STORIES } from './eval/clustering-set.js';
import { drain } from '../src/pipeline/worker.js';
import { createApp } from '../src/api/server.js';

setupEvalDb();
loadStories(EVAL_STORIES);
await drain();
const server = createApp().listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());
const j = (p, o) => fetch(base + p, o).then((r) => r.json());

test('huvudflödet döljer bortsorterat, ofiltrerad vy visar allt', async () => {
  const main = await j('/api/events?view=main');
  const all = await j('/api/events?view=all');
  const hidden = await j('/api/events?view=hidden');
  assert.ok(main.events.every((e) => e.visibility === 'visible'));
  assert.equal(main.events.length + hidden.events.length, all.events.length);
  assert.ok(hidden.events.some((e) => /Annons/.test(e.sv_title)));
});

test('kategorifilter, sortering och minsta antal medier', async () => {
  const sport = await j('/api/events?view=all&category=sport');
  assert.ok(sport.events.length && sport.events.every((e) => e.categories.includes('sport')));
  const byOutlets = await j('/api/events?view=all&sort=outlets');
  const counts = byOutlets.events.map((e) => e.outlet_count);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
  const min3 = await j('/api/events?view=all&minOutlets=3');
  assert.ok(min3.events.every((e) => e.outlet_count >= 3));
  const ent = await j('/api/events?view=all&entity=Norrvik');
  assert.ok(ent.events.length >= 1);
});

test('detaljvy innehåller källor, tidslinje, historik och länkar', async () => {
  const { events } = await j('/api/events?view=all&sort=outlets&limit=1');
  const d = await j(`/api/events/${events[0].id}`);
  assert.ok(d.articles.length >= 3);
  assert.ok(d.articles.every((a) => a.url.startsWith('https://')));
  assert.ok(d.timeline.length >= 1 && d.history.length >= 1);
  assert.ok(d.metrics.series.length >= 1);
});

test('återkoppling via API', async () => {
  const { events } = await j('/api/events?view=all&limit=1');
  const r = await j(`/api/events/${events[0].id}/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'watch' }) });
  assert.ok(r.id);
  const fb = await j('/api/feedback');
  assert.equal(fb.feedback[0].label, 'watch');
  const bad = await fetch(`${base}/api/events/${events[0].id}/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'hack' }) });
  assert.equal(bad.status, 400);
});

test('OPML-import och källor', async () => {
  const opml = '<opml version="2.0"><body><outline text="X" xmlUrl="https://x-import.example/rss"/></body></opml>';
  const r = await j('/api/sources/import-opml?defaults=' + encodeURIComponent(JSON.stringify({ categories: ['ekonomi'] })), { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: opml });
  assert.equal(r.created, 1);
  const { sources } = await j('/api/sources');
  const s = sources.find((x) => x.url === 'https://x-import.example/rss');
  assert.deepEqual(s.categories, ['ekonomi']);
  assert.equal(s.health, 'pending');
});

test('SSE-ström svarar', async () => {
  const ctrl = new AbortController();
  const res = await fetch(base + '/api/stream', { signal: ctrl.signal });
  const reader = res.body.getReader();
  const { value } = await reader.read();
  assert.match(new TextDecoder().decode(value), /event: hello/);
  ctrl.abort();
});

test('analysrapport och adminstatistik', async () => {
  const r = await j('/api/analysis/report?preset=day');
  assert.ok(r.totals.events > 0 && Array.isArray(r.unnoticed) && r.latency);
  const s = await j('/api/admin/stats');
  assert.ok(s.articles.total > 0 && s.ai);
});
