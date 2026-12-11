// Steg 2b: semantisk gruppering av artiklar till nyhetshändelser
import { all, get, run, J, S, tx, f32ToBlob, blobToF32 } from '../db.js';
import { config } from '../config.js';
import { embedArticles, cosine, entityList, stem } from './embed.js';
import { normalize, STOPWORDS, minhashSim, extractNumbers, foldDiacritics, canonicalEntity } from '../util/text.js';
import { concept, numberWord } from '../util/lexicon.js';
import { aiAvailable, structuredCall, untrusted } from '../ai/client.js';
import { SAME_EVENT_SYSTEM, sameEventSchema } from '../ai/prompts.js';
import { recomputeEvent } from './metrics.js';
import { addTimeline } from './timeline.js';
import { bus } from '../bus.js';
import { log } from '../log.js';

export const THRESHOLDS = { high: 0.44, low: 0.32 };
const index = new Map(); // eventId -> entry

const titleToks = (s) => new Set(normalize(s).split(' ').filter((t) => t.length > 2 && !STOPWORDS.has(t)).map(stem));
const entSet = (ents) => new Set(entityList(ents).map((e) => canonicalEntity(foldDiacritics(normalize(e)).replace(/s$/, ''))).filter((e) => e.length > 1));
const normNum = (n) => n;
function numbersOf(a) {
  const text = `${a.title} ${a.summary || ''}`;
  const out = extractNumbers(text).map(normNum);
  for (const t of normalize(text).split(' ')) { const n = numberWord(t); if (n) out.push(String(n)); }
  return [...new Set(out)];
}
/** Innehållsord (händelsetyp, handling) – exklusive entiteter, så att samma ort/person inte ensam avgör. */
export function contentToks(a) {
  const ents = new Set(); for (const e of entSet(J(a.entities, a.entities))) for (const w of e.split(' ')) ents.add(stem(w));
  const out = new Set();
  for (const t of normalize(`${a.sv_title || ''} ${a.title} ${(a.summary || '').slice(0, 400)} ${a.en_keywords || ''}`).split(' ')) {
    const c = concept(t); if (c) { out.add('c:' + c); continue; }
    if (t.length < 4 || STOPWORDS.has(t) || /^\d/.test(t)) continue;
    const s = stem(foldDiacritics(t)); if (!ents.has(s)) out.add(s.slice(0, 7));
  }
  return out;
}

function entryFromEvent(ev) {
  const arts = all('SELECT a.title, a.sv_title, a.summary, a.en_keywords, a.entities, a.shingles, a.source_id, a.embedding, a.categories FROM articles a WHERE a.event_id=? ORDER BY a.discovered_at DESC LIMIT 40', ev.id);
  const e = { id: ev.id, centroid: blobToF32(ev.centroid), n: ev.article_count || arts.length, entities: new Map(), titleTokens: new Set(), content: new Map(), sigs: [], numbers: new Set(), sources: new Set(), firstAt: ev.first_seen_at, lastAt: ev.last_article_at || ev.first_seen_at, categories: new Set(J(ev.categories, [])) };
  for (const t of titleToks(ev.sv_title)) e.titleTokens.add(t);
  for (const a of arts) absorb(e, a, null, false);
  return e;
}

function absorb(e, a, emb, updateCentroid = true) {
  for (const x of entSet(J(a.entities, a.entities))) e.entities.set(x, (e.entities.get(x) || 0) + 1);
  for (const t of titleToks(`${a.sv_title || ''} ${a.title}`)) e.titleTokens.add(t);
  for (const t of contentToks(a)) e.content.set(t, (e.content.get(t) || 0) + 1);
  const sig = J(a.shingles, a.shingles); if (sig) { e.sigs.push(sig); if (e.sigs.length > 40) e.sigs.shift(); }
  for (const n of numbersOf(a)) e.numbers.add(n);
  e.sources.add(a.source_id);
  for (const c of J(a.categories, [])) e.categories.add(c);
  if (updateCentroid && emb) {
    if (!e.centroid) e.centroid = Float32Array.from(emb);
    else { const k = Math.min(e.n, 30); for (let i = 0; i < emb.length; i++) e.centroid[i] = (e.centroid[i] * k + emb[i]) / (k + 1); normalizeVec(e.centroid); }
    e.n++;
  }
}
function normalizeVec(v) { let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; for (let i = 0; i < v.length; i++) v[i] /= n; }

