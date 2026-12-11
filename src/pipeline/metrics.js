// Steg 4: statistiska beräkningar av mediegenomslag, oberoende, spridningshastighet och trend
import { all, get, run, J, S } from '../db.js';
import { CATEGORIES } from '../categories.js';
import { regionOf } from '../categories.js';
import { scoreEvent } from './scoring.js';
import { addTimeline } from './timeline.js';

const OUTLET_STEPS = [2, 3, 5, 8, 12, 20, 30, 50, 80];
const COUNTRY_STEPS = [2, 3, 5, 8];

export function outletOf(url) {
  try {
    const h = new URL(url).hostname.replace(/^(www|m|amp|feeds|rss|news)\./, '');
    const parts = h.split('.');
    if (parts.length > 2 && /^(co|com|org|net|ac|gov)$/.test(parts[parts.length - 2])) return parts.slice(-3).join('.');
    return parts.slice(-2).join('.');
  } catch { return url; }
}

// Kategorivis fördelning av antal medier per händelse senaste 7 dygnen (för normalisering)
const distCache = new Map();
export function categoryDistribution(cat) {
  const c = distCache.get(cat);
  if (c && c.exp > Date.now()) return c.values;
  const rows = all(`SELECT outlet_count FROM events WHERE primary_category=? AND merged_into IS NULL AND first_seen_at > ? ORDER BY outlet_count`, cat, Date.now() - 7 * 86400_000).map((r) => r.outlet_count);
  distCache.set(cat, { exp: Date.now() + 10 * 60_000, values: rows });
  return rows;
}
export function percentile(sorted, v) {
  if (sorted.length < 20) return null; // för lite historik – använd absolut skala
  let lo = 0; while (lo < sorted.length && sorted[lo] < v) lo++;
  let hi = lo; while (hi < sorted.length && sorted[hi] === v) hi++;
  return ((lo + hi) / 2 / sorted.length) * 100;
}

export function computeMetrics(eventId, now = Date.now()) {
  const ev = get('SELECT * FROM events WHERE id=?', eventId);
  if (!ev) return null;
  const arts = all(`SELECT a.id, a.url, a.source_id, a.published_at, a.discovered_at, a.relation, a.wire_origin, a.flags, a.title, a.countries,
      s.name AS source_name, s.country, s.importance, s.reliability, s.source_kind, COALESCE(s.media_group, s.name) AS grp
    FROM articles a JOIN sources s ON s.id=a.source_id WHERE a.event_id=? ORDER BY COALESCE(a.published_at,a.discovered_at)`, eventId);
  if (!arts.length) return null;

  const outlets = new Map(); // outlet -> {firstAt, importance, kind, country, grp}
  const indepGroups = new Set(); const wireOrigins = new Set(); const countries = new Set(); const kinds = new Set();
  let maxRel = 0, officialInvolved = false, rumorOnly = true;
  for (const a of arts) {
    const o = outletOf(a.url);
    const t = Math.min(a.published_at || a.discovered_at, a.discovered_at);
    const cur = outlets.get(o);
    if (!cur || t < cur.firstAt) outlets.set(o, { firstAt: t, importance: Math.max(a.importance, cur?.importance || 0), kind: a.source_kind, country: a.country, grp: a.grp, name: a.source_name });
    if (a.country && a.country !== 'INT') countries.add(a.country);
    for (const c of J(a.countries, [])) countries.add(c);
    kinds.add(a.source_kind);
    const isCopy = a.relation === 'wire_copy' || (a.wire_origin && a.wire_origin !== 'Pressmeddelande');
    if (isCopy) wireOrigins.add(a.wire_origin || 'Gemensam källtext');
    else indepGroups.add(a.grp);
    if (!isCopy && a.reliability > maxRel) maxRel = a.reliability;
    if (a.source_kind === 'official') officialInvolved = true;
    if (!J(a.flags, []).includes('rumor')) rumorOnly = false;
  }
  if (!maxRel) maxRel = Math.max(...arts.map((a) => a.reliability));
  // Ursprungliga informationskällor: oberoende redaktioner + byråer/gemensamma texter
  const origins = new Set([...indepGroups, ...[...wireOrigins].map((w) => `wire:${w}`)]);

  const first = Math.min(...arts.map((a) => Math.min(a.published_at || a.discovered_at, a.discovered_at)));
  const ageMin = Math.max(1, (now - first) / 60000);
  const oTimes = [...outlets.values()].map((o) => o.firstAt).sort((a, b) => a - b);
  const inWin = (from, to) => [...outlets.values()].filter((o) => o.firstAt > now - from * 60000 && o.firstAt <= now - to * 60000);
  const last30 = inWin(30, 0).length, prev60 = inWin(90, 30).length, last60 = inWin(60, 0);
  let trend = 'flat';
  if (last30 >= 2 && last30 > (prev60 / 2) * 1.5) trend = 'up';
  else if ((prev60 >= 2 && last30 < (prev60 / 2) * 0.5) || (ageMin > 180 && inWin(180, 0).length === 0)) trend = 'down';

  // Tidsserie (kumulativa medier) för diagram
  const bucketMin = ageMin > 48 * 60 ? 180 : ageMin > 12 * 60 ? 60 : 15;
  const series = []; const b0 = Math.floor(first / (bucketMin * 60000)) * bucketMin * 60000;
  for (let t = b0, i = 0; t <= now && i < 200; t += bucketMin * 60000, i++) {
    const end = t + bucketMin * 60000;
    series.push({ t, outlets: oTimes.filter((x) => x < end).length, articles: arts.filter((a) => (a.published_at || a.discovered_at) < end).length });
  }

  const cat = CATEGORIES[ev.primary_category] || CATEGORIES.inrikes;
  const baseline = cat.mediaBaseline;
  const W = [...outlets.values()].reduce((s, o) => s + o.importance / 60, 0);
  const abs = 100 * (1 - Math.exp(-W / (baseline * 1.5)));
  const pct = percentile(categoryDistribution(ev.primary_category), outlets.size);
  let mediaImpact = pct == null ? abs : 0.6 * abs + 0.4 * pct;
  mediaImpact += Math.min(12, Math.max(0, countries.size - 1) * 4);
  if (kinds.has('specialist') && kinds.has('general')) mediaImpact += 6;
  // Spridning utan oberoende redaktioner (bara byråtext) väger något lägre
  if (indepGroups.size <= 1 && outlets.size >= 3) mediaImpact *= 0.9;
  mediaImpact = clamp(mediaImpact);

  const recentW = last60.reduce((s, o) => s + o.importance / 60, 0);
  let velocity = 100 * (1 - Math.exp(-recentW / (baseline * 0.6)));
  if (ageMin < 60) velocity = Math.max(velocity, 100 * (1 - Math.exp(-(W * 60 / ageMin) / (baseline * 3))) * (outlets.size > 1 ? 1 : 0.4));
  if (trend === 'up') velocity += 10; if (trend === 'down') velocity *= 0.7;
  velocity = clamp(velocity);

  let reliability = maxRel + Math.min(15, Math.max(0, indepGroups.size - 1) * 5) + (officialInvolved ? 10 : 0) - (rumorOnly ? 20 : 0);
  reliability = clamp(reliability);

  const firstArt = arts.reduce((m, a) => ((a.published_at || a.discovered_at) < (m.published_at || m.discovered_at) ? a : m), arts[0]);
  const regions = [...new Set([...countries].map(regionOf))];
  const minutesTo3 = oTimes.length >= 3 ? Math.round((oTimes[2] - oTimes[0]) / 60000) : null;

  return {
    ev, arts,
    stats: {
      article_count: arts.length, outlet_count: outlets.size, independent_count: indepGroups.size, origin_count: origins.size,
      country_count: countries.size, countries: [...countries], regions, trend,
      first_published_at: first, last_article_at: Math.max(...arts.map((a) => a.discovered_at)),
      first_source_id: firstArt.source_id, first_article_id: firstArt.id,
    },
    metrics: {
      outlets: [...outlets.entries()].map(([k, v]) => ({ outlet: k, name: v.name, firstAt: v.firstAt, kind: v.kind, country: v.country })).sort((a, b) => a.firstAt - b.firstAt),
      wireOrigins: [...wireOrigins], kinds: [...kinds], outletsLast30: last30, outletsPrev60: prev60, outletsLast60: last60.length,
      minutesTo3Outlets: minutesTo3, series, bucketMin, categoryPercentile: pct, weightedOutlets: Number(W.toFixed(2)), officialInvolved, rumorOnly,
    },
    stat_scores: { mediaImpact: Math.round(mediaImpact), velocity: Math.round(velocity), sourceReliability: Math.round(reliability) },
  };
}

