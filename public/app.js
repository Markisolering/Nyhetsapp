import { $, $$, esc, api, ago, pclass, plabel, QUADRANTS, TREND, toast, safeUrl } from './util.js';
import { renderDetail } from './detail.js';
import { renderPage } from './pages.js';

export const state = {
  meta: null, events: [], selected: null, category: 'all', page: 'feed', filters: loadFilters(), sources: [], unread: 0, lastLoad: 0, live: false, flash: new Set(),
};

function loadFilters() {
  try { return { sort: 'priority', view: 'main', hours: '24', ...JSON.parse(localStorage.getItem('filters') || '{}') }; } catch { return { sort: 'priority', view: 'main', hours: '24' }; }
}
function saveFilters() { localStorage.setItem('filters', JSON.stringify(state.filters)); }

// ---------- Routing ----------
function route() {
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if (['analys', 'kallor', 'installningar', 'admin'].includes(h[0])) { state.page = h[0]; }
  else { state.page = 'feed'; state.category = h[0] && h[0] !== 'alla' ? h[0] : 'all'; if (h[1]) state.selected = Number(h[1]); }
  render();
}
window.addEventListener('hashchange', route);

function renderNav() {
  const cats = [['all', 'Alla'], ...Object.entries(state.meta.categories).map(([k, v]) => [k, v.label])];
  const counts = {}; for (const e of state.events) for (const c of e.categories) counts[c] = (counts[c] || 0) + 1;
  $('#nav').innerHTML = cats.map(([k, l]) => `<a href="#/${k === 'all' ? 'alla' : k}" class="${state.page === 'feed' && state.category === k ? 'active' : ''}">${esc(l)}</a>`).join('');
  $$('.iconbtn[data-page]').forEach((b) => b.classList.toggle('active', b.dataset.page === state.page));
}

