import { CATEGORIES } from '../categories.js';
import { get, run, J, S, all } from '../db.js';

export const DEFAULT_ALERT_THRESHOLDS = {
  breaking: { enabled: true, minPriority: 75, minUrgency: 75, maxAgeMin: 90 },
  accelerating: { enabled: true, minVelocity: 65, minPriority: 45 },
  high_impact: { enabled: true, minMediaImpact: 80 },
  underrated: { enabled: true, minNewsValue: 65, maxMediaImpact: 40 },
  resurfaced: { enabled: true, minPriority: 45 },
  new_info: { enabled: true, minPriority: 60 },
};
export const DEFAULT_HIDE_THRESHOLD = 28;

const cache = new Map();
export function categorySettings(cat) {
  const c = cache.get(cat); if (c) return c;
  const row = get('SELECT * FROM category_settings WHERE category=?', cat);
  const def = CATEGORIES[cat] || CATEGORIES.inrikes;
  const weights = { ...def.weights, ...(J(row?.weights, {}) || {}) };
  const tsum = Object.values(weights).reduce((a, b) => a + Number(b || 0), 0) || 1;
  for (const k of Object.keys(weights)) weights[k] = Number(weights[k]) / tsum;
  const th = J(row?.alert_thresholds, {}) || {};
  const alertThresholds = Object.fromEntries(Object.entries(DEFAULT_ALERT_THRESHOLDS).map(([k, v]) => [k, { ...v, ...(th[k] || {}) }]));
  const out = { weights, alertThresholds, hideThreshold: row?.hide_threshold ?? DEFAULT_HIDE_THRESHOLD };
  cache.set(cat, out);
  return out;
}
export function saveCategorySettings(cat, { weights, alertThresholds, hideThreshold }) {
  const cur = get('SELECT * FROM category_settings WHERE category=?', cat);
  run(`INSERT INTO category_settings (category, weights, alert_thresholds, hide_threshold) VALUES (?,?,?,?)
       ON CONFLICT(category) DO UPDATE SET weights=excluded.weights, alert_thresholds=excluded.alert_thresholds, hide_threshold=excluded.hide_threshold`,
    cat, weights ? S(weights) : cur?.weights ?? null, alertThresholds ? S(alertThresholds) : cur?.alert_thresholds ?? null, hideThreshold ?? cur?.hide_threshold ?? null);
  cache.delete(cat);
  run('UPDATE events SET dirty=1 WHERE primary_category=? AND last_article_at > ?', cat, Date.now() - 72 * 3600_000);
}
export function allCategorySettings() {
  return Object.fromEntries(Object.keys(CATEGORIES).map((k) => [k, categorySettings(k)]));
}
export function learnedAdjustment(ev) {
  const keys = [['category', ev.primary_category], ['subcategory', `${ev.primary_category}/${ev.subcategory}`], ['source', String(ev.first_source_id)]];
  let adj = 0;
  for (const [scope, key] of keys) { const r = get('SELECT adjustment FROM learned_adjustments WHERE scope=? AND key=?', scope, key); if (r) adj += r.adjustment; }
  return Math.max(-15, Math.min(15, adj));
}
export function allAdjustments() { return all('SELECT * FROM learned_adjustments ORDER BY ABS(adjustment) DESC'); }