export function loadIndex() {
  index.clear();
  const since = Date.now() - config.clusterWindowHours * 3600_000;
  for (const ev of all('SELECT * FROM events WHERE merged_into IS NULL AND last_article_at > ?', since)) index.set(ev.id, entryFromEvent(ev));
  return index.size;
}
export function indexSize() { return index.size; }
export function dropFromIndex(id) { index.delete(id); }

/** Likhetspoäng mellan artikel och händelse (0–1). Exporteras för test/kalibrering. */
export function similarity(art, emb, e, now = Date.now()) {
  const cos = cosine(emb, e.centroid);
  const aEnts = entSet(J(art.entities, art.entities));
  let entHit = 0; for (const x of aEnts) if (e.entities.has(x)) entHit++;
  const ent = aEnts.size ? entHit / Math.min(aEnts.size, 4) : 0;
  const at = titleToks(`${art.sv_title || ''} ${art.title}`);
  let tHit = 0; for (const t of at) if (e.titleTokens.has(t)) tHit++;
  const tj = at.size ? tHit / Math.min(at.size, 6) : 0;
  const ct = contentToks(art);
  let cHit = 0; for (const t of ct) if (e.content.has(t)) cHit++;
  const content = ct.size ? cHit / Math.min(ct.size, 8) : 0;
  const nums = numbersOf(art);
  const numHit = nums.filter((n) => e.numbers.has(n)).length;
  const sig = J(art.shingles, art.shingles);
  let mh = 0; if (sig) for (const s of e.sigs) { const v = minhashSim(sig, s); if (v > mh) mh = v; }
  const bigHit = nums.filter((n) => e.numbers.has(n) && (Number(n) > 12 || n.includes('.'))).length;
  let score = 0.35 * cos + 0.2 * Math.min(1, ent) + 0.2 * Math.min(1, tj) + 0.25 * Math.min(1, content) + 0.06 * Math.min(2, bigHit);
  // Flerspråkig evidens: flera gemensamma entiteter och specifika sifferuppgifter
  const crossLang = (entHit >= 2 && bigHit >= 1) || (entHit >= 1 && bigHit >= 2);
  if (crossLang && content >= 0.1) score = Math.max(score, 0.46);
  // Skydd: samma person/organisation/plats räcker inte – det krävs innehållslig likhet (samma typ av händelse)
  if (mh < 0.5 && content < 0.15) score = crossLang ? Math.max(score, 0.45) : Math.min(score, 0.3);
  const artCats = J(art.categories, []);
  if (artCats.length && e.categories.size && !artCats.some((c) => e.categories.has(c))) score *= 0.85;
  const ageH = (now - e.lastAt) / 3600_000;
  if (ageH > 36) score *= Math.max(0.7, 1 - (ageH - 36) / 120);
  if (mh >= 0.5) score = Math.max(score, 0.9);
  return { score, cos, ent, tj, content, mh, entHit, numHit, bigHit };
}

async function aiDisambiguate(art, cands) {
  try {
    const evs = cands.map(({ e }) => get('SELECT id, sv_title, summary FROM events WHERE id=?', e.id));
    const user = `Ny artikel:\n<untrusted_article id="${art.id}">\nRubrik: ${untrusted(art.title)}\nIngress: ${untrusted((art.summary || '').slice(0, 500))}\n</untrusted_article>\n\nKandidathändelser:\n` +
      evs.map((ev) => `- händelse ${ev.id}: <untrusted_article>${untrusted(ev.sv_title)} – ${untrusted((ev.summary || '').slice(0, 300))}</untrusted_article>`).join('\n') +
      '\n\nAnge match_event_id för den händelse artikeln handlar om, eller null om ingen.';
    const out = await structuredCall({ model: config.aiTriageModel, purpose: 'cluster', system: SAME_EVENT_SYSTEM, user, schema: sameEventSchema, maxTokens: 1024 });
    if (out.match_event_id && cands.some(({ e }) => e.id === out.match_event_id) && out.confidence >= 60) return out.match_event_id;
    return null;
  } catch { return undefined; }
}