// ---------- Flöde ----------
function filterBar() {
  const f = state.filters; const meta = state.meta;
  const subs = state.category !== 'all' ? meta.categories[state.category].subcategories : [];
  const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(cur ?? '') === String(v) ? 'selected' : ''}>${esc(l)}</option>`;
  return `<div class="filters" id="filters">
    <span class="seg" title="Huvudflöde döljer bortsorterat material, som aldrig raderas">
      <button data-view="main" class="${f.view === 'main' ? 'on' : ''}">Huvudflöde</button>
      <button data-view="hidden" class="${f.view === 'hidden' ? 'on' : ''}">Bortsorterat</button>
      <button data-view="all" class="${f.view === 'all' ? 'on' : ''}">Ofiltrerat</button>
    </span>
    <label>Sortera <select data-f="sort">${[['priority', 'Nyhetsvärde (sammanvägt)'], ['newsvalue', 'Inneboende nyhetsvärde'], ['published', 'Senast publicerad'], ['updated', 'Senast uppdaterad'], ['outlets', 'Antal medier'], ['velocity', 'Spridningshastighet'], ['swedish', 'Svenskrelevans'], ['development', 'Utvecklingspotential'], ['urgency', 'Brådska']].map(([v, l]) => opt(v, l, f.sort)).join('')}</select></label>
    ${subs.length ? `<label>Underkategori <select data-f="sub">${opt('', 'Alla', f.sub)}${subs.map((s) => opt(s, s, f.sub)).join('')}</select></label>` : ''}
    <label>Tid <select data-f="hours">${[['1', '1 h'], ['3', '3 h'], ['6', '6 h'], ['12', '12 h'], ['24', '24 h'], ['48', '48 h'], ['168', '7 d']].map(([v, l]) => opt(v, l, f.hours)).join('')}</select></label>
    <label>Världsdel <select data-f="region">${opt('', 'Alla', f.region)}${meta.regions.map((r) => opt(r, r, f.region)).join('')}</select></label>
    <label>Land <input data-f="country" size="3" maxlength="3" placeholder="SE" value="${esc(f.country || '')}" style="width:44px"></label>
    <label>Källa <select data-f="source" style="max-width:150px">${opt('', 'Alla', f.source)}${state.sources.map((s) => opt(s.id, s.name, f.source)).join('')}</select></label>
    <label>Min poäng <input type="number" min="0" max="100" step="5" data-f="minScore" value="${esc(f.minScore || '')}"></label>
    <label>Min medier <input type="number" min="0" max="200" data-f="minOutlets" value="${esc(f.minOutlets || '')}"></label>
    <label>Person/org <input data-f="entity" placeholder="namn" value="${esc(f.entity || '')}" style="width:100px"></label>
    <label>Status <select data-f="status">${opt('', 'Alla', f.status)}${Object.entries(meta.statuses).map(([k, v]) => opt(k, v, f.status)).join('')}</select></label>
    <input type="search" data-f="q" placeholder="Sök…" value="${esc(f.q || '')}">
    <select id="savedFilters" title="Sparade filter och bevakningsprofiler"><option value="">Sparade filter…</option></select>
    <button class="btn small" id="saveFilter" title="Spara nuvarande filter">Spara</button>
    <button class="btn small" id="resetFilter">Återställ</button>
  </div>`;
}

function evRow(e) {
  const pc = pclass(e.priority); const tr = TREND[e.trend] || TREND.flat;
  const catLabel = (c) => state.meta.categories[c]?.label || c;
  const q = QUADRANTS[e.quadrant];
  const st = e.editorial_status && e.editorial_status !== 'new' ? `<span class="chip st st-${e.editorial_status}">${esc(state.meta.statuses[e.editorial_status])}</span>` : '';
  return `<li class="ev p-${pc} ${state.selected === e.id ? 'sel' : ''} ${e.visibility === 'hidden' ? 'is-hidden' : ''} ${state.flash.has(e.id) ? 'new-flash' : ''}" data-id="${e.id}">
    <div class="score bg-${pc}" title="Sammanvägd redaktionell prioritet: ${e.priority} (${plabel(e.priority)})">${e.priority}<small>${plabel(e.priority)}</small></div>
    <div>
      <h3>${esc(e.sv_title)}</h3>
      ${e.summary ? `<div class="sum">${esc(e.summary)}</div>` : ''}
      ${e.short_motivation ? `<div class="why ${e.assessed_by ? '' : 'rules'}">${esc(e.short_motivation)}</div>` : ''}
      <div class="meta">
        ${e.categories.map((c, i) => `<span class="chip ${i === 0 ? 'cat' : ''}">${esc(catLabel(c))}${i === 0 && e.subcategory ? ' · ' + esc(e.subcategory) : ''}</span>`).join('')}
        ${q ? `<span class="chip q-${e.quadrant}">${esc(q)}</span>` : ''}
        ${st}
        ${e.visibility === 'hidden' ? `<span class="chip" title="${esc(e.hidden_reason || '')}">Bortsorterad</span>` : ''}
        ${e.was_hidden && e.visibility === 'visible' ? '<span class="chip q-underrated">Återkommen</span>' : ''}
        <span>Först: ${e.first_source?.url ? `<a href="${safeUrl(e.first_source.url)}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation()">${esc(e.first_source.name)}</a>` : esc(e.first_source?.name || '–')}</span>
        ${e.is_demo ? '<span class="chip">SIMULERAD</span>' : ''}
      </div>
    </div>
    <div class="side">
      <span class="outlets" title="${e.outlet_count} unika medier, ${e.independent_count} självständiga redaktioner, ${e.origin_count} ursprungliga källor">${e.outlet_count} medier <span class="${tr[2]}" title="${tr[1]}">${tr[0]}</span></span>
      <span title="Självständiga redaktioner">${e.independent_count} oberoende${e.country_count > 1 ? ` · ${e.country_count} länder` : ''}</span>
      <span title="Tid sedan första publicering">Först ${ago(e.first_published_at)} sedan</span>
      <span title="Tid sedan senaste betydelsefulla uppdatering">Uppd. ${ago(e.last_significant_at)} sedan</span>
    </div>
  </li>`;
}

function renderFeed() {
  const app = $('#app');
  if (!$('#feedRoot')) {
    app.innerHTML = `<div id="feedRoot">${filterBar()}<div class="main" id="main"><div class="feedwrap"><div class="statusline" id="statusline"></div><ul class="feed" id="feed"></ul></div><aside class="detail hidden" id="detail"></aside></div></div>`;
    bindFilters();
  }
  const list = state.events;
  $('#feed').innerHTML = list.length ? list.map(evRow).join('') : `<li class="empty">Inga händelser matchar filtret${state.filters.view === 'main' ? ' i huvudflödet. Prova Bortsorterat eller Ofiltrerat.' : '.'}</li>`;
  const vis = list.filter((e) => e.visibility === 'visible').length;
  $('#statusline').innerHTML = `<span><b>${list.length}</b> händelser</span>${state.filters.view !== 'main' ? `<span><b>${list.length - vis}</b> bortsorterade</span>` : ''}<span>Uppdaterad ${new Date(state.lastLoad).toLocaleTimeString('sv-SE')}</span><span>${state.live ? 'Live – uppdateras automatiskt' : 'Återansluter…'}</span>`;
  state.flash.clear();
  $('#main').classList.toggle('with-detail', Boolean(state.selected));
  $('#detail').classList.toggle('hidden', !state.selected);
  if (state.selected && (!$('#detail').dataset.id || Number($('#detail').dataset.id) !== state.selected)) openDetail(state.selected);
}

function bindFilters() {
  const root = $('#filters');
  root.addEventListener('change', (ev) => { const k = ev.target.dataset.f; if (!k) return; state.filters[k] = ev.target.value; saveFilters(); loadEvents(); });
  root.addEventListener('input', debounce((ev) => { const k = ev.target.dataset.f; if (!k || ev.target.tagName === 'SELECT') return; state.filters[k] = ev.target.value; saveFilters(); loadEvents(); }, 400));
  $$('.seg button', root).forEach((b) => b.onclick = () => { state.filters.view = b.dataset.view; saveFilters(); $$('.seg button', root).forEach((x) => x.classList.toggle('on', x === b)); loadEvents(); });
  $('#resetFilter').onclick = () => { state.filters = { sort: 'priority', view: 'main', hours: '24' }; saveFilters(); rerenderFeedShell(); loadEvents(); };
  $('#saveFilter').onclick = async () => {
    const name = prompt('Namn på filtret/bevakningsprofilen:'); if (!name) return;
    const watch = confirm('Ska profilen ge varningar när nya händelser matchar? (OK = bevakningsprofil med varning, Avbryt = vanligt filter)');
    await api('/api/filters', { method: 'POST', body: JSON.stringify({ name, kind: watch ? 'watch' : 'filter', alert: watch, query: { ...state.filters, category: state.category } }) });
    loadSaved();
  };
  $('#savedFilters').onchange = (ev) => {
    const f = state.saved?.find((x) => String(x.id) === ev.target.value); if (!f) return;
    const { category, ...rest } = f.query; state.filters = { ...rest }; saveFilters();
    location.hash = `#/${category && category !== 'all' ? category : 'alla'}`; rerenderFeedShell(); loadEvents();
  };
  loadSaved();
  $('#feed').addEventListener('click', (ev) => { const li = ev.target.closest('.ev'); if (!li) return; selectEvent(Number(li.dataset.id)); });
}
function rerenderFeedShell() { const r = $('#feedRoot'); if (r) r.remove(); renderFeed(); }

