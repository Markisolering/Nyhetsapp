// Bearbetningskö: artiklar flödar genom statuskolumnen (new -> triaged -> clustered), events via needs_assessment/dirty.
import { config } from '../config.js';
import { triagePending } from './triage.js';
import { clusterPending, loadIndex, mergeDuplicates, pruneIndex } from './cluster.js';
import { assessPending } from './assess.js';
import { rescoreActive } from './scoring.js';
import { run, get } from '../db.js';
import { fetchOwnPublished } from '../ingest/scheduler.js';
import { matchOwnPublished } from '../analysis/missed.js';
import { log } from '../log.js';

let busy = false; let timers = [];
export const workerStats = { cycles: 0, lastCycleMs: 0, triaged: 0, clustered: 0, assessed: 0, lastError: null, startedAt: Date.now() };

export async function processOnce() {
  if (busy) return;
  busy = true; const t0 = Date.now();
  try {
    const t = await triagePending(200); workerStats.triaged += t;
    const c = await clusterPending(300); workerStats.clustered += c;
    const a = await assessPending(4); workerStats.assessed += a;
    workerStats.cycles++; workerStats.lastCycleMs = Date.now() - t0;
  } catch (e) { workerStats.lastError = e.message; log.error('Pipelinefel', { error: e.message, stack: e.stack?.split('\n').slice(0, 4).join(' | ') }); }
  finally { busy = false; }
}

/** Kör hela kön tills den är tom (används i test och demo). */
export async function drain(maxRounds = 50) {
  for (let i = 0; i < maxRounds; i++) {
    const pending = get(`SELECT COUNT(*) n FROM articles WHERE status IN ('new','triaged')`).n;
    const needs = get(`SELECT COUNT(*) n FROM events WHERE needs_assessment=1`).n;
    if (!pending && !needs) return i;
    busy = false; await processOnce();
  }
  return maxRounds;
}

async function maintenance() {
  try {
    mergeDuplicates();
    pruneIndex();
    await rescoreActive(72);
    run('DELETE FROM fetch_log WHERE at < ?', Date.now() - 14 * 86400_000);
    run(`DELETE FROM jobs WHERE status='done' AND created_at < ?`, Date.now() - 86400_000);
  } catch (e) { log.error('Underhållsfel', { error: e.message }); }
}

export function startWorker() {
  const n = loadIndex();
  log.info('Pipeline startad', { activeEvents: n });
  timers.push(setInterval(processOnce, config.workerIntervalMs));
  timers.push(setInterval(maintenance, config.reevaluateIntervalMs));
  if (config.ownPublishedFeed) timers.push(setInterval(async () => { await fetchOwnPublished(); matchOwnPublished(); }, 5 * 60_000));
}
export function stopWorker() { timers.forEach(clearInterval); timers = []; }
