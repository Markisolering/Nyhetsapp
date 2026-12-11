// Analys av missade nyheter, träffsäkerhet, fördröjning och källkvalitet för valfritt tidsintervall
import { all, get, run, J } from '../db.js';
import { normalize, STOPWORDS, jaccard } from '../util/text.js';
import { CATEGORIES } from '../categories.js';
import { PRIORITY_TIERS } from '../config.js';

const IMPORTANT = 65;
const quantile = (arr, q) => { if (!arr.length) return null; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };

export function resolveRange({ preset, from, to }) {
  const now = Date.now();
  if (preset === 'shift') return { from: now - 8 * 3600_000, to: now, label: 'Arbetspass (8 h)' };
  if (preset === 'day') return { from: now - 86400_000, to: now, label: 'Dygn' };
  if (preset === 'week') return { from: now - 7 * 86400_000, to: now, label: 'Vecka' };
  const f = Number(from) || Date.parse(from) || now - 86400_000; const t = Number(to) || Date.parse(to) || now;
  return { from: f, to: t, label: 'Valfritt intervall' };
}

export function latencyStats(from, to) {
  const rows = all(`SELECT s.priority, a.discovered_at - a.published_at AS lag FROM articles a JOIN sources s ON s.id=a.source_id
    WHERE a.discovered_at BETWEEN ? AND ? AND a.published_at IS NOT NULL AND a.flags NOT LIKE '%backfill%' AND a.is_demo=0 AND a.discovered_at >= a.published_at`, from, to);
  const out = {};
  for (const p of [1, 2, 3]) {
    const lags = rows.filter((r) => r.priority === p).map((r) => r.lag / 1000);
    const target = PRIORITY_TIERS[p].targetLatencySec;
    out[p] = { label: PRIORITY_TIERS[p].label, n: lags.length, p50: quantile(lags, 0.5), p90: quantile(lags, 0.9), targetSec: target, withinTarget: lags.length ? Math.round((lags.filter((l) => l <= target).length / lags.length) * 100) : null };
  }
  return out;
}