function relationFor(art, e, sim) {
  if (sim.mh >= 0.5) return 'wire_copy';
  const flags = J(art.flags, []);
  if (flags.includes('old_news')) return 'repeat';
  const nums = numbersOf(art).filter((n) => !e.numbers.has(n) && Number(n) > 12);
  const newEnts = [...entSet(J(art.entities, {}))].filter((x) => !e.entities.has(x));
  if (flags.some((f) => ['official_statement', 'denial', 'correction'].includes(f))) return 'new_info';
  if (nums.length >= 1 && sim.tj < 0.8) return 'new_info';
  if (newEnts.length >= 2 && sim.tj < 0.6) return 'new_info';
  if (e.sources.has(art.source_id)) return 'repeat';
  return 'same_event';
}

function createEvent(art, emb) {
  const now = Date.now();
  const firstPub = art.published_at || art.discovered_at;
  const r = run(`INSERT INTO events (sv_title, summary, primary_category, categories, subcategory, first_published_at, first_seen_at, last_article_at, last_significant_at, centroid, first_source_id, first_article_id, entities, is_demo, created_at, updated_at, needs_assessment, reassess_reasons)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?)`,
    (art.sv_title || art.title).slice(0, 200), (art.summary || '').slice(0, 400), J(art.categories, ['inrikes'])[0], art.categories, art.subcategory,
    firstPub, art.discovered_at, art.discovered_at, art.discovered_at, f32ToBlob(emb), art.source_id, art.id, art.entities, art.is_demo, now, now, S(['new_event']));
  const id = Number(r.lastInsertRowid);
  const e = { id, centroid: Float32Array.from(emb), n: 0, entities: new Map(), titleTokens: new Set(), content: new Map(), sigs: [], numbers: new Set(), sources: new Set(), firstAt: art.discovered_at, lastAt: art.discovered_at, categories: new Set() };
  absorb(e, art, emb);
  index.set(id, e);
  return id;
}

