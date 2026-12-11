import fs from 'node:fs';
import path from 'node:path';

// Minimal .env-läsare (ingen extern dependency). Miljövariabler har företräde.
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
}
loadDotEnv(path.resolve('.env'));

const env = process.env;
const num = (v, d) => (v === undefined || v === '' || isNaN(Number(v)) ? d : Number(v));

export const config = {
  port: num(env.PORT, 8080),
  dataDir: path.resolve(env.DATA_DIR || './data'),
  demoMode: env.DEMO_MODE === '1' || env.DEMO_MODE === 'true',
  anthropicKeyPresent: Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN),
  aiTriageModel: env.AI_TRIAGE_MODEL || 'claude-haiku-5-5',
  aiDeepModel: env.AI_DEEP_MODEL || 'claude-opus-5-5',
  aiDeepMaxPerHour: num(env.AI_DEEP_MAX_PER_HOUR, 120),
  aiDisabled: env.AI_DISABLED === '1',
  embeddingProvider: env.EMBEDDING_PROVIDER || 'local',
  voyageKey: env.VOYAGE_API_KEY || '',
  voyageModel: env.VOYAGE_MODEL || 'voyage-multilingual-2',
  publicUrl: (env.PUBLIC_URL || '').replace(/\/$/, ''),
  fetchConcurrency: num(env.FETCH_CONCURRENCY, 24),
  ownPublishedFeed: env.OWN_PUBLISHED_FEED || '',
  adminToken: env.ADMIN_TOKEN || '',
  userAgent: env.USER_AGENT || 'Nyhetsradar/0.1 (+redaktionellt bevakningsverktyg; respekterar robots.txt)',
  // Pipeline-parametrar
  clusterWindowHours: num(env.CLUSTER_WINDOW_HOURS, 72),
  activeEventHours: num(env.ACTIVE_EVENT_HOURS, 96),
  workerIntervalMs: num(env.WORKER_INTERVAL_MS, 1500),
  reevaluateIntervalMs: num(env.REEVALUATE_INTERVAL_MS, 60_000),
};

// Pollingintervall (sekunder) per prioritetsnivå – mål: prioriterade 1–2 min, normala 2–5, låga 5–10.
export const PRIORITY_TIERS = {
  1: { label: 'Prioriterad', intervalSec: 60, targetLatencySec: 120 },
  2: { label: 'Normal', intervalSec: 150, targetLatencySec: 300 },
  3: { label: 'Låg', intervalSec: 420, targetLatencySec: 600 },
};

// Poängdimensioner (0–100)
export const SCORE_DIMENSIONS = {
  newsValue: 'Inneboende nyhetsvärde',
  mediaImpact: 'Mediegenomslag',
  velocity: 'Spridningshastighet',
  swedishRelevance: 'Svenskrelevans',
  developmentPotential: 'Utvecklingspotential',
  sourceReliability: 'Källsäkerhet',
  urgency: 'Brådska',
};

export const EDITORIAL_STATUSES = {
  new: 'Ny',
  relevant: 'Relevant',
  irrelevant: 'Irrelevant',
  undervalued: 'Undervärderad',
  overvalued: 'Övervärderad',
  published: 'Publicerad',
  known: 'Redan känd',
  hold: 'Avvakta',
  watch: 'Fortsätt bevaka',
};