export function missedReport(range) {
  const { from, to } = range;
  const evs = all(`SELECT e.*, s.name AS first_source_name FROM events e LEFT JOIN sources s ON s.id=e.first_source_id WHERE e.merged_into IS NULL AND e.first_seen_at BETWEEN ? AND ?`, from, to);
  const fb = new Map(); for (const f of all('SELECT event_id, label FROM feedback WHERE reverted_at IS NULL')) fb.set(f.event_id, f.label);
  const pick = (e) => ({ id: e.id, sv_title: e.sv_title, category: e.primary_category, priority: e.priority, max_priority: e.max_priority, initial_priority: e.initial_priority, outlet_count: e.outlet_count, first_seen_at: e.first_seen_at, first_source: e.first_source_name, status: e.editorial_status });

  const important = evs.filter((e) => (e.max_priority || 0) >= IMPORTANT || e.outlet_count >= (CATEGORIES[e.primary_category]?.mediaBaseline || 4) * 3);
  const unnoticed = important.filter((e) => !e.viewed_at && !fb.has(e.id) && e.editorial_status === 'new');
  const initiallyLow = evs.filter((e) => (e.initial_priority ?? 100) < 40 && (e.max_priority || 0) >= IMPORTANT);
  const dismissedThenBig = evs.filter((e) => (e.was_hidden || ['irrelevant', 'overvalued'].includes(fb.get(e.id))) && ((e.max_priority || 0) >= IMPORTANT || e.outlet_count >= 8));

  // Upptäckt för sent: vår första upptäckt jämfört med tidigaste publiceringstid i insamlade data
  const late = [];
  for (const e of important) {
    const r = get(`SELECT MIN(a.discovered_at) disc, MIN(a.published_at) pub FROM articles a WHERE a.event_id=? AND a.flags NOT LIKE '%backfill%'`, e.id);
    if (r?.disc && r?.pub && r.disc - r.pub > 10 * 60_000) late.push({ ...pick(e), lagMin: Math.round((r.disc - r.pub) / 60000) });
  }

  // Träffsäkerhet per ämnesområde utifrån redaktionell återkoppling
  const acc = new Map();
  for (const f of all(`SELECT f.label, e.primary_category, e.subcategory FROM feedback f JOIN events e ON e.id=f.event_id WHERE f.reverted_at IS NULL AND f.at BETWEEN ? AND ?`, from, to)) {
    const k = `${CATEGORIES[f.primary_category]?.label || f.primary_category} / ${f.subcategory || '–'}`;
    const a = acc.get(k) || { topic: k, total: 0, wrong: 0, under: 0, over: 0 };
    a.total++; if (['undervalued', 'overvalued', 'irrelevant'].includes(f.label)) a.wrong++;
    if (f.label === 'undervalued') a.under++; if (f.label === 'overvalued' || f.label === 'irrelevant') a.over++;
    acc.set(k, a);
  }
  const lowAccuracy = [...acc.values()].map((a) => ({ ...a, errorRate: Math.round((a.wrong / a.total) * 100) })).filter((a) => a.total >= 2).sort((a, b) => b.errorRate - a.errorRate).slice(0, 10);

  // Källor som oftast är först med viktiga nyheter
  const firstBy = new Map();
  for (const e of evs.filter((x) => (x.max_priority || 0) >= 55 && x.outlet_count >= 2)) firstBy.set(e.first_source_name, (firstBy.get(e.first_source_name) || 0) + 1);
  const firstSources = [...firstBy.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 12);

  // Källor som genererar mest irrelevant material
  const noise = all(`SELECT s.name, COUNT(*) total,
      SUM(CASE WHEN a.status='duplicate' OR e.visibility='hidden' OR e.quadrant='irrelevant' OR e.editorial_status='irrelevant' THEN 1 ELSE 0 END) noise
    FROM articles a JOIN sources s ON s.id=a.source_id LEFT JOIN events e ON e.id=a.event_id
    WHERE a.discovered_at BETWEEN ? AND ? GROUP BY s.id HAVING total >= 5 ORDER BY (noise*1.0/total) DESC LIMIT 12`, from, to)
    .map((r) => ({ ...r, share: Math.round((r.noise / r.total) * 100) }));

  // Jämförelse med redaktionens egna publiceringar (om flöde finns)
  const own = all('SELECT * FROM own_published WHERE published_at BETWEEN ? AND ?', from, to);
  let ownComparison = null;
  if (own.length) {
    const covered = new Set(own.filter((o) => o.event_id).map((o) => o.event_id));
    const notPublished = important.filter((e) => !covered.has(e.id)).sort((a, b) => b.max_priority - a.max_priority).slice(0, 20).map(pick);
    const lags = own.filter((o) => o.event_id).map((o) => { const e = get('SELECT first_published_at FROM events WHERE id=?', o.event_id); return e ? (o.published_at - e.first_published_at) / 60000 : null; }).filter((x) => x != null && x >= 0);
    ownComparison = { published: own.length, matched: covered.size, notPublished, medianLagMin: quantile(lags, 0.5) };
  }

  const totals = get(`SELECT COUNT(*) articles, SUM(CASE WHEN status='duplicate' THEN 1 ELSE 0 END) duplicates FROM articles WHERE discovered_at BETWEEN ? AND ?`, from, to);
  return {
    range, generatedAt: Date.now(),
    totals: { ...totals, events: evs.length, important: important.length, hidden: evs.filter((e) => e.visibility === 'hidden').length, feedback: fb.size },
    unnoticed: unnoticed.sort((a, b) => b.max_priority - a.max_priority).slice(0, 25).map(pick),
    initiallyLow: initiallyLow.slice(0, 25).map(pick),
    dismissedThenBig: dismissedThenBig.slice(0, 25).map(pick),
    detectedLate: late.sort((a, b) => b.lagMin - a.lagMin).slice(0, 25),
    lowAccuracy, firstSources, noisySources: noise, ownComparison, latency: latencyStats(from, to),
  };
}

const toks = (s) => new Set(normalize(s).split(' ').filter((t) => t.length > 3 && !STOPWORDS.has(t)));
export function matchOwnPublished() {
  const unmatched = all('SELECT * FROM own_published WHERE event_id IS NULL AND published_at > ?', Date.now() - 7 * 86400_000);
  for (const o of unmatched) {
    const cands = all('SELECT id, sv_title FROM events WHERE merged_into IS NULL AND first_seen_at BETWEEN ? AND ?', o.published_at - 72 * 3600_000, o.published_at + 6 * 3600_000);
    const ot = toks(o.title); let best = null, bestS = 0;
    for (const c of cands) { const s = jaccard(ot, toks(c.sv_title)); if (s > bestS) { bestS = s; best = c; } }
    if (best && bestS >= 0.3) { run('UPDATE own_published SET event_id=? WHERE id=?', best.id, o.id); run(`UPDATE events SET editorial_status=CASE WHEN editorial_status='new' THEN 'published' ELSE editorial_status END WHERE id=?`, best.id); }
  }
}
