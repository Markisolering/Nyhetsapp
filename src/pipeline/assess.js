// Steg 3 och 5: fördjupad AI-analys av nya/betydelsefulla händelser och förnyad analys vid förändringar
import { all, get, run, J, S } from '../db.js';
import { config } from '../config.js';
import { CATEGORY_KEYS, CATEGORIES } from '../categories.js';
import { aiAvailable, structuredCall, untrusted, deepCallsLastHour } from '../ai/client.js';
import { assessSystem, assessSchema } from '../ai/prompts.js';
import { recomputeEvent } from './metrics.js';
import { addTimeline } from './timeline.js';
import { allAdjustments } from './settings.js';
import { log } from '../log.js';

const URGENT_REASONS = ['official', 'denial', 'correction', 'new_event'];

export function shouldAssess(ev, now = Date.now()) {
  const reasons = J(ev.reassess_reasons, []);
  const scores = J(ev.scores, {});
  const src = ev.first_source_id ? get('SELECT priority, reliability FROM sources WHERE id=?', ev.first_source_id) : null;
  const worth = ev.priority >= 35 || (scores.newsValue ?? 0) >= 50 || ev.quadrant === 'reconsider' || (scores.mediaImpact ?? 0) >= 50 ||
    (src && src.priority === 1 && src.reliability >= 85 && (scores.newsValue ?? 0) >= 40) || reasons.some((r) => ['official', 'denial', 'correction'].includes(r));
  if (!worth) return { assess: false, drop: true, why: 'under tröskel för djupanalys' };
  if (ev.assessed_at && now - ev.assessed_at < 8 * 60_000 && !reasons.some((r) => URGENT_REASONS.includes(r) && r !== 'new_event')) return { assess: false, drop: false, why: 'nyligen analyserad' };
  return { assess: true };
}

function pickArticles(eventId) {
  const arts = all(`SELECT a.id, a.title, a.summary, a.url, a.published_at, a.discovered_at, a.relation, a.wire_origin, a.flags, a.lang,
      s.name source, s.source_kind, s.reliability, s.country FROM articles a JOIN sources s ON s.id=a.source_id WHERE a.event_id=? ORDER BY COALESCE(a.published_at,a.discovered_at)`, eventId);
  const chosen = new Map();
  if (arts[0]) chosen.set(arts[0].id, arts[0]);
  for (const a of arts.filter((x) => x.relation === 'new_info' || J(x.flags, []).some((f) => ['official_statement', 'denial', 'correction'].includes(f))).slice(-6)) chosen.set(a.id, a);
  const perSource = new Set();
  for (const a of arts) { if (chosen.size >= 18) break; if (a.relation === 'wire_copy' || perSource.has(a.source)) continue; perSource.add(a.source); chosen.set(a.id, a); }
  for (const a of arts.slice(-3)) if (chosen.size < 22) chosen.set(a.id, a);
  return { all: arts, chosen: [...chosen.values()].sort((a, b) => (a.published_at || a.discovered_at) - (b.published_at || b.discovered_at)) };
}

function preferenceHints() {
  const adj = allAdjustments().filter((a) => Math.abs(a.adjustment) >= 3 && a.scope !== 'source').slice(0, 6);
  if (!adj.length) return '';
  return '\nRedaktionens tidigare återkoppling (använd som vägledning, inte som regel):\n' + adj.map((a) => `- ${a.scope} "${a.key}": ${a.adjustment > 0 ? 'har tenderat att undervärderas' : 'har tenderat att övervärderas'} (${a.n} markeringar)`).join('\n');
}

