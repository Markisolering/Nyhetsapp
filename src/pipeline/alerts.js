// Automatiska nyhetsvarningar med dubblettspärr (ingen upprepning utan betydelsefull förändring)
import { get, run } from '../db.js';
import { bus } from '../bus.js';

export const ALERT_TYPES = {
  breaking: 'Breaking news',
  accelerating: 'Snabbt accelererande',
  high_impact: 'Stort mediegenomslag',
  underrated: 'Potentiellt underskattad',
  resurfaced: 'Återkommen från bortsorterat',
  new_info: 'Betydelsefulla nya uppgifter',
};

function recentAlert(eventId, type) { return get('SELECT * FROM alerts WHERE event_id=? AND type=? ORDER BY at DESC LIMIT 1', eventId, type); }

function emit(ev, type, message, signature) {
  const last = recentAlert(ev.id, type);
  if (last) {
    if (last.signature === signature) return;
    // Kräver betydelsefull förändring: +10 i prioritet eller nytt innehåll (signaturbyte för new_info)
    if (type !== 'new_info' && ev.priority < (last.priority || 0) + 10) return;
    if (Date.now() - last.at < 10 * 60_000) return;
  }
  const r = run('INSERT INTO alerts (event_id, type, at, title, message, priority, signature) VALUES (?,?,?,?,?,?,?)', ev.id, type, Date.now(), ev.sv_title, message, ev.priority, signature);
  bus.emit('alert', { id: Number(r.lastInsertRowid), eventId: ev.id, type, typeLabel: ALERT_TYPES[type], title: ev.sv_title, message, priority: ev.priority, category: ev.primary_category });
}

export function evaluateAlerts(ev, prev, { reasons = [], resurfaced = false, settings }) {
  if (ev.visibility !== 'visible' && !resurfaced) return;
  if (['irrelevant', 'known', 'published'].includes(ev.editorial_status)) return;
  const t = settings.alertThresholds; const s = ev.scores;
  const ageMin = (Date.now() - (ev.first_published_at || ev.first_seen_at)) / 60000;
  if (t.breaking.enabled && ev.priority >= t.breaking.minPriority && s.urgency >= t.breaking.minUrgency && ageMin <= t.breaking.maxAgeMin)
    emit(ev, 'breaking', `Prioritet ${ev.priority}, brådska ${s.urgency}. ${ev.outlet_count} medier.`, `b:${Math.floor(ev.priority / 10)}`);
  if (t.accelerating.enabled && ev.trend === 'up' && s.velocity >= t.accelerating.minVelocity && ev.priority >= t.accelerating.minPriority)
    emit(ev, 'accelerating', `Spridningshastighet ${s.velocity}. ${ev.outlet_count} medier.`, `a:${Math.floor(ev.outlet_count / 5)}`);
  if (t.high_impact.enabled && s.mediaImpact >= t.high_impact.minMediaImpact)
    emit(ev, 'high_impact', `Mediegenomslag ${s.mediaImpact}: ${ev.outlet_count} medier, ${ev.country_count} länder.`, `h:${Math.floor(s.mediaImpact / 10)}`);
  if (t.underrated.enabled && s.newsValue >= t.underrated.minNewsValue && s.mediaImpact <= t.underrated.maxMediaImpact)
    emit(ev, 'underrated', `Högt nyhetsvärde (${s.newsValue}) men lågt mediegenomslag (${s.mediaImpact}).`, 'u');
  if (t.resurfaced.enabled && resurfaced && ev.priority >= t.resurfaced.minPriority)
    emit(ev, 'resurfaced', `Tidigare bortsorterad – nu prioritet ${ev.priority}.`, `r:${Math.floor(ev.priority / 10)}`);
  if (t.new_info.enabled && reasons.includes('assessed_significant') && ev.priority >= t.new_info.minPriority)
    emit(ev, 'new_info', ev.whats_new || 'Nya betydelsefulla uppgifter.', `n:${(ev.whats_new || '').slice(0, 60)}`);
}
