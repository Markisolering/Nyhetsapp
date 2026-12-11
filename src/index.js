import { config } from './config.js';
import { openDb } from './db.js';
import { createApp } from './api/server.js';
import { seedSourcesIfEmpty } from './sources.js';
import { startScheduler } from './ingest/scheduler.js';
import { startWorker } from './pipeline/worker.js';
import { aiAvailable } from './ai/client.js';
import { log } from './log.js';

openDb();
const seeded = config.demoMode ? 0 : seedSourcesIfEmpty();
if (seeded) log.info('Startkällor inlagda', { count: seeded });

if (!aiAvailable()) log.warn('Ingen ANTHROPIC_API_KEY – AI-lagret ersätts av regelbaserad reservanalys (lägre kvalitet)');

if (config.demoMode) {
  const { startDemo } = await import('./demo/run.js');
  startDemo();
} else {
  startScheduler();
}
startWorker();

const app = createApp();
app.listen(config.port, () => log.info(`Nyhetsradar lyssnar på http://localhost:${config.port}`, { demo: config.demoMode, ai: aiAvailable() }));

for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { log.info('Avslutar'); process.exit(0); });
process.on('unhandledRejection', (e) => log.error('Ohanterat löfte', { error: String(e?.message || e) }));
