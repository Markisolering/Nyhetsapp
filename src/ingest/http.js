import { config } from '../config.js';

const robotsCache = new Map();

export async function httpGet(url, { headers = {}, timeoutMs = 20000, maxBytes = 5_000_000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': config.userAgent, Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, application/feed+json, application/json, text/html;q=0.8, */*;q=0.5', ...headers },
      redirect: 'follow', signal: ctrl.signal,
    });
    let body = '';
    if (res.status !== 304 && res.body) {
      const reader = res.body.getReader(); const chunks = []; let size = 0;
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        size += value.length; if (size > maxBytes) { ctrl.abort(); throw new Error(`Svar större än ${maxBytes} byte`); }
        chunks.push(value);
      }
      body = decodeBody(Buffer.concat(chunks), res.headers.get('content-type') || '');
    }
    return { status: res.status, headers: res.headers, body, url: res.url };
  } finally { clearTimeout(t); }
}

function decodeBody(buf, ct) {
  let cs = (ct.match(/charset=([^;]+)/i) || [])[1];
  if (!cs) { const head = buf.subarray(0, 300).toString('latin1'); cs = (head.match(/encoding=["']([^"']+)/i) || [])[1]; }
  cs = (cs || 'utf-8').toLowerCase().trim();
  try { return new TextDecoder(cs).decode(buf); } catch { return buf.toString('utf8'); }
}

/** Kontrollera robots.txt innan HTML-insamling (krävs för webbplatser utan RSS). */
export async function robotsAllowed(url) {
  const u = new URL(url);
  const key = u.origin;
  let rules = robotsCache.get(key);
  if (!rules || rules.exp < Date.now()) {
    let txt = '';
    try { const r = await httpGet(`${key}/robots.txt`, { timeoutMs: 8000, maxBytes: 500_000 }); if (r.status === 200) txt = r.body; } catch { /* ingen robots = tillåtet */ }
    rules = { exp: Date.now() + 6 * 3600_000, ...parseRobots(txt) };
    robotsCache.set(key, rules);
  }
  const p = u.pathname + u.search;
  let allowLen = -1, disallowLen = -1;
  for (const a of rules.allow) if (p.startsWith(a) && a.length > allowLen) allowLen = a.length;
  for (const d of rules.disallow) if (d && p.startsWith(d) && d.length > disallowLen) disallowLen = d.length;
  return { allowed: disallowLen <= allowLen, crawlDelay: rules.crawlDelay };
}

export function parseRobots(txt) {
  const groups = []; let cur = null; let lastWasAgent = false;
  for (const raw of (txt || '').split('\n')) {
    const line = raw.replace(/#.*/, '').trim(); if (!line) continue;
    const [k, ...rest] = line.split(':'); const key = k.trim().toLowerCase(); const val = rest.join(':').trim();
    if (key === 'user-agent') { if (!lastWasAgent) { cur = { agents: [], allow: [], disallow: [], crawlDelay: 0 }; groups.push(cur); } cur.agents.push(val.toLowerCase()); lastWasAgent = true; continue; }
    lastWasAgent = false; if (!cur) continue;
    if (key === 'allow') cur.allow.push(val); else if (key === 'disallow') cur.disallow.push(val); else if (key === 'crawl-delay') cur.crawlDelay = Number(val) || 0;
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== '*' && config.userAgent.toLowerCase().includes(a))) || groups.find((g) => g.agents.includes('*'));
  return mine ? { allow: mine.allow, disallow: mine.disallow, crawlDelay: mine.crawlDelay } : { allow: [], disallow: [], crawlDelay: 0 };
}