const clamp = (v) => Math.max(0, Math.min(100, v));

/** Räkna om statistik, avgör om ny AI-omvärdering behövs, och poängsätt. */
export function recomputeEvent(eventId, reasons = []) {
  const m = computeMetrics(eventId);
  if (!m) return null;
  const { ev, stats, metrics } = m;
  const prevOutlets = ev.outlet_count || 0, prevCountries = ev.country_count || 0;
  const reassess = new Set(J(ev.reassess_reasons, []));
  for (const r of reasons) if (['new_info', 'official', 'denial', 'correction', 'merged', 'new_event'].includes(r)) reassess.add(r);
  if (OUTLET_STEPS.some((s) => prevOutlets < s && stats.outlet_count >= s)) reassess.add('new_outlet');
  if (COUNTRY_STEPS.some((s) => prevCountries < s && stats.country_count >= s)) {
    reassess.add('international');
    addTimeline(eventId, Date.now(), 'international', `Rapporteringen omfattar nu ${stats.country_count} länder`);
  }
  if (stats.trend === 'up' && ev.trend !== 'up') { reassess.add('acceleration'); addTimeline(eventId, Date.now(), 'acceleration', `Rapporteringen accelererar (${metrics.outletsLast30} nya medier senaste 30 min)`); }
  const significant = reasons.some((r) => ['new_info', 'official', 'denial', 'correction'].includes(r));
  if (reasons.includes('new_outlet') && stats.outlet_count > prevOutlets) {
    const newest = metrics.outlets[metrics.outlets.length - 1];
    if (prevOutlets > 0 && newest) addTimeline(eventId, newest.firstAt, 'new_outlet', `${newest.name} rapporterar (${stats.outlet_count} medier totalt)`);
  }
  run(`UPDATE events SET article_count=?, outlet_count=?, independent_count=?, origin_count=?, country_count=?, countries=?, regions=?, trend=?,
       first_published_at=?, last_article_at=?, first_source_id=?, first_article_id=?, metrics=?, reassess_reasons=?, needs_assessment=?,
       last_significant_at=CASE WHEN ? THEN ? ELSE last_significant_at END, dirty=1, updated_at=? WHERE id=?`,
    stats.article_count, stats.outlet_count, stats.independent_count, stats.origin_count, stats.country_count, S(stats.countries), S(stats.regions), stats.trend,
    stats.first_published_at, stats.last_article_at, stats.first_source_id, stats.first_article_id, S({ ...metrics, stat_scores: m.stat_scores }), S([...reassess]), reassess.size ? 1 : 0,
    significant ? 1 : 0, Date.now(), Date.now(), eventId);
  return scoreEvent(eventId, m.stat_scores, reasons);
}