async function loadSaved() {
  const { filters } = await api('/api/filters'); state.saved = filters;
  const sel = $('#savedFilters'); if (!sel) return;
  sel.innerHTML = '<option value="">Sparade filter…</option>' + filters.map((f) => `<option value="${f.id}">${f.kind === 'watch' ? '👁 ' : ''}${esc(f.name)}</option>`).join('');
}

export function selectEvent(id) {
  state.selected = id;
  history.replaceState(null, '', `#/${state.category === 'all' ? 'alla' : state.category}/${id || ''}`.replace(/\/$/, ''));
  $$('.ev').forEach((el) => el.classList.toggle('sel', Number(el.dataset.id) === id));
  $('#main').classList.toggle('with-detail', Boolean(id));
  $('#detail').classList.toggle('hidden', !id);
  if (id) openDetail(id);
}

async function openDetail(id) {
  const el = $('#detail'); el.dataset.id = id;
  try {
    const d = await api(`/api/events/${id}`);
    if (d.merged_into) return selectEvent(d.merged_into);
    if (Number(el.dataset.id) !== id) return;
    renderDetail(el, d, { close: () => selectEvent(null), refresh: () => { openDetail(id); loadEvents(); } });
  } catch (e) { el.innerHTML = `<div class="empty">Kunde inte läsa händelsen: ${esc(e.message)}</div>`; }
}

let loadSeq = 0;
export async function loadEvents() {
  if (state.page !== 'feed') return;
  const seq = ++loadSeq;
  const params = new URLSearchParams({ ...Object.fromEntries(Object.entries(state.filters).filter(([, v]) => v !== '' && v != null)), category: state.category, limit: 300 });
  const { events } = await api(`/api/events?${params}`);
  if (seq !== loadSeq) return;
  const before = new Map(state.events.map((e) => [e.id, e.priority]));
  for (const e of events) if (before.size && (!before.has(e.id) || Math.abs(before.get(e.id) - e.priority) >= 5)) state.flash.add(e.id);
  state.events = events; state.lastLoad = Date.now();
  renderNav(); renderFeed();
}

