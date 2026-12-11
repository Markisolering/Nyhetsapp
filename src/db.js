import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;
PRAGMA foreign_keys = ON;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS sources (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL DEFAULT 'rss',          -- rss | json | html | api
  homepage TEXT,
  country TEXT DEFAULT 'SE',
  language TEXT DEFAULT 'sv',
  categories TEXT NOT NULL DEFAULT '[]',     -- JSON-lista av kategorinycklar
  priority INTEGER NOT NULL DEFAULT 2,       -- 1 prioriterad, 2 normal, 3 låg
  interval_sec INTEGER,                      -- valfri överstyrning av pollingintervall
  reliability INTEGER NOT NULL DEFAULT 70,   -- journalistisk tillförlitlighet 0-100
  importance INTEGER NOT NULL DEFAULT 50,    -- betydelse som indikator på allmänintresse 0-100
  media_group TEXT,                          -- redaktion/koncern (för oberoende-beräkning)
  source_kind TEXT DEFAULT 'general',        -- general | specialist | wire | official | local
  enabled INTEGER NOT NULL DEFAULT 1,
  config TEXT DEFAULT '{}',                  -- t.ex. selektorer för html-insamling, API-parametrar
  notes TEXT,
  etag TEXT, last_modified TEXT,
  last_fetch_at INTEGER, last_success_at INTEGER, last_new_item_at INTEGER,
  next_fetch_at INTEGER DEFAULT 0,
  last_error TEXT, consecutive_errors INTEGER DEFAULT 0,
  items_total INTEGER DEFAULT 0,
  websub_hub TEXT, websub_topic TEXT, websub_expires INTEGER, websub_secret TEXT,
  is_demo INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()*1000)
);

CREATE TABLE IF NOT EXISTS articles (
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  guid TEXT,
  title TEXT NOT NULL,
  summary TEXT,
  author TEXT,
  lang TEXT,
  published_at INTEGER,          -- källans publiceringstid (ms)
  discovered_at INTEGER NOT NULL,-- när systemet upptäckte artikeln (ms)
  content_hash TEXT,
  title_key TEXT,
  shingles TEXT,                 -- JSON av minhash-signatur för text-likhet (byråtextdetektion)
  status TEXT NOT NULL DEFAULT 'new', -- new | filtered | triaged | clustered | duplicate | error
  prefilter_reason TEXT,
  flags TEXT DEFAULT '[]',
  categories TEXT DEFAULT '[]',
  subcategory TEXT,
  sv_title TEXT,
  en_keywords TEXT,
  entities TEXT DEFAULT '{}',
  countries TEXT DEFAULT '[]',
  triage TEXT DEFAULT '{}',
  triage_by TEXT,                -- ai | rules
  embedding BLOB,
  event_id INTEGER REFERENCES events(id) ON DELETE SET NULL,
  relation TEXT,                 -- new_event | same_event | new_info | repeat | wire_copy
  wire_origin TEXT,              -- t.ex. TT, Reuters, AP
  cluster_score REAL,
  is_demo INTEGER DEFAULT 0,
  UNIQUE(source_id, canonical_url)
);
CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status);
CREATE INDEX IF NOT EXISTS idx_articles_event ON articles(event_id);
CREATE INDEX IF NOT EXISTS idx_articles_disc ON articles(discovered_at);
CREATE INDEX IF NOT EXISTS idx_articles_hash ON articles(content_hash);
CREATE INDEX IF NOT EXISTS idx_articles_canon ON articles(canonical_url);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  sv_title TEXT NOT NULL,
  summary TEXT,
  primary_category TEXT,
  categories TEXT DEFAULT '[]',
  subcategory TEXT,
  first_published_at INTEGER,
  first_seen_at INTEGER NOT NULL,
  last_article_at INTEGER,
  last_significant_at INTEGER,
  article_count INTEGER DEFAULT 0,
  outlet_count INTEGER DEFAULT 0,
  independent_count INTEGER DEFAULT 0,
  origin_count INTEGER DEFAULT 0,
  country_count INTEGER DEFAULT 0,
  countries TEXT DEFAULT '[]',
  regions TEXT DEFAULT '[]',
  entities TEXT DEFAULT '{}',
  metrics TEXT DEFAULT '{}',
  centroid BLOB,
  first_source_id INTEGER,
  first_article_id INTEGER,
  scores TEXT DEFAULT '{}',
  motivations TEXT DEFAULT '{}',
  short_motivation TEXT,
  priority REAL DEFAULT 0,
  initial_priority REAL,
  max_priority REAL DEFAULT 0,
  quadrant TEXT,                 -- priority | underrated | reconsider | irrelevant
  visibility TEXT DEFAULT 'visible',
  hidden_reason TEXT,
  was_hidden INTEGER DEFAULT 0,
  trend TEXT DEFAULT 'flat',
  editorial_status TEXT DEFAULT 'new',
  assessment TEXT DEFAULT '{}',  -- AI: nyckelfakta, bekräftat/obekräftat, motstridigt, nytt
  assessed_at INTEGER,
  assessed_by TEXT,
  assessed_article_count INTEGER DEFAULT 0,
  needs_assessment INTEGER DEFAULT 1,
  reassess_reasons TEXT DEFAULT '[]',
  dirty INTEGER DEFAULT 1,
  merged_into INTEGER,
  viewed_at INTEGER,
  is_demo INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_last ON events(last_article_at);
