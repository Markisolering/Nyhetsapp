export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.toString() : '#'; } catch { return '#'; } };

export function api(path, opts = {}) {
  const headers = { ...(opts.body && typeof opts.body === 'string' && !opts.raw ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) };
  const tok = localStorage.getItem('adminToken'); if (tok) headers['x-admin-token'] = tok;
  return fetch(path, { ...opts, headers }).then(async (r) => {
    if (r.status === 401) { const t = prompt('Ange admin-token för att ändra inställningar:'); if (t) { localStorage.setItem('adminToken', t); return api(path, opts); } }
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error(data?.error || `HTTP ${r.status}`);
    return data;
  });
}

export function ago(t, now = Date.now()) {
  if (!t) return '–';
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return 'nyss';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`.replace(/ 0 min$/, '');
  return `${Math.floor(s / 86400)} d`;
}
export const clock = (t) => t ? new Date(t).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' }) : '–';
export const dateTime = (t) => t ? new Date(t).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
export const pclass = (p) => (p >= 75 ? 'crit' : p >= 60 ? 'high' : p >= 45 ? 'med' : p >= 30 ? 'low' : 'min');
export const plabel = (p) => ({ crit: 'Akut', high: 'Hög', med: 'Medel', low: 'Låg', min: 'Minimal' }[pclass(p)]);
export const QUADRANTS = { priority: 'Prioriterad nyhet', underrated: 'Potentiellt underskattad', reconsider: 'Bör omprövas', irrelevant: 'Sannolikt irrelevant', normal: '' };
export const TREND = { up: ['▲', 'Ökande genomslag', 'trend-up'], down: ['▼', 'Avtagande', 'trend-down'], flat: ['▬', 'Stabilt', 'trend-flat'] };
export const RELATION = { new_event: 'Ny händelse', same_event: 'Samma händelse', new_info: 'Nya uppgifter', repeat: 'Upprepning', wire_copy: 'Byråtext/kopia' };
export const FLAGS = { sponsored: 'Reklam', clickbait: 'Clickbait', opinion: 'Opinion', rumor: 'Rykte', celebrity_trivial: 'Kändistrivia', local_only: 'Lokal', old_news: 'Gammal nyhet', official_statement: 'Officiellt', denial: 'Dementi', correction: 'Rättelse', live_blog: 'Liveblogg', service: 'Service', backfill: 'Historik' };

export function toast(html, onclick) {
  const el = document.createElement('div'); el.className = 'toast'; el.innerHTML = html;
  el.onclick = () => { onclick?.(); el.remove(); };
  $('#toasts').prepend(el);
  setTimeout(() => el.remove(), 12000);
  while ($('#toasts').children.length > 4) $('#toasts').lastChild.remove();
}

/** Enkel SVG-linjediagram. series: [{name, color, points:[{x,y}]}] */
export function lineChart(series, { height = 130, yMax, yLabel = '', step = false } = {}) {
  const pts = series.flatMap((s) => s.points);
  if (!pts.length) return '<div class="faint">Ingen data ännu.</div>';
  const W = 600, H = height, L = 30, R = 8, T = 8, B = 18;
  const xs = pts.map((p) => p.x); const x0 = Math.min(...xs), x1 = Math.max(...xs, x0 + 60000);
  const ym = yMax ?? Math.max(1, ...pts.map((p) => p.y)) * 1.1;
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R), Y = (y) => T + (1 - y / ym) * (H - T - B);
  let g = '';
  for (let i = 0; i <= 4; i++) { const y = (ym / 4) * i; g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(y)}" y2="${Y(y)}"/><text x="${L - 4}" y="${Y(y) + 3}" text-anchor="end">${ym < 5 ? y.toFixed(ym < 0.05 ? 3 : 1) : Math.round(y)}</text>`; }
  for (let i = 0; i <= 4; i++) { const x = x0 + ((x1 - x0) / 4) * i; g += `<text x="${X(x)}" y="${H - 4}" text-anchor="middle">${new Date(x).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}</text>`; }
  const paths = series.map((s) => {
    let d = '';
    s.points.forEach((p, i) => { if (i === 0) d += `M${X(p.x)},${Y(p.y)}`; else if (step) d += `H${X(p.x)}V${Y(p.y)}`; else d += `L${X(p.x)},${Y(p.y)}`; });
    const dots = s.points.length < 40 ? s.points.map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.y)}" r="2.2" fill="${s.color}"><title>${esc(s.name)}: ${p.y} (${new Date(p.x).toLocaleString('sv-SE')})</title></circle>`).join('') : '';
    return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2"/>${dots}`;
  }).join('');
  const legend = `<div class="legend">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.name)}</span>`).join('')}${yLabel ? `<span class="faint">${esc(yLabel)}</span>` : ''}</div>`;
  return `${legend}<svg class="chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">${g}${paths}</svg>`;
}