// ---------- Live-uppdateringar (SSE) ----------
function connectStream() {
  const es = new EventSource('/api/stream');
  es.addEventListener('hello', () => { state.live = true; $('#liveDot').className = 'dot live'; });
  es.addEventListener('events', (m) => {
    const { ids } = JSON.parse(m.data);
    scheduleReload();
    if (state.selected && ids.includes(state.selected)) openDetail(state.selected);
  });
  es.addEventListener('alert', (m) => {
    const a = JSON.parse(m.data);
    state.unread++; updateBadge();
    toast(`<div class="ty">${esc(a.typeLabel)}</div><b>${esc(a.title)}</b><div class="muted">${esc(a.message || '')}</div>`, () => { location.hash = '#/alla'; setTimeout(() => selectEvent(a.eventId), 50); });
    if (document.hidden && 'Notification' in window && Notification.permission === 'granted') new Notification(`${a.typeLabel}: ${a.title}`, { body: a.message || '', tag: `ev-${a.eventId}` });
  });
  es.onerror = () => { state.live = false; $('#liveDot').className = 'dot down'; };
}
let reloadT = null;
function scheduleReload() { clearTimeout(reloadT); reloadT = setTimeout(() => loadEvents().catch(() => {}), 800); }

// ---------- Varningar ----------
function updateBadge() { const b = $('#alertsBadge'); b.textContent = state.unread; b.classList.toggle('hidden', !state.unread); }
async function loadAlerts() { const r = await api('/api/alerts?limit=1'); state.unread = r.unread; updateBadge(); }
async function toggleAlerts() {
  const pop = $('#alertsPop');
  if (!pop.classList.contains('hidden')) { pop.classList.add('hidden'); return; }
  const { alerts } = await api('/api/alerts?limit=150');
  pop.innerHTML = `<div class="hd"><b>Varningar</b><span><button class="btn small" id="notifBtn">Skrivbordsnotiser</button> <button class="btn small" id="readAll">Markera alla som lästa</button></span></div>` +
    (alerts.length ? alerts.map((a) => `<div class="alert-item ${a.read_at ? '' : 'unread'}" data-ev="${a.event_id}" data-id="${a.id}"><div class="ty">${esc(state.meta.alertTypes[a.type] || a.type)} · ${ago(a.at)} sedan · prio ${Math.round(a.priority || 0)}</div><div><b>${esc(a.title)}</b></div><div class="muted">${esc(a.message || '')}</div></div>`).join('') : '<div class="empty">Inga varningar ännu.</div>');
  pop.classList.remove('hidden');
  $('#readAll').onclick = async () => { await api('/api/alerts/read', { method: 'POST', body: '{}' }); state.unread = 0; updateBadge(); pop.classList.add('hidden'); };
  $('#notifBtn').onclick = () => 'Notification' in window && Notification.requestPermission();
  $$('.alert-item', pop).forEach((el) => el.onclick = async () => {
    await api('/api/alerts/read', { method: 'POST', body: JSON.stringify({ id: Number(el.dataset.id) }) });
    pop.classList.add('hidden'); loadAlerts();
    if (state.page !== 'feed') location.hash = '#/alla';
    setTimeout(() => selectEvent(Number(el.dataset.ev)), 60);
  });
}

function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }

export function render() {
  renderNav();
  if (state.page === 'feed') { if (!$('#feedRoot')) { $('#app').innerHTML = ''; } rerenderFeedShell(); loadEvents(); }
  else { $('#app').innerHTML = '<div class="page" id="pageRoot"></div>'; renderPage(state.page, $('#pageRoot'), state); }
}

async function init() {
  state.meta = await api('/api/meta');
  if (state.meta.demoMode) $('#demoBanner').classList.remove('hidden');
  if (!state.meta.aiAvailable) $('#aiBanner').classList.remove('hidden');
  state.sources = (await api('/api/sources')).sources.filter((s) => s.enabled).sort((a, b) => a.name.localeCompare(b.name, 'sv'));
  $('#themeBtn').onclick = () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); };
  $('#alertsBtn').onclick = toggleAlerts;
  $$('.iconbtn[data-page]').forEach((b) => b.onclick = () => { location.hash = `#/${b.dataset.page}`; });
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'Escape' && state.selected) selectEvent(null);
    if ((e.key === 'j' || e.key === 'k') && state.page === 'feed' && state.events.length) {
      const i = state.events.findIndex((x) => x.id === state.selected);
      const n = state.events[Math.max(0, Math.min(state.events.length - 1, i + (e.key === 'j' ? 1 : -1)))];
      if (n) { selectEvent(n.id); $(`.ev[data-id="${n.id}"]`)?.scrollIntoView({ block: 'nearest' }); }
    }
  });
  route(); connectStream(); loadAlerts();
  setInterval(() => { if (state.page === 'feed') renderFeed(); }, 60_000); // uppdatera relativa tider
}
init().catch((e) => { $('#app').innerHTML = `<div class="empty">Kunde inte starta: ${esc(e.message)}</div>`; });