CREATE INDEX IF NOT EXISTS idx_events_prio ON events(priority);

CREATE TABLE IF NOT EXISTS event_scores (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  scores TEXT NOT NULL,
  priority REAL NOT NULL,
  outlet_count INTEGER, independent_count INTEGER, article_count INTEGER,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS idx_event_scores_ev ON event_scores(event_id, at);

CREATE TABLE IF NOT EXISTS event_timeline (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL,            -- first_report | new_outlet | new_info | official | reassessed | resurfaced | correction | international
  text TEXT NOT NULL,
  article_id INTEGER
);
CREATE INDEX IF NOT EXISTS idx_timeline_ev ON event_timeline(event_id, at);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL,
  key TEXT,
  payload TEXT DEFAULT '{}',
  run_at INTEGER NOT NULL,
  attempts INTEGER DEFAULT 0,
  status TEXT DEFAULT 'pending', -- pending | running | done | failed
  last_error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_pending ON jobs(status, run_at);
CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_key ON jobs(key) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS ai_usage (
  id INTEGER PRIMARY KEY,
  at INTEGER NOT NULL,
  model TEXT, purpose TEXT,
  input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0,
  cache_read INTEGER DEFAULT 0, cache_write INTEGER DEFAULT 0,
  cost_usd REAL DEFAULT 0, latency_ms INTEGER, items INTEGER DEFAULT 1, ok INTEGER DEFAULT 1, error TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_at ON ai_usage(at);

CREATE TABLE IF NOT EXISTS fetch_log (
  id INTEGER PRIMARY KEY,
  source_id INTEGER NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
  at INTEGER NOT NULL, ok INTEGER, http_status INTEGER, items INTEGER, new_items INTEGER, ms INTEGER, error TEXT
);
CREATE INDEX IF NOT EXISTS idx_fetch_log_at ON fetch_log(at);

CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  note TEXT,
  user TEXT,
  at INTEGER NOT NULL,
  snapshot TEXT,                 -- poäng vid tidpunkten
  reverted_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_feedback_ev ON feedback(event_id);

CREATE TABLE IF NOT EXISTS saved_filters (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT DEFAULT 'filter',    -- filter | watch (bevakningsprofil)
  query TEXT NOT NULL,
  alert INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS category_settings (
  category TEXT PRIMARY KEY,
  weights TEXT,
  alert_thresholds TEXT,
  hide_threshold REAL
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY,
  event_id INTEGER REFERENCES events(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  at INTEGER NOT NULL,
  title TEXT, message TEXT, priority REAL,
  signature TEXT,
  read_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_alerts_at ON alerts(at);

CREATE TABLE IF NOT EXISTS learned_adjustments (
  scope TEXT NOT NULL,           -- category | subcategory | source | entity
  key TEXT NOT NULL,
  adjustment REAL NOT NULL,
  n INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(scope, key)
);

CREATE TABLE IF NOT EXISTS own_published (
  id INTEGER PRIMARY KEY,
  url TEXT UNIQUE, title TEXT, published_at INTEGER, discovered_at INTEGER, event_id INTEGER
);

CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
`;

let db;

export function openDb(file) {
  const target = file || path.join(config.dataDir, config.demoMode ? 'nyhetsradar-demo.db' : 'nyhetsradar.db');
  if (target !== ':memory:') fs.mkdirSync(path.dirname(target), { recursive: true });
  db = new DatabaseSync(target);
  db.exec(SCHEMA);
  return db;
}

export function getDb() {
  if (!db) openDb();
  return db;
}

// Små hjälpfunktioner
const stmtCache = new Map();
function stmt(sql) {
  const d = getDb();
  let s = stmtCache.get(sql);
  if (!s || s.__db !== d) { s = d.prepare(sql); s.__db = d; stmtCache.set(sql, s); }
  return s;
}
export const all = (sql, ...p) => stmt(sql).all(...p);
export const get = (sql, ...p) => stmt(sql).get(...p);
export const run = (sql, ...p) => stmt(sql).run(...p);
export function tx(fn) {
  const d = getDb();
  d.exec('BEGIN');
  try { const r = fn(); d.exec('COMMIT'); return r; } catch (e) { d.exec('ROLLBACK'); throw e; }
}

export const J = (v, d = null) => { if (v == null || v === '') return d; try { return JSON.parse(v); } catch { return d; } };
export const S = (v) => JSON.stringify(v ?? null);

export function kvGet(key, d = null) { const r = get('SELECT value FROM kv WHERE key=?', key); return r ? J(r.value, d) : d; }
export function kvSet(key, value) { run('INSERT INTO kv(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, S(value)); }

export function f32ToBlob(arr) { return arr ? Buffer.from(new Float32Array(arr).buffer) : null; }
export function blobToF32(b) { if (!b) return null; const u = b instanceof Uint8Array ? b : Buffer.from(b); return new Float32Array(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); }
