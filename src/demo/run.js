// Demonstrationsläge: matar in SIMULERADE artiklar från fiktiva medier enligt ett tidsschema.
import { get, run, S } from '../db.js';
import { createSource } from '../sources.js';
import { insertItems } from '../ingest/scheduler.js';
import { DEMO_SOURCES, DEMO_STORIES } from './scenarios.js';
import { log } from '../log.js';

const SPEED = Number(process.env.DEMO_SPEED || 6); // demo-minuter per verklig minut

export function setupDemoSources() {
  const map = new Map();
  for (const s of DEMO_SOURCES) {
    const url = `https://demo-${s.key}.example/feed`;
    let row = get('SELECT * FROM sources WHERE url=?', url);
    if (!row) { createSource({ ...s, url, is_demo: 1, notes: 'SIMULERAD KÄLLA – demonstrationsläge' }); row = get('SELECT * FROM sources WHERE url=?', url); }
    map.set(s.key, row);
  }
  return map;
}

export function startDemo({ cycle = Date.now() } = {}) {
  const sources = setupDemoSources();
  const start = Date.now();
  const queue = [];
  for (const story of DEMO_STORIES) story.items.forEach((it, i) => queue.push({ ...it, story: story.id, idx: i }));
  queue.sort((a, b) => a.t - b.t);
  const publish = (it, at) => {
    const s = sources.get(it.src);
    const item = { guid: `demo-${cycle}-${it.story}-${it.idx}`, url: `https://demo-${it.src}.example/${cycle}/${it.story}-${it.idx}`, title: it.title, summary: it.summary, publishedAt: at, author: '' };
    insertItems(s, [item], at + 20_000 + Math.random() * 40_000);
  };
  // Redan "publicerade" artiklar (negativ tid) läggs in direkt, bakdaterade
  for (const it of queue.filter((x) => x.t <= 0)) publish(it, start + it.t * 60_000 / SPEED * 4);
  const future = queue.filter((x) => x.t > 0);
  const timer = setInterval(() => {
    const elapsedDemoMin = ((Date.now() - start) / 60_000) * SPEED;
    while (future.length && future[0].t <= elapsedDemoMin) publish(future.shift(), Date.now());
    if (!future.length) { clearInterval(timer); log.info('Demoscenariot klart – startar om om 10 minuter'); setTimeout(() => startDemo({ cycle: Date.now() }), 10 * 60_000); }
  }, 2000);
  log.warn('DEMONSTRATIONSLÄGE: simulerade nyheter från fiktiva medier matas in', { stories: DEMO_STORIES.length, speed: SPEED });
  return () => clearInterval(timer);
}
