// Adminstatistik: AI-användning, kostnad, insamling och bearbetningshastighet
import { all, get } from '../db.js';
import { workerStats } from '../pipeline/worker.js';
import { schedulerStats } from '../ingest/scheduler.js';
import { indexSize } from '../pipeline/cluster.js';
import { latencyStats } from './missed.js';
import { sourceHealth } from '../sources.js';
import { config } from '../config.js';
import { aiAvailable } from '../ai/client.js';

export function adminStats() {
  const now = Date.now(), h24 = now - 86400_000, h1 = now - 3600_000;
  const ai = all(`SELECT model, purpose, COUNT(*) calls, SUM(items) items, SUM(input_tokens) input_tokens, SUM(output_tokens) output_tokens, SUM(cache_read) cache_read,
      SUM(cost_usd) cost, AVG(latency_ms) avg_ms, SUM(CASE WHEN ok=0 THEN 1 ELSE 0 END) errors FROM ai_usage WHERE at > ? GROUP BY model, purpose`, h24);
  const costSeries = all(`SELECT (at/3600000)*3600000 AS t, SUM(cost_usd) cost, COUNT(*) calls FROM ai_usage WHERE at > ? GROUP BY t ORDER BY t`, h24);
  const artSeries = all(`SELECT (discovered_at/3600000)*3600000 AS t, COUNT(*) n FROM articles WHERE discovered_at > ? GROUP BY t ORDER BY t`, h24);
  const queue = get(`SELECT SUM(CASE WHEN status='new' THEN 1 ELSE 0 END) new, SUM(CASE WHEN status='triaged' THEN 1 ELSE 0 END) triaged FROM articles`);
  const sources = all('SELECT * FROM sources');
  const health = {}; for (const s of sources) { const h = sourceHealth(s); health[h] = (health[h] || 0) + 1; }
  const fetches = get(`SELECT COUNT(*) n, SUM(ok) ok, AVG(ms) avg_ms, SUM(new_items) new_items FROM fetch_log WHERE at > ?`, h1);
  const triageBy = all(`SELECT COALESCE(CASE WHEN triage_by LIKE 'copy:%' THEN 'kopierad (byråtext)' ELSE triage_by END,'–') AS by, COUNT(*) n FROM articles WHERE discovered_at > ? AND status NOT IN ('new') GROUP BY by`, h24);
  return {
    config: { aiAvailable: aiAvailable(), triageModel: config.aiTriageModel, deepModel: config.aiDeepModel, deepMaxPerHour: config.aiDeepMaxPerHour, embeddingProvider: config.embeddingProvider, demoMode: config.demoMode, fetchConcurrency: config.fetchConcurrency, websub: Boolean(config.publicUrl) },
    ai: { byModel: ai, cost24h: ai.reduce((s, r) => s + (r.cost || 0), 0), calls24h: ai.reduce((s, r) => s + r.calls, 0), costSeries },
    articles: {
      total: get('SELECT COUNT(*) n FROM articles').n, last24h: get('SELECT COUNT(*) n FROM articles WHERE discovered_at > ?', h24).n,
      lastHour: get('SELECT COUNT(*) n FROM articles WHERE discovered_at > ?', h1).n, series: artSeries, triageBy,
      duplicates24h: get(`SELECT COUNT(*) n FROM articles WHERE status='duplicate' AND discovered_at > ?`, h24).n,
    },
    events: { total: get('SELECT COUNT(*) n FROM events WHERE merged_into IS NULL').n, active: indexSize(), assessed24h: get('SELECT COUNT(*) n FROM events WHERE assessed_at > ?', h24).n, hidden: get(`SELECT COUNT(*) n FROM events WHERE visibility='hidden' AND last_article_at > ?`, h24).n },
    queue, worker: workerStats, scheduler: schedulerStats(), sources: { total: sources.length, enabled: sources.filter((s) => s.enabled).length, health }, fetchesLastHour: fetches,
    latency: latencyStats(h24, now),
  };
}
