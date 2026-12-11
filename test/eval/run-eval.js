// Utvärdering: händelsegruppering (B-cubed precision/recall), bortsortering och tidig upptäckt.
// Kör: npm run eval   (utan AI – mäter regel/embedding-baslinjen; med ANTHROPIC_API_KEY mäts även AI-lagret)
import { setupEvalDb, loadStories } from './harness.js';
import { all, get, J } from '../../src/db.js';
import { drain } from '../../src/pipeline/worker.js';
import { EVAL_STORIES } from './clustering-set.js';

export async function runEval({ verbose = true } = {}) {
  setupEvalDb();
  const labels = loadStories(EVAL_STORIES);
  await drain(80);
  const arts = all('SELECT id, event_id, title FROM articles');
  const byEvent = new Map(), byLabel = new Map();
  for (const a of arts) {
    const lab = labels.get(a.id); if (!lab) continue;
    if (!byEvent.has(a.event_id)) byEvent.set(a.event_id, []); byEvent.get(a.event_id).push(a.id);
    if (!byLabel.has(lab)) byLabel.set(lab, []); byLabel.get(lab).push(a.id);
  }
  // B-cubed
  let P = 0, R = 0, n = 0;
  const evOf = new Map(); for (const [ev, ids] of byEvent) for (const id of ids) evOf.set(id, ev);
  for (const a of arts) {
    const lab = labels.get(a.id); if (!lab) continue;
    const cluster = byEvent.get(a.event_id) || [];
    const gold = byLabel.get(lab);
    const correct = cluster.filter((x) => labels.get(x) === lab).length;
    P += correct / cluster.length; R += correct / gold.length; n++;
  }
  const precision = P / n, recall = R / n, f1 = (2 * precision * recall) / (precision + recall);
  const errors = [];
  for (const [ev, ids] of byEvent) { const labs = new Set(ids.map((i) => labels.get(i))); if (labs.size > 1) errors.push({ type: 'felaktig sammanslagning', event: ev, labels: [...labs] }); }
  for (const [lab, ids] of byLabel) { const evs = new Set(ids.map((i) => evOf.get(i))); if (evs.size > 1) errors.push({ type: 'uppdelad händelse', label: lab, events: evs.size }); }

  // Bortsortering och kvadranter
  const ev = (label) => { const id = byLabel.get(label)?.[0]; const a = get('SELECT event_id FROM articles WHERE id=?', id); return get('SELECT * FROM events WHERE id=?', a.event_id); };
  const checks = [
    ['Reklam bortsorterad', ev('reklam').visibility === 'hidden'],
    ['Krönika bortsorterad', ev('opinion').visibility === 'hidden'],
    ['Horoskop bortsorterat', ev('horoskop').visibility === 'hidden'],
    ['Explosion synlig i huvudflödet', ev('explosion').visibility === 'visible'],
    ['Explosion högre prioritet än lokalt lopp', ev('explosion').priority > ev('lokal-lopp').priority],
    ['Insulinbrist (en officiell källa) synlig', ev('lakemedel').visibility === 'visible'],
    ['Insulinbrist prioritet ≥ 50 trots ett enda medium', ev('lakemedel').priority >= 50],
    ['Viralt kändisklipp: lågt nyhetsvärde', J(ev('viral').scores, {}).newsValue < 45],
    ['Viralt kändisklipp: markerat för omprövning eller bortsorterat med högt genomslag', ['reconsider'].includes(ev('viral').quadrant) || J(ev('viral').scores, {}).mediaImpact >= 50],
    ['Byråtext räknas som spridning, inte oberoende bekräftelse (explosion)', ev('explosion').independent_count < ev('explosion').outlet_count],
  ];
  const result = { articles: n, events: byEvent.size, goldEvents: byLabel.size, precision, recall, f1, errors, checks: checks.map(([name, ok]) => ({ name, ok })) };
  if (verbose) {
    console.log(`\nHändelsegruppering: ${n} artiklar, ${byEvent.size} händelser (facit ${byLabel.size})`);
    console.log(`  B-cubed precision ${(precision * 100).toFixed(1)} %, recall ${(recall * 100).toFixed(1)} %, F1 ${(f1 * 100).toFixed(1)} %`);
    for (const e of errors) console.log('  -', e.type, JSON.stringify(e.labels || e.label), e.events ? `(${e.events} delar)` : '');
    console.log('\nNyhetsvärdering och bortsortering:');
    for (const c of result.checks) console.log(`  ${c.ok ? '✔' : '✘'} ${c.name}`);
    console.log('\nHändelser:');
    for (const e of all('SELECT * FROM events WHERE merged_into IS NULL ORDER BY priority DESC')) console.log(`  ${String(e.priority).padStart(3)} ${e.visibility.padEnd(7)} ${String(e.quadrant).padEnd(10)} medier=${e.outlet_count} oberoende=${e.independent_count} | ${e.sv_title}`);
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.env.NODE_ENV = 'test';
  runEval().then((r) => process.exit(r.f1 > 0.85 ? 0 : 1));
}
