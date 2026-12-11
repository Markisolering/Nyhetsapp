// Strukturerad loggning (JSON-rader) + ringbuffert för adminvyn
const ring = [];
const MAX = 500;
const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const min = LEVELS[process.env.LOG_LEVEL || 'info'] ?? 20;

function write(level, msg, meta = {}) {
  if (LEVELS[level] < min) return;
  const entry = { t: new Date().toISOString(), level, msg, ...meta };
  ring.push(entry); if (ring.length > MAX) ring.shift();
  if (process.env.NODE_ENV === 'test' && level !== 'error') return;
  const line = JSON.stringify(entry);
  (level === 'error' || level === 'warn' ? process.stderr : process.stdout).write(line + '\n');
}
export const log = {
  debug: (m, x) => write('debug', m, x), info: (m, x) => write('info', m, x),
  warn: (m, x) => write('warn', m, x), error: (m, x) => write('error', m, x),
  recent: (n = 200, level) => ring.filter((e) => !level || LEVELS[e.level] >= LEVELS[level]).slice(-n).reverse(),
};
