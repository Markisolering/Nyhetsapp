// Sammanvägd redaktionell prioritet, kvadrantklassning, bortsortering och historik
import { all, get, run, J, S } from '../db.js';
import { categorySettings, learnedAdjustment } from './settings.js';
import { addTimeline } from './timeline.js';
import { evaluateAlerts } from './alerts.js';
import { bus } from '../bus.js';

const LOW_VALUE_FLAGS = ['sponsored', 'clickbait', 'service', 'celebrity_trivial', 'opinion', 'old_news', 'local_only'];
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)));

export function freshness(lastSignificantAt, now = Date.now()) {
  const h = (now - lastSignificantAt) / 3600_000;
  if (h <= 2) return 1;
  if (h <= 24) return 1 - ((h - 2) / 22) * 0.45;
  return Math.max(0.35, 0.55 - ((h - 24) / 48) * 0.2);
}

export function quadrantOf(newsValue, mediaImpact) {
  const hiNV = newsValue >= 60, loNV = newsValue < 45, hiMI = mediaImpact >= 50;
  if (hiNV && hiMI) return 'priority';
  if (hiNV && !hiMI) return 'underrated';
  if (loNV && hiMI) return 'reconsider';
  if (loNV && mediaImpact < 30) return 'irrelevant';
  return 'normal';
}

/** Aggregerar billiga triage-bedömningar när ingen fördjupad AI-analys finns ännu. */
function quickScores(eventId) {
  const arts = all(`SELECT a.triage, a.flags, a.relation, s.reliability, s.importance FROM articles a JOIN sources s ON s.id=a.source_id WHERE a.event_id=?`, eventId);
  let nv = 0, sw = 0, low = 0;
  for (const a of arts) {
    const t = J(a.triage, {});
    const q = (t.quick_news_value ?? 30) * (0.85 + (a.reliability / 100) * 0.15);
    if (q > nv) nv = q; if ((t.swedish_relevance ?? 0) > sw) sw = t.swedish_relevance ?? 0;
    if (J(a.flags, []).some((f) => LOW_VALUE_FLAGS.includes(f))) low++;
  }
  return { newsValue: nv, swedishRelevance: sw, lowShare: arts.length ? low / arts.length : 0, n: arts.length };
}

export function computeScores(ev, stat, now = Date.now()) {
  const a = J(ev.assessment, {});
  const ai = a.scores || null;
  const q = quickScores(ev.id);
  const lastSig = ev.last_significant_at || ev.first_seen_at;
  const fresh = freshness(lastSig, now);
  const newsValue = ai ? ai.newsValue : q.newsValue;
  const velocity = stat.velocity;
  const dims = {
    newsValue: clamp(newsValue),
    mediaImpact: clamp(stat.mediaImpact),
    velocity: clamp(velocity),
    swedishRelevance: clamp(ai ? ai.swedishRelevance : q.swedishRelevance),
    developmentPotential: clamp(ai ? ai.developmentPotential : 20 + newsValue * 0.35 + velocity * 0.25),
    sourceReliability: clamp(ai ? 0.5 * ai.sourceReliability + 0.5 * stat.sourceReliability : stat.sourceReliability),
    urgency: clamp((ai ? ai.urgency : newsValue * 0.6 + velocity * 0.35) * (0.3 + 0.7 * freshAge(lastSig, now))),
  };
  // Om fördjupad AI-analys inte fann lågt redaktionellt värde väger regelflaggorna lätt
  const lowShare = ai && !a.low_value_reason ? q.lowShare * 0.3 : q.lowShare;
  return { dims, fresh, lowShare, hasAI: Boolean(ai) };
}
function freshAge(lastSig, now) { const h = (now - lastSig) / 3600_000; return h <= 1 ? 1 : Math.max(0, 1 - (h - 1) / 23); }

export function combine(dims, weights, { fresh = 1, lowShare = 0, adjustment = 0, quadrant = null } = {}) {
  let p = 0; for (const [k, w] of Object.entries(weights)) p += (dims[k] ?? 0) * w;
  // En enskild trovärdig källa ska kunna ge hög prioritet – oberoende av mediegenomslag
  if (dims.newsValue >= 60 && dims.sourceReliability >= 80) p = Math.max(p, dims.newsValue * (dims.newsValue >= 70 ? 0.92 : 0.88));
  if (lowShare >= 0.5) p *= dims.mediaImpact >= 70 ? 0.75 : 0.55;
  // "Bör omprövas": stort genomslag men lågt bedömt värde – synlig för granskning, men inte högst i flödet
  if (quadrant === 'reconsider') p = Math.min(p, 60);
  p += adjustment;
  // Aktualitet styrs av senaste BETYDELSEFULLA uppdatering, inte av att fler medier återger samma sak
  p *= 0.6 + 0.4 * fresh;
  return clamp(p);
}

