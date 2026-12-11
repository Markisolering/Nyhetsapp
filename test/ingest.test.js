// Insamling mot en lokal HTTP-server: villkorlig hämtning (ETag/304), fördröjning, felhantering och robots.txt
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
process.env.NODE_ENV = 'test';
import { openDb, get, all } from '../src/db.js';
import { createSource } from '../src/sources.js';
import { fetchSource, startScheduler, stopScheduler, nextFetchDelay } from '../src/ingest/scheduler.js';

let items = [];
let hits = { feed: 0, notModified: 0 };
const server = http.createServer((req, res) => {
  if (req.url === '/feed') {
    hits.feed++;
    const etag = `"v${items.length}"`;
    if (req.headers['if-none-match'] === etag) { hits.notModified++; res.writeHead(304); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8', ETag: etag });
    return res.end(`<rss><channel><title>T</title>${items.map((i) => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${new Date(i.pub).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`);
  }
  if (req.url === '/broken') { res.writeHead(500); return res.end('fel'); }
  if (req.url === '/robots.txt') { res.writeHead(200); return res.end('User-agent: *\nDisallow: /private'); }
  if (req.url === '/private/news') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<a href="/private/a">En lång rubrik om något viktigt som hänt</a>'); }
  if (req.url === '/public/news') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<a href="/public/a">En lång rubrik om något viktigt som hänt idag</a><a href="/x">kort</a>'); }
  res.writeHead(404); res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
after(() => server.close());
openDb(':memory:');

test('ny artikel upptäcks vid nästa hämtning och båda tidsstämplarna sparas', async () => {
  const id = createSource({ name: 'Lokal', url: `${base}/feed`, priority: 1, categories: ['inrikes'] });
  const s = () => get('SELECT * FROM sources WHERE id=?', id);
  items = [{ title: 'Gammal artikel', link: `${base}/a1`, pub: Date.now() - 3600_000 }];
  await fetchSource(s());
  const pubAt = Date.now() - 20_000;
  items.push({ title: 'Ny artikel om något', link: `${base}/a2`, pub: pubAt });
  const r = await fetchSource(s());
  assert.equal(r.created, 1);
  const a = get('SELECT * FROM articles WHERE url=?', `${base}/a2`);
  assert.equal(Math.floor(a.published_at / 1000), Math.floor(pubAt / 1000));
  assert.ok(a.discovered_at >= a.published_at);
  assert.ok(!J(a.flags).includes('backfill'));
  // villkorlig hämtning: oförändrat flöde ger 304
  const r3 = await fetchSource(s());
  assert.equal(r3.created, 0); assert.equal(hits.notModified, 1);
  // nästa hämtning schemaläggs inom målfördröjningen för prioriterade källor (1–2 min)
  assert.ok(s().next_fetch_at - Date.now() <= 120_000);
});

test('trasigt flöde registreras med backoff och felräknare', async () => {
  const id = createSource({ name: 'Trasig', url: `${base}/broken` });
  await fetchSource(get('SELECT * FROM sources WHERE id=?', id));
  await fetchSource(get('SELECT * FROM sources WHERE id=?', id));
  const s = get('SELECT * FROM sources WHERE id=?', id);
  assert.equal(s.consecutive_errors, 2);
  assert.match(s.last_error, /HTTP 500/);
  assert.ok(s.next_fetch_at - Date.now() > 150_000, 'exponentiell backoff');
  assert.equal(all('SELECT * FROM fetch_log WHERE source_id=? AND ok=0', id).length, 2);
});

test('HTML-insamling respekterar robots.txt', async () => {
  const blocked = createSource({ name: 'Privat', url: `${base}/private/news`, type: 'html' });
  const r = await fetchSource(get('SELECT * FROM sources WHERE id=?', blocked));
  assert.equal(r.ok, false); assert.match(r.error, /robots/);
  const open = createSource({ name: 'Publik', url: `${base}/public/news`, type: 'html' });
  const r2 = await fetchSource(get('SELECT * FROM sources WHERE id=?', open));
  assert.equal(r2.ok, true); assert.equal(r2.created, 1);
});

test('pollingintervall följer prioritetsnivåerna (1–2, 2–5, 5–10 min)', () => {
  for (const [p, lo, hi] of [[1, 54, 66], [2, 135, 165], [3, 378, 462]]) {
    const d = nextFetchDelay({ priority: p }) / 1000;
    assert.ok(d >= lo && d <= hi, `prio ${p}: ${d}s`);
  }
  assert.ok(nextFetchDelay({ priority: 1, consecutive_errors: 3 }, { error: true }) >= 8 * 60_000);
});

test('schemaläggaren upptäcker ny publicering inom källans intervall (dygnet-runt-loop)', async () => {
  const feedItems = [];
  const srv = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'application/rss+xml' }); res.end(`<rss><channel>${feedItems.map((i) => `<item><title>${i.title}</title><link>${i.link}</link><pubDate>${new Date(i.pub).toUTCString()}</pubDate></item>`).join('')}</channel></rss>`); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/rss`;
  const id = createSource({ name: 'Snabb', url, priority: 1, interval_sec: 2 });
  startScheduler();
  await new Promise((r) => setTimeout(r, 1500)); // första hämtningen (tomt flöde)
  const published = Date.now();
  feedItems.push({ title: 'Breaking: något har hänt', link: `${url}/b1`, pub: published });
  let art; const deadline = Date.now() + 10_000;
  while (!art && Date.now() < deadline) { await new Promise((r) => setTimeout(r, 200)); art = get('SELECT * FROM articles WHERE source_id=?', id); }
  stopScheduler(); srv.close();
  assert.ok(art, 'artikeln upptäcktes');
  const lagMs = art.discovered_at - published;
  assert.ok(lagMs <= 2200 + 1500, `fördröjning ${lagMs} ms ska ligga inom intervallet`);
});

function J(s) { return JSON.parse(s); }
