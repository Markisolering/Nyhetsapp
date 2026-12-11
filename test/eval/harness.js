// Testhjälpare: in-memory-databas och inmatning av märkta testartiklar (utan nätverk, utan AI)
process.env.AI_DISABLED = '1';
process.env.NODE_ENV = 'test';
import { openDb } from '../../src/db.js';
import { createSource } from '../../src/sources.js';
import { insertItems } from '../../src/ingest/scheduler.js';
import { get } from '../../src/db.js';
import { loadIndex } from '../../src/pipeline/cluster.js';
import { DEMO_SOURCES } from '../../src/demo/scenarios.js';

export function setupEvalDb() {
  openDb(':memory:');
  for (const s of DEMO_SOURCES) createSource({ ...s, url: `https://${s.key}-test.example/feed` });
  loadIndex();
}

/** Lägger in artiklar i tidsordning. Returnerar Map(articleId -> facitetikett). */
export function loadStories(stories, base = Date.now() - 3 * 3600_000) {
  const labels = new Map();
  const items = [];
  for (const st of stories) st.items.forEach((it, i) => items.push({ ...it, story: st.id, i }));
  items.sort((a, b) => a.t - b.t);
  for (const it of items) {
    const src = get('SELECT * FROM sources WHERE url=?', `https://${it.src}-test.example/feed`);
    const at = base + (it.t + 60) * 60_000;
    src.last_success_at = 1; // ej backfill
    const r = insertItems(src, [{ guid: `${it.story}-${it.i}`, url: `https://${it.src}-test.example/${it.story}-${it.i}`, title: it.title, summary: it.summary, publishedAt: at - 60_000 }], at);
    for (const id of r.newIds) labels.set(id, it.story);
  }
  return labels;
}
