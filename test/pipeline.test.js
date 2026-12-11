import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupEvalDb, loadStories } from './eval/harness.js';
import { runEval } from './eval/run-eval.js';
import { get, all, run, J } from '../src/db.js';
import { drain } from '../src/pipeline/worker.js';
import { insertItems } from '../src/ingest/scheduler.js';
import { addFeedback, revertFeedback } from '../src/pipeline/feedback.js';
import { scoreEvent, freshness, combine } from '../src/pipeline/scoring.js';
import { recomputeEvent } from '../src/pipeline/metrics.js';
import { CATEGORIES } from '../src/categories.js';

test('händelsegruppering och värdering på det märkta utvärderingssetet', async () => {
  const r = await runEval({ verbose: false });
  assert.ok(r.precision >= 0.97, `precision ${r.precision}`);
  assert.ok(r.recall >= 0.85, `recall ${r.recall}`);
  for (const c of r.checks) assert.ok(c.ok, c.name);
});

test('byråtext markeras som kopia, myndighetsbesked som nya uppgifter', async () => {
  setupEvalDb();
  const labels = loadStories([{ id: 'x', items: [
    { t: 0, src: 'lokal', title: 'Brand i flerfamiljshus i Hamnstad', summary: 'En brand har utbrutit i ett flerfamiljshus på Storgatan i Hamnstad. Räddningstjänsten är på plats.' },
    { t: 5, src: 'riks', title: 'Brand i flerfamiljshus i Hamnstad – boende evakueras (TT)', summary: 'Ett flerfamiljshus på Storgatan i Hamnstad brinner och boende har evakuerats, uppger räddningstjänsten. (TT)' },
    { t: 6, src: 'syd', title: 'Brand i flerfamiljshus i Hamnstad – boende evakueras (TT)', summary: 'Ett flerfamiljshus på Storgatan i Hamnstad brinner och boende har evakuerats, uppger räddningstjänsten. (TT)' },
    { t: 30, src: 'polis', title: 'Polisen bekräftar: en person död i branden i Hamnstad', summary: 'Polisen bekräftar att en person har omkommit i branden på Storgatan i Hamnstad. 34 personer har evakuerats.' },
  ] }]);
  await drain();
  const arts = all('SELECT id, event_id, relation, wire_origin FROM articles ORDER BY id');
  assert.equal(new Set(arts.map((a) => a.event_id)).size, 1, 'alla i samma händelse');
  assert.equal(arts[0].relation, 'new_event');
  assert.equal(arts[2].relation, 'wire_copy');
  assert.equal(arts[2].wire_origin, 'TT');
  assert.equal(arts[3].relation, 'new_info');
  const ev = get('SELECT * FROM events WHERE id=?', arts[0].event_id);
  assert.equal(ev.outlet_count, 4);
  assert.ok(ev.independent_count < ev.outlet_count, 'TT-kopior räknas inte som oberoende bekräftelser');
  const tl = all('SELECT kind FROM event_timeline WHERE event_id=?', ev.id).map((t) => t.kind);
  assert.ok(tl.includes('first_report') && tl.includes('official'));
  assert.ok(all('SELECT * FROM event_scores WHERE event_id=?', ev.id).length >= 1, 'historiska poäng sparas');
});

test('gammal nyhet klättrar inte till toppen bara för att ännu ett medium publicerar samma sak', () => {
  const W = CATEGORIES.inrikes.weights;
  const dims = { newsValue: 60, mediaImpact: 60, velocity: 40, swedishRelevance: 70, developmentPotential: 40, sourceReliability: 80, urgency: 50 };
  const freshP = combine(dims, W, { fresh: freshness(Date.now() - 30 * 60_000) });
  const oldP = combine({ ...dims, mediaImpact: 70, velocity: 55 }, W, { fresh: freshness(Date.now() - 20 * 3600_000) });
  assert.ok(oldP < freshP, `gammal ${oldP} ska vara lägre än färsk ${freshP} trots högre genomslag`);
});

test('en enskild trovärdig källa kan ge hög prioritet utan mediegenomslag', () => {
  const p = combine({ newsValue: 85, mediaImpact: 10, velocity: 5, swedishRelevance: 90, developmentPotential: 60, sourceReliability: 95, urgency: 80 }, CATEGORIES.inrikes.weights, { fresh: 1 });
  assert.ok(p >= 75, `prioritet ${p}`);
});

test('återkoppling lagras, påverkar värderingen och kan återställas', async () => {
  setupEvalDb();
  loadStories([{ id: 'y', items: [{ t: 0, src: 'riks', title: 'Ny skolreform presenteras av regeringen', summary: 'Regeringen föreslår att betygen ska införas från årskurs fyra.' }] }]);
  await drain();
  const ev = get('SELECT * FROM events LIMIT 1');
  const before = ev.priority;
  for (let i = 0; i < 5; i++) {
    // flera undervärderingar i samma kategori ger inlärd uppjustering
    addFeedback(ev.id, 'undervalued', 'test');
  }
  const after = get('SELECT * FROM events WHERE id=?', ev.id);
  assert.equal(after.editorial_status, 'undervalued');
  assert.ok(after.priority > before, `${after.priority} > ${before}`);
  const fbs = all('SELECT id FROM feedback WHERE event_id=?', ev.id);
  for (const f of fbs) revertFeedback(f.id);
  const reverted = get('SELECT * FROM events WHERE id=?', ev.id);
  assert.equal(reverted.editorial_status, 'new');
  assert.equal(reverted.priority, before);
  assert.equal(get('SELECT COUNT(*) n FROM learned_adjustments').n, 0);
});

test('bortsorterad händelse återkommer när genomslaget ökar och ger varning', async () => {
  setupEvalDb();
  loadStories([{ id: 'z', items: [{ t: 0, src: 'noje', title: 'Kändisparet visar upp ny frisyr på Instagram – fansen rasar', summary: 'Bilderna har fått många kommentarer.' }] }]);
  await drain();
  let ev = get('SELECT * FROM events LIMIT 1');
  assert.equal(ev.visibility, 'hidden');
  // Simulera att händelsen visar sig vara stor: myndighetsbesked + många medier med ny information
  run(`UPDATE events SET assessment=? WHERE id=?`, JSON.stringify({ scores: { newsValue: 80, swedishRelevance: 80, developmentPotential: 70, sourceReliability: 80, urgency: 80 } }), ev.id);
  run('UPDATE events SET last_significant_at=? WHERE id=?', Date.now(), ev.id);
  recomputeEvent(ev.id, ['new_info']);
  ev = get('SELECT * FROM events WHERE id=?', ev.id);
  assert.equal(ev.visibility, 'visible');
  assert.ok(all('SELECT kind FROM event_timeline WHERE event_id=?', ev.id).some((t) => t.kind === 'resurfaced'));
  assert.ok(get(`SELECT COUNT(*) n FROM alerts WHERE event_id=? AND type='resurfaced'`, ev.id).n === 1);
  // Ingen upprepad varning utan betydelsefull förändring
  recomputeEvent(ev.id, []); scoreEvent(ev.id);
  assert.equal(get(`SELECT COUNT(*) n FROM alerts WHERE event_id=?  AND type='resurfaced'`, ev.id).n, 1);
});
