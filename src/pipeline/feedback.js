// Redaktionell återkoppling: lagras, kan återställas och används för att successivt justera värderingen
import { all, get, run, J, S, tx } from '../db.js';
import { EDITORIAL_STATUSES } from '../config.js';
import { scoreEvent } from './scoring.js';
import { bus } from '../bus.js';

// Hur varje markering påverkar inlärd justering (prioritetspoäng)
export const LABEL_SIGNAL = { undervalued: 8, relevant: 3, published: 4, watch: 2, overvalued: -8, irrelevant: -10, known: 0, hold: 0 };

export function addFeedback(eventId, label, note = null, user = null) {
  if (!EDITORIAL_STATUSES[label] || label === 'new') throw new Error('Okänd markering');
  const ev = get('SELECT * FROM events WHERE id=?', eventId);
  if (!ev) throw new Error('Händelsen finns inte');
  const r = run('INSERT INTO feedback (event_id,label,note,user,at,snapshot) VALUES (?,?,?,?,?,?)', eventId, label, note, user, Date.now(), S({ priority: ev.priority, scores: J(ev.scores, {}), quadrant: ev.quadrant }));
  run('UPDATE events SET editorial_status=? WHERE id=?', label, eventId);
  relearn();
  scoreEvent(eventId, null, ['feedback']);
  bus.emit('event', { id: eventId, feedback: label });
  return Number(r.lastInsertRowid);
}

export function revertFeedback(id) {
  const f = get('SELECT * FROM feedback WHERE id=?', id);
  if (!f || f.reverted_at) return false;
  run('UPDATE feedback SET reverted_at=? WHERE id=?', Date.now(), id);
  const latest = get('SELECT label FROM feedback WHERE event_id=? AND reverted_at IS NULL ORDER BY at DESC LIMIT 1', f.event_id);
  run('UPDATE events SET editorial_status=? WHERE id=?', latest?.label || 'new', f.event_id);
  relearn();
  scoreEvent(f.event_id, null, ['feedback_reverted']);
  bus.emit('event', { id: f.event_id });
  return true;
}

/** Beräkna om inlärda justeringar per kategori, underkategori och första källa (med krympning mot 0). */
export function relearn() {
  const rows = all(`SELECT f.label, e.primary_category, e.subcategory, e.first_source_id FROM feedback f JOIN events e ON e.id=f.event_id WHERE f.reverted_at IS NULL AND f.at > ?`, Date.now() - 90 * 86400_000);
  const acc = new Map();
  const add = (scope, key, v) => { const k = `${scope}|${key}`; const a = acc.get(k) || { scope, key, sum: 0, n: 0 }; a.sum += v; a.n++; acc.set(k, a); };
  for (const r of rows) {
    const v = LABEL_SIGNAL[r.label] ?? 0; if (!v) continue;
    add('category', r.primary_category, v); add('subcategory', `${r.primary_category}/${r.subcategory}`, v); add('source', String(r.first_source_id), v);
  }
  tx(() => {
    run('DELETE FROM learned_adjustments');
    for (const a of acc.values()) {
      const shrink = a.n / (a.n + 8);
      const cap = a.scope === 'category' ? 6 : 8;
      const adj = Math.max(-cap, Math.min(cap, (a.sum / a.n) * shrink));
      if (Math.abs(adj) >= 0.5) run('INSERT INTO learned_adjustments (scope,key,adjustment,n,updated_at) VALUES (?,?,?,?,?)', a.scope, a.key, Number(adj.toFixed(2)), a.n, Date.now());
    }
  });
}

export function listFeedback({ limit = 200 } = {}) {
  return all(`SELECT f.*, e.sv_title, e.primary_category, e.priority FROM feedback f JOIN events e ON e.id=f.event_id ORDER BY f.at DESC LIMIT ?`, limit)
    .map((f) => ({ ...f, snapshot: J(f.snapshot, {}) }));
}
