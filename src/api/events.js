import { all, get, run, J } from '../db.js';
import { regionOf } from '../categories.js';

const SORTS = {
  priority: 'e.priority DESC, e.last_significant_at DESC',
  published: 'e.first_published_at DESC',
  updated: 'e.last_significant_at DESC',
  outlets: 'e.outlet_count DESC, e.priority DESC',
  velocity: "json_extract(e.scores,'$.velocity') DESC, e.priority DESC",
  swedish: "json_extract(e.scores,'$.swedishRelevance') DESC, e.priority DESC",
  development: "json_extract(e.scores,'$.developmentPotential') DESC, e.priority DESC",
  urgency: "json_extract(e.scores,'$.urgency') DESC, e.priority DESC",
  newsvalue: "json_extract(e.scores,'$.newsValue') DESC, e.priority DESC",
};

export function queryEvents(q = {}) {
  const where = ['e.merged_into IS NULL'];
  const p = [];
  const now = Date.now();
  const hours = Number(q.hours) || 0;
  const from = q.from ? (Number(q.from) || Date.parse(q.from)) : now - (hours || 48) * 3600_000;
  const to = q.to ? (Number(q.to) || Date.parse(q.to)) : null;
  where.push('e.last_article_at >= ?'); p.push(from);
  if (to) { where.push('e.first_seen_at <= ?'); p.push(to); }
  const view = q.view || 'main';
  if (view === 'main') where.push("e.visibility = 'visible'");
  else if (view === 'hidden') where.push("e.visibility = 'hidden'");
  if (q.category && q.category !== 'all') { where.push('EXISTS (SELECT 1 FROM json_each(e.categories) WHERE value = ?)'); p.push(q.category); }
  if (q.sub) { where.push('e.subcategory = ?'); p.push(q.sub); }
  if (q.country) { where.push('EXISTS (SELECT 1 FROM json_each(e.countries) WHERE value = ?)'); p.push(String(q.country).toUpperCase()); }
  if (q.region) { where.push('EXISTS (SELECT 1 FROM json_each(e.regions) WHERE value = ?)'); p.push(q.region); }
  if (q.source) { where.push('EXISTS (SELECT 1 FROM articles a WHERE a.event_id=e.id AND a.source_id=?)'); p.push(Number(q.source)); }
  if (q.minScore) { where.push('e.priority >= ?'); p.push(Number(q.minScore)); }
  if (q.minOutlets) { where.push('e.outlet_count >= ?'); p.push(Number(q.minOutlets)); }
  if (q.status) { const st = String(q.status).split(','); where.push(`e.editorial_status IN (${st.map(() => '?').join(',')})`); p.push(...st); }
  if (q.quadrant) { where.push('e.quadrant = ?'); p.push(q.quadrant); }
  if (q.entity) { where.push('EXISTS (SELECT 1 FROM articles a WHERE a.event_id=e.id AND a.entities LIKE ?)'); p.push(`%${q.entity}%`); }
  if (q.q) { where.push('(e.sv_title LIKE ? OR e.summary LIKE ? OR EXISTS (SELECT 1 FROM articles a WHERE a.event_id=e.id AND a.title LIKE ?))'); p.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
  if (q.demo === '0') where.push('e.is_demo = 0');
  const order = SORTS[q.sort] || SORTS.priority;
  const limit = Math.min(500, Number(q.limit) || 200);
  const rows = all(`SELECT e.*, s.name AS first_source_name, fa.url AS first_url, fa.title AS first_title
    FROM events e LEFT JOIN sources s ON s.id=e.first_source_id LEFT JOIN articles fa ON fa.id=e.first_article_id
    WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`, ...p, limit);
  return rows.map(listItem);
}

export function listItem(e) {
  return {
    id: e.id, sv_title: e.sv_title, summary: e.summary, categories: J(e.categories, []), primary_category: e.primary_category, subcategory: e.subcategory,
    priority: e.priority, scores: J(e.scores, {}), quadrant: e.quadrant, visibility: e.visibility, hidden_reason: e.hidden_reason, was_hidden: e.was_hidden,
    outlet_count: e.outlet_count, independent_count: e.independent_count, origin_count: e.origin_count, article_count: e.article_count, country_count: e.country_count,
    countries: J(e.countries, []), first_published_at: e.first_published_at, last_significant_at: e.last_significant_at, last_article_at: e.last_article_at,
    trend: e.trend, editorial_status: e.editorial_status, short_motivation: e.short_motivation, assessed_by: e.assessed_by, assessed_at: e.assessed_at,
    first_source: { name: e.first_source_name, url: e.first_url, title: e.first_title }, is_demo: e.is_demo,
  };
}

export function eventDetail(id) {
  const e = get(`SELECT e.*, s.name AS first_source_name, fa.url AS first_url, fa.title AS first_title FROM events e LEFT JOIN sources s ON s.id=e.first_source_id LEFT JOIN articles fa ON fa.id=e.first_article_id WHERE e.id=?`, id);
  if (!e) return null;
  if (e.merged_into) return { merged_into: e.merged_into };
  run('UPDATE events SET viewed_at=COALESCE(viewed_at, ?) WHERE id=?', Date.now(), id);
  const articles = all(`SELECT a.id, a.title, a.sv_title, a.summary, a.url, a.lang, a.published_at, a.discovered_at, a.relation, a.wire_origin, a.flags, a.author, a.triage_by,
      s.id source_id, s.name source, s.country, s.source_kind, s.reliability, s.importance, COALESCE(s.media_group, s.name) media_group
    FROM articles a JOIN sources s ON s.id=a.source_id WHERE a.event_id=? ORDER BY COALESCE(a.published_at,a.discovered_at)`, id)
    .map((a) => ({ ...a, flags: J(a.flags, []) }));
  const timeline = all('SELECT * FROM event_timeline WHERE event_id=? ORDER BY at', id);
  const history = all('SELECT at, priority, scores, outlet_count, independent_count, article_count, reason FROM event_scores WHERE event_id=? ORDER BY at', id).map((h) => ({ ...h, scores: J(h.scores, {}) }));
  const feedback = all('SELECT * FROM feedback WHERE event_id=? ORDER BY at DESC', id);
  const metrics = J(e.metrics, {});
  return {
    ...listItem(e), assessment: J(e.assessment, {}), motivations: J(e.assessment, {}).motivations || null, metrics, regions: J(e.regions, []).length ? J(e.regions, []) : [...new Set(J(e.countries, []).map(regionOf))],
    articles, timeline, history, feedback, first_seen_at: e.first_seen_at, initial_priority: e.initial_priority, max_priority: e.max_priority, reassess_reasons: J(e.reassess_reasons, []),
  };
}