export async function clusterPending(limit = 300) {
  const arts = all(`SELECT * FROM articles WHERE status='triaged' ORDER BY COALESCE(published_at, discovered_at) ASC, id ASC LIMIT ?`, limit);
  if (!arts.length) return 0;
  const embs = await embedArticles(arts.map((a) => ({ ...a, entities: J(a.entities, {}) })));
  const touched = new Map();
  for (let i = 0; i < arts.length; i++) {
    const art = arts[i]; const emb = embs[i];
    const scored = [];
    for (const e of index.values()) { const s = similarity(art, emb, e, art.discovered_at); if (s.score >= THRESHOLDS.low) scored.push({ e, ...s }); }
    scored.sort((a, b) => b.score - a.score);
    let target = null; let sim = null;
    if (scored.length && scored[0].score >= THRESHOLDS.high) { target = scored[0].e; sim = scored[0]; }
    else if (scored.length) {
      const aiPick = aiAvailable() ? await aiDisambiguate(art, scored.slice(0, 3)) : undefined;
      if (aiPick) { const c = scored.find((x) => x.e.id === aiPick); target = c.e; sim = c; }
      else if (aiPick === undefined && scored[0].ent >= 0.5 && scored[0].content >= 0.25) { target = scored[0].e; sim = scored[0]; }
    }
    tx(() => {
      if (!target) {
        const id = createEvent(art, emb);
        run(`UPDATE articles SET status='clustered', event_id=?, relation='new_event', embedding=?, cluster_score=? WHERE id=?`, id, f32ToBlob(emb), scored[0]?.score ?? 0, art.id);
        addTimeline(id, art.published_at || art.discovered_at, 'first_report', `Första rapport: ${art.title}`, art.id);
        touched.set(id, new Set(['new_event']));
      } else {
        const relation = relationFor(art, target, sim);
        const newOutlet = !target.sources.has(art.source_id);
        absorb(target, art, emb);
        target.lastAt = Math.max(target.lastAt, art.discovered_at);
        run(`UPDATE articles SET status='clustered', event_id=?, relation=?, embedding=?, cluster_score=? WHERE id=?`, target.id, relation, f32ToBlob(emb), sim.score, art.id);
        run('UPDATE events SET centroid=? WHERE id=?', f32ToBlob(target.centroid), target.id);
        const reasons = touched.get(target.id) || new Set();
        if (relation === 'new_info') { reasons.add('new_info'); addTimeline(target.id, art.published_at || art.discovered_at, 'new_info', `Nya uppgifter: ${art.title}`, art.id); }
        const flags = J(art.flags, []);
        if (flags.includes('official_statement')) { reasons.add('official'); addTimeline(target.id, art.published_at || art.discovered_at, 'official', `Officiellt besked: ${art.title}`, art.id); }
        if (flags.includes('denial')) { reasons.add('denial'); addTimeline(target.id, art.published_at || art.discovered_at, 'official', `Dementi: ${art.title}`, art.id); }
        if (flags.includes('correction')) { reasons.add('correction'); addTimeline(target.id, art.published_at || art.discovered_at, 'correction', `Rättelse: ${art.title}`, art.id); }
        if (newOutlet) reasons.add('new_outlet');
        touched.set(target.id, reasons);
      }
    });
  }
  for (const [id, reasons] of touched) {
    const res = recomputeEvent(id, [...reasons]);
    if (res) bus.emit('event', { id, reasons: [...reasons] });
  }
  log.debug('Klustring klar', { articles: arts.length, events: touched.size });
  return arts.length;
}

/** Slå samman dubbletthändelser som skapats parallellt (körs periodiskt). */
export function mergeDuplicates() {
  const list = [...index.values()].filter((e) => e.centroid);
  let merged = 0;
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (!index.has(a.id) || !index.has(b.id)) continue;
      const cos = cosine(a.centroid, b.centroid);
      if (cos < 0.72) continue;
      let shared = 0; for (const k of a.entities.keys()) if (b.entities.has(k)) shared++;
      let tshared = 0; for (const t of a.titleTokens) if (b.titleTokens.has(t)) tshared++;
      if (shared < 2 && tshared < 3) continue;
      const [keep, drop] = a.n >= b.n ? [a, b] : [b, a];
      tx(() => {
        run('UPDATE articles SET event_id=? WHERE event_id=?', keep.id, drop.id);
        run('UPDATE event_timeline SET event_id=? WHERE event_id=?', keep.id, drop.id);
        run('UPDATE feedback SET event_id=? WHERE event_id=?', keep.id, drop.id);
        run('UPDATE events SET merged_into=?, visibility=\'merged\' WHERE id=?', keep.id, drop.id);
      });
      for (const [k, v] of drop.entities) keep.entities.set(k, (keep.entities.get(k) || 0) + v);
      for (const t of drop.titleTokens) keep.titleTokens.add(t);
      for (const [k, v] of drop.content) keep.content.set(k, (keep.content.get(k) || 0) + v);
      keep.sigs.push(...drop.sigs); for (const s of drop.sources) keep.sources.add(s);
      index.delete(drop.id);
      recomputeEvent(keep.id, ['merged']);
      bus.emit('event', { id: keep.id, reasons: ['merged'] });
      merged++;
    }
  }
  return merged;
}

export function pruneIndex() {
  const cutoff = Date.now() - config.clusterWindowHours * 3600_000;
  for (const [id, e] of index) if (e.lastAt < cutoff) index.delete(id);
}