function defaultMotivation(ev, dims, hasAI) {
  const parts = [];
  parts.push(`${ev.outlet_count} medier${ev.independent_count !== ev.outlet_count ? ` (${ev.independent_count} oberoende redaktioner)` : ''}`);
  if (ev.country_count > 1) parts.push(`${ev.country_count} länder`);
  if (ev.trend === 'up') parts.push('ökande spridning');
  if (!hasAI) parts.push('preliminär regelbaserad bedömning – fördjupad AI-analys saknas');
  return parts.join(', ') + '.';
}

export function scoreEvent(eventId, statScores, reasons = []) {
  const ev = get('SELECT * FROM events WHERE id=?', eventId);
  if (!ev || ev.merged_into) return null;
  const stat = statScores || J(ev.metrics, {}).stat_scores || { mediaImpact: 0, velocity: 0, sourceReliability: 50 };
  const now = Date.now();
  const { dims, fresh, lowShare, hasAI } = computeScores(ev, stat, now);
  const settings = categorySettings(ev.primary_category || 'inrikes');
  const adjustment = learnedAdjustment(ev);
  const quadrant = quadrantOf(dims.newsValue, dims.mediaImpact);
  const priority = combine(dims, settings.weights, { fresh, lowShare, adjustment, quadrant });
  const assessment = J(ev.assessment, {});
  let visibility = 'visible', hiddenReason = null;
  if (['irrelevant', 'irrelevant_feedback'].includes(ev.editorial_status)) { visibility = 'hidden'; hiddenReason = 'Markerad som irrelevant av redaktionen'; }
  else if (quadrant !== 'reconsider' && quadrant !== 'underrated') {
    if (priority < settings.hideThreshold) { visibility = 'hidden'; hiddenReason = assessment.low_value_reason || `Låg prioritet (${priority} < ${settings.hideThreshold})`; }
    else if (lowShare >= 0.5 && dims.mediaImpact < 50 && dims.newsValue < 45) { visibility = 'hidden'; hiddenReason = assessment.low_value_reason || 'Lågt redaktionellt värde (reklam, clickbait, opinion e.d.)'; }
  }
  const prev = { priority: ev.priority, visibility: ev.visibility, quadrant: ev.quadrant, scores: J(ev.scores, {}) };
  const resurfaced = prev.visibility === 'hidden' && visibility === 'visible' && ev.was_hidden;
  run(`UPDATE events SET scores=?, priority=?, quadrant=?, visibility=?, hidden_reason=?, was_hidden=CASE WHEN ?='hidden' THEN 1 ELSE was_hidden END,
       initial_priority=COALESCE(initial_priority, ?), max_priority=MAX(COALESCE(max_priority,0), ?), short_motivation=COALESCE(?, short_motivation), dirty=0, updated_at=? WHERE id=?`,
    S({ ...dims, mediaImpactStat: stat.mediaImpact, adjustment, freshness: Number(fresh.toFixed(2)) }), priority, quadrant, visibility, hiddenReason, visibility, priority, priority,
    hasAI ? null : defaultMotivation(ev, dims, hasAI), now, eventId);
  const last = get('SELECT * FROM event_scores WHERE event_id=? ORDER BY at DESC LIMIT 1', eventId);
  if (!last || Math.abs(last.priority - priority) >= 2 || reasons.includes('assessed') || (now - last.at > 30 * 60_000 && last.outlet_count !== ev.outlet_count)) {
    run('INSERT INTO event_scores (event_id, at, scores, priority, outlet_count, independent_count, article_count, reason) VALUES (?,?,?,?,?,?,?,?)',
      eventId, now, S(dims), priority, ev.outlet_count, ev.independent_count, ev.article_count, reasons.join(',') || 'omräkning');
  }
  if (resurfaced) addTimeline(eventId, now, 'resurfaced', `Återkom till huvudflödet (prioritet ${priority})`);
  const updated = { ...ev, priority, quadrant, visibility, scores: dims, whats_new: assessment.whats_new || null };
  evaluateAlerts(updated, prev, { reasons, resurfaced, settings });
  if (Math.abs((prev.priority || 0) - priority) >= 1 || prev.visibility !== visibility) bus.emit('event', { id: eventId, priority, visibility });
  return updated;
}

/** Periodisk omräkning (tidsberoende komponenter: färskhet, brådska, trend). */
export async function rescoreActive(hours = 72) {
  const { recomputeEvent } = await import('./metrics.js');
  const evs = all(`SELECT id FROM events WHERE merged_into IS NULL AND (dirty=1 OR last_article_at > ?)`, Date.now() - hours * 3600_000);
  for (const e of evs) recomputeEvent(e.id, []);
  return evs.length;
}
