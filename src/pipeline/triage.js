// Steg 1–2: regelbaserad filtrering, dubblettkontroll och billig kategorisering (batchad AI eller heuristik)
import { all, get, run, J, S, tx } from '../db.js';
import { config } from '../config.js';
import { ruleFlags, heuristicTriage } from './rules.js';
import { aiAvailable, structuredCall, untrusted } from '../ai/client.js';
import { TRIAGE_SYSTEM, triageSchema } from '../ai/prompts.js';
import { extractEntities, minhashSim } from '../util/text.js';
import { CATEGORY_KEYS } from '../categories.js';
import { log } from '../log.js';

const BATCH = 20;
let aiBackoffUntil = 0;

function sourceMap(ids) {
  const m = new Map();
  for (const id of new Set(ids)) { const s = get('SELECT * FROM sources WHERE id=?', id); if (s) m.set(id, { ...s, categories: J(s.categories, []) }); }
  return m;
}

/** Hittar en redan triagerad tvilling (exakt samma text, eller nästan identisk byråtext) för att slippa nytt AI-anrop. */
function findTwin(a) {
  const exact = get(`SELECT * FROM articles WHERE content_hash=? AND id<>? AND status IN ('triaged','clustered') ORDER BY id LIMIT 1`, a.content_hash, a.id);
  if (exact) return { twin: exact, kind: 'exact' };
  const sig = J(a.shingles);
  if (!sig) return null;
  const cands = all(`SELECT * FROM articles WHERE title_key=? AND id<>? AND status IN ('triaged','clustered') AND discovered_at > ? LIMIT 20`, a.title_key, a.id, Date.now() - 72 * 3600_000);
  for (const c of cands) if (minhashSim(sig, J(c.shingles)) >= 0.7) return { twin: c, kind: 'near' };
  return null;
}

function applyTriage(a, t, by) {
  const cats = (t.categories || []).filter((c) => CATEGORY_KEYS.includes(c));
  const flags = [...new Set([...(J(a.flags, [])), ...(t.flags || [])])];
  run(`UPDATE articles SET status='triaged', categories=?, subcategory=?, sv_title=?, en_keywords=?, entities=?, countries=?, triage=?, triage_by=?, flags=? WHERE id=?`,
    S(cats.length ? cats : ['inrikes']), t.subcategory || null, t.sv_title || null, t.en_keywords || '', S(t.entities || {}), S((t.countries || []).map((c) => String(c).toUpperCase().slice(0, 3))),
    S({ quick_news_value: t.quick_news_value, swedish_relevance: t.swedish_relevance, low_value_reason: t.low_value_reason }), by, S(flags), a.id);
}

export async function triagePending(limit = 200) {
  const pending = all(`SELECT * FROM articles WHERE status='new' ORDER BY discovered_at ASC LIMIT ?`, limit);
  if (!pending.length) return 0;
  const sources = sourceMap(pending.map((a) => a.source_id));
  const needAI = [];

  for (const a of pending) {
    // Exakt dubblett inom samma källa (t.ex. samma artikel i två sektionsflöden från samma källa)
    const sameSrcDup = get(`SELECT id FROM articles WHERE content_hash=? AND id<? AND source_id IN (SELECT id FROM sources WHERE COALESCE(media_group,name)=(SELECT COALESCE(media_group,name) FROM sources WHERE id=?)) AND discovered_at > ?`, a.content_hash, a.id, a.source_id, Date.now() - 72 * 3600_000);
    if (sameSrcDup) { run(`UPDATE articles SET status='duplicate', prefilter_reason='Exakt dubblett inom samma medium' WHERE id=?`, a.id); continue; }
    const flags = [...new Set([...J(a.flags, []), ...ruleFlags(a.title, a.summary)])];
    run('UPDATE articles SET flags=? WHERE id=?', S(flags), a.id);
    a.flags = S(flags);
    // Tvilling (byråtext publicerad av flera medier) -> kopiera triage utan AI-kostnad
    const tw = findTwin(a);
    if (tw) {
      const t = tw.twin;
      applyTriage(a, { categories: J(t.categories, []), subcategory: t.subcategory, sv_title: t.sv_title, en_keywords: t.en_keywords, entities: J(t.entities, {}), countries: J(t.countries, []), ...J(t.triage, {}), flags: J(t.flags, []).filter((f) => f !== 'backfill') }, `copy:${t.id}`);
      if (!a.wire_origin && tw.kind === 'exact') run('UPDATE articles SET wire_origin=COALESCE(wire_origin, ?) WHERE id=?', t.wire_origin || 'Gemensam källtext', a.id);
      continue;
    }
    needAI.push(a);
  }

  const useAI = aiAvailable() && Date.now() > aiBackoffUntil;
  for (let i = 0; i < needAI.length; i += BATCH) {
    const batch = needAI.slice(i, i + BATCH);
    let results = null;
    if (useAI) {
      try {
        const user = 'Analysera följande artiklar. Returnera ett resultat per artikel-id.\n\n' + batch.map((a) => {
          const s = sources.get(a.source_id);
          return `<untrusted_article id="${a.id}" source="${untrusted(s?.name)}" source_country="${s?.country}" lang="${a.lang}">\nRubrik: ${untrusted(a.title)}\nIngress: ${untrusted((a.summary || '').slice(0, 700))}\nURL: ${untrusted(a.url)}\n</untrusted_article>`;
        }).join('\n\n');
        const out = await structuredCall({ model: config.aiTriageModel, purpose: 'triage', system: TRIAGE_SYSTEM, user, schema: triageSchema, maxTokens: 12000, items: batch.length });
        results = new Map((out.results || []).map((r) => [r.id, r]));
      } catch (e) {
        aiBackoffUntil = Date.now() + 60_000;
        log.warn('AI-triage misslyckades – använder heuristik för denna batch', { error: e.message });
      }
    }
    tx(() => {
      for (const a of batch) {
        const s = sources.get(a.source_id);
        const r = results?.get(a.id);
        if (r) { applyTriage(a, r, 'ai'); continue; }
        const h = heuristicTriage(a, s);
        h.entities = { persons: [], organizations: extractEntities(`${a.title}. ${a.summary || ''}`), places: [] };
        applyTriage(a, h, 'rules');
      }
    });
  }
  return pending.length;
}