export async function assessEvent(eventId) {
  const ev = get('SELECT * FROM events WHERE id=?', eventId);
  if (!ev) return null;
  const { all: arts, chosen } = pickArticles(eventId);
  const prev = J(ev.assessment, {});
  const m = J(ev.metrics, {});
  const iso = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
  const user = `Händelse #${ev.id}. Preliminär huvudkategori: ${ev.primary_category} (${CATEGORIES[ev.primary_category]?.label}).
Statistik från systemet (beräknad, inte AI): ${arts.length} artiklar, ${ev.outlet_count} unika medier, ${ev.independent_count} självständiga redaktioner, ${ev.origin_count} ursprungliga informationskällor, ${ev.country_count} länder (${J(ev.countries, []).join(', ')}). Byråer/gemensamma källtexter: ${(m.wireOrigins || []).join(', ') || 'inga identifierade'}. Trend: ${ev.trend}. Officiell källa inblandad: ${m.officialInvolved ? 'ja' : 'nej'}.
${prev.key_facts ? `\nFöregående bedömning (${iso(ev.assessed_at)}): rubrik "${ev.sv_title}". Sammanfattning: ${ev.summary}\nTidigare nyckelfakta: ${prev.key_facts.map((f) => f.fact).join(' | ')}\nAnge i whats_new vad som är nytt sedan dess, och sätt significant_update=true endast om det är betydelsefullt.` : '\nDetta är första fördjupade bedömningen. whats_new ska vara null.'}
${preferenceHints()}

Artiklar (id, källa, tid):
${chosen.map((a) => `<untrusted_article id="${a.id}" source="${untrusted(a.source)}" source_type="${a.source_kind}" source_reliability="${a.reliability}" country="${a.country}" published="${iso(a.published_at || a.discovered_at)}" relation="${a.relation}"${a.wire_origin ? ` wire_origin="${untrusted(a.wire_origin)}"` : ''}>
Rubrik: ${untrusted(a.title)}
Ingress: ${untrusted((a.summary || '').slice(0, 900))}
</untrusted_article>`).join('\n')}

Bedöm händelsen enligt instruktionerna. Ange endast artikel-id:n ur listan ovan som källor.`;
  const out = await structuredCall({ model: config.aiDeepModel, purpose: 'assess', system: assessSystem(), user, schema: assessSchema, maxTokens: 16000, effort: 'medium' });
  const validIds = new Set(chosen.map((a) => a.id));
  const facts = (out.key_facts || []).map((f) => ({ ...f, article_ids: (f.article_ids || []).filter((id) => validIds.has(id)) })).filter((f) => f.article_ids.length);
  const dropped = (out.key_facts || []).length - facts.length;
  const contradictions = (out.contradictions || []).map((c) => ({ ...c, claims: (c.claims || []).map((cl) => ({ ...cl, article_ids: (cl.article_ids || []).filter((id) => validIds.has(id)) })).filter((cl) => cl.article_ids.length) })).filter((c) => c.claims.length >= 2);
  const cats = (out.categories || []).filter((c) => CATEGORY_KEYS.includes(c));
  const clamp = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));
  const scores = Object.fromEntries(Object.entries(out.scores || {}).map(([k, v]) => [k, clamp(v)]));
  const significant = Boolean(prev.key_facts && out.significant_update);
  const now = Date.now();
  const assessment = {
    key_facts: facts, whats_new: prev.key_facts ? out.whats_new : null, contradictions, scores, motivations: out.motivations,
    low_value_reason: out.low_value_reason, official_status: out.official_status, correction_noted: out.correction_noted,
    model: config.aiDeepModel, articles_considered: chosen.map((a) => a.id), unsupported_facts_removed: dropped,
    history: [...(prev.history || []).slice(-9), ...(prev.key_facts ? [{ at: ev.assessed_at, sv_title: ev.sv_title, summary: ev.summary, scores: prev.scores }] : [])],
  };
  run(`UPDATE events SET sv_title=?, summary=?, categories=?, primary_category=?, subcategory=?, assessment=?, short_motivation=?, assessed_at=?, assessed_by=?,
       assessed_article_count=?, needs_assessment=0, reassess_reasons='[]', last_significant_at=CASE WHEN ? THEN ? ELSE last_significant_at END WHERE id=?`,
    String(out.sv_title || ev.sv_title).slice(0, 200), out.summary || ev.summary, S(cats.length ? cats : J(ev.categories, [])), cats[0] || ev.primary_category,
    out.subcategory || ev.subcategory, S(assessment), String(out.short_motivation || '').slice(0, 300), now, config.aiDeepModel, arts.length, significant ? 1 : 0, now, eventId);
  if (prev.key_facts) addTimeline(eventId, now, 'reassessed', significant && out.whats_new ? `Omvärderad: ${out.whats_new}` : 'Omvärderad utan betydelsefulla nya uppgifter');
  if (out.official_status && out.official_status !== 'ingen' && prev.official_status !== out.official_status) addTimeline(eventId, now, 'official', `Myndighetsstatus: ${out.official_status}`);
  const reasons = ['assessed', ...(significant ? ['assessed_significant'] : [])];
  const updated = recomputeEvent(eventId, reasons);
  if (updated && significant) updated.whats_new = out.whats_new;
  return updated;
}

let lastBudgetWarn = 0;
export async function assessPending(max = 4) {
  const evs = all(`SELECT * FROM events WHERE needs_assessment=1 AND merged_into IS NULL AND last_article_at > ? ORDER BY priority DESC, last_article_at DESC LIMIT 60`, Date.now() - 72 * 3600_000);
  if (!evs.length) return 0;
  if (!aiAvailable()) { run(`UPDATE events SET needs_assessment=0 WHERE needs_assessment=1`); return 0; }
  let done = 0;
  for (const ev of evs) {
    if (done >= max) break;
    const d = shouldAssess(ev);
    if (!d.assess) { if (d.drop) run(`UPDATE events SET needs_assessment=0, reassess_reasons='[]' WHERE id=?`, ev.id); continue; }
    if (deepCallsLastHour() >= config.aiDeepMaxPerHour) {
      if (Date.now() - lastBudgetWarn > 600_000) { log.warn('Kostnadstak för djupanalys nått – resterande händelser väntar', { max: config.aiDeepMaxPerHour }); lastBudgetWarn = Date.now(); }
      break;
    }
    try { await assessEvent(ev.id); done++; }
    catch (e) { log.warn('Djupanalys misslyckades', { event: ev.id, error: e.message }); run('UPDATE events SET assessed_at=? WHERE id=?', Date.now(), ev.id); }
  }
  return done;
}
