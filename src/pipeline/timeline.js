import { run, get } from '../db.js';
export function addTimeline(eventId, at, kind, text, articleId = null) {
  if (articleId && get('SELECT 1 FROM event_timeline WHERE event_id=? AND article_id=? AND kind=?', eventId, articleId, kind)) return;
  run('INSERT INTO event_timeline (event_id, at, kind, text, article_id) VALUES (?,?,?,?,?)', eventId, at, kind, String(text).slice(0, 400), articleId);
}
