import { $, $$, esc, api, ago, dateTime, lineChart, safeUrl } from './util.js';

export function renderPage(page, root, state) {
  const fn = { analys: analysisPage, kallor: sourcesPage, installningar: settingsPage, admin: adminPage }[page];
  fn(root, state).catch((e) => { root.innerHTML = `<div class="empty">Fel: ${esc(e.message)}</div>`; });
}

const HEALTH = { ok: 'OK', failing: 'Fel', broken: 'Trasig', stale: 'Inaktiv (inga nya artiklar)', pending: 'Väntar', inactive: 'Avstängd' };
const KINDS = { general: 'Allmänmedium', specialist: 'Specialist/bransch', wire: 'Nyhetsbyrå', official: 'Myndighet/officiell', local: 'Lokal/regional' };
const TYPES = { rss: 'RSS/Atom', json: 'JSON Feed / API', api: 'Licensierat API', html: 'Webbsida utan RSS' };
const evLink = (e) => `<a href="#/alla/${e.id}">${esc(e.sv_title)}</a>`;

// ---------------- Källor ----------------
async function sourcesPage(root, state) {
  const { sources } = await api('/api/sources');
  const cats = state.meta.categories;
  let filter = { q: '', health: '', cat: '' };
  const draw = () => {
    const list = sources.filter((s) => (!filter.q || `${s.name} ${s.url}`.toLowerCase().includes(filter.q.toLowerCase())) && (!filter.health || s.health === filter.health) && (!filter.cat || s.categories.includes(filter.cat)));
    const counts = {}; for (const s of sources) counts[s.health] = (counts[s.health] || 0) + 1;
    root.innerHTML = `<h2>Källhantering</h2>
    <div class="cards">${Object.entries(HEALTH).map(([k, v]) => `<div class="card"><b class="h-${k}">${counts[k] || 0}</b><span>${v}</span></div>`).join('')}<div class="card"><b>${sources.length}</b><span>källor totalt</span></div></div>
    <div class="filters" style="margin:10px 0;border:1px solid var(--line);border-radius:6px">
      <input type="search" id="sq" placeholder="Sök källa…" value="${esc(filter.q)}">
      <select id="sh"><option value="">Alla statusar</option>${Object.entries(HEALTH).map(([k, v]) => `<option value="${k}" ${filter.health === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
      <select id="sc"><option value="">Alla kategorier</option>${Object.entries(cats).map(([k, v]) => `<option value="${k}" ${filter.cat === k ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select>
      <span class="spacer"></span>
      <button class="btn primary" id="addSrc">+ Lägg till källa</button>
      <label class="btn" style="display:inline-flex;align-items:center">Importera OPML<input type="file" id="opml" accept=".opml,.xml,text/xml" hidden></label>
      <a class="btn" href="/api/sources/export-opml" style="display:inline-flex;align-items:center">Exportera OPML</a>
    </div>
    <div id="srcForm"></div>
    <div class="box" style="padding:0;overflow:auto;max-height:70vh"><table class="tbl"><thead><tr>
      <th>Status</th><th>Namn</th><th>Kategorier</th><th>Land/språk</th><th class="num" title="Prioritet: 1 = prioriterad (1–2 min), 2 = normal (2–5 min), 3 = låg (5–10 min)">Prio</th><th class="num">Intervall</th>
      <th class="num" title="Journalistisk tillförlitlighet">Tillf.</th><th class="num" title="Betydelse som indikator på allmänintresse">Betyd.</th><th>Typ</th><th>Senast uppdaterad</th><th>Senaste artikel</th><th class="num">24 h</th><th></th></tr></thead><tbody>
      ${list.map((s) => `<tr>
        <td><span class="health h-${s.health}" title="${esc(s.last_error || '')}">${HEALTH[s.health]}</span>${s.last_error ? `<div class="faint mono" style="max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(s.last_error)}">${esc(s.last_error)}</div>` : ''}</td>
        <td><b>${esc(s.name)}</b><div class="faint mono" style="max-width:260px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(s.url)}">${esc(s.url)}</div></td>
        <td>${s.categories.map((c) => `<span class="chip">${esc(cats[c]?.label || c)}</span>`).join(' ')}</td>
        <td>${esc(s.country)} / ${esc(s.language)}</td>
        <td class="num">${s.priority}</td><td class="num">${s.interval_sec ? s.interval_sec + ' s' : '–'}</td>
        <td class="num">${s.reliability}</td><td class="num">${s.importance}</td>
        <td>${esc(KINDS[s.source_kind] || s.source_kind)}<div class="faint">${esc(TYPES[s.type] || s.type)}${s.websub_hub ? ' · push' : ''}</div></td>
        <td>${s.last_success_at ? ago(s.last_success_at) + ' sedan' : '–'}</td>
        <td>${s.last_new_item_at ? ago(s.last_new_item_at) + ' sedan' : '–'}</td>
        <td class="num">${s.items_24h}</td>
        <td style="white-space:nowrap"><button class="btn small" data-edit="${s.id}">Redigera</button> <button class="btn small" data-toggle="${s.id}">${s.enabled ? 'Inaktivera' : 'Aktivera'}</button> <button class="btn small" data-fetch="${s.id}" title="Hämta nu">↻</button></td>
      </tr>`).join('')}
    </tbody></table></div>`;
    $('#sq').oninput = (e) => { filter.q = e.target.value; const pos = e.target.selectionStart; draw(); const i = $('#sq'); i.focus(); i.setSelectionRange(pos, pos); };
    $('#sh').onchange = (e) => { filter.health = e.target.value; draw(); };
    $('#sc').onchange = (e) => { filter.cat = e.target.value; draw(); };
    $('#addSrc').onclick = () => sourceForm(null);
    $('#opml').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const cat = prompt('Tilldela importerade källor kategori(er), kommaseparerat (inrikes, utrikes, ekonomi, kultur, sport):', 'inrikes') || '';
      const r = await api(`/api/sources/import-opml?defaults=${encodeURIComponent(JSON.stringify({ categories: cat.split(',').map((x) => x.trim()) }))}`, { method: 'POST', body: await f.text(), raw: true, headers: { 'Content-Type': 'text/plain' } });
      alert(`Importerade ${r.created} källor (${r.skipped} fanns redan eller var ogiltiga).`); sourcesPage(root, state);
    };
    $$('[data-edit]').forEach((b) => b.onclick = () => sourceForm(sources.find((s) => s.id === Number(b.dataset.edit))));
    $$('[data-toggle]').forEach((b) => b.onclick = async () => { const s = sources.find((x) => x.id === Number(b.dataset.toggle)); await api(`/api/sources/${s.id}`, { method: 'PUT', body: JSON.stringify({ enabled: !s.enabled }) }); sourcesPage(root, state); });
    $$('[data-fetch]').forEach((b) => b.onclick = async () => { b.textContent = '…'; const r = await api(`/api/sources/${b.dataset.fetch}/fetch`, { method: 'POST', body: '{}' }); alert(r.ok ? `OK: ${r.items} poster i flödet, ${r.created} nya` : `Fel: ${r.error}`); sourcesPage(root, state); });
  };
  const sourceForm = (s) => {
    const v = s || { name: '', url: '', type: 'rss', country: 'SE', language: 'sv', categories: [], priority: 2, reliability: 70, importance: 50, source_kind: 'general', enabled: 1, media_group: '', interval_sec: '', notes: '', config: {} };
    $('#srcForm').innerHTML = `<div class="box" style="margin-bottom:10px"><h3 style="margin-top:0">${s ? 'Redigera källa' : 'Ny källa'}</h3><form class="form" id="sf">
      <label>Namn</label><input name="name" required value="${esc(v.name)}">
      <label>URL</label><input name="url" required type="url" value="${esc(v.url)}">
      <label>Insamlingsmetod</label><select name="type">${Object.entries(TYPES).map(([k, l]) => `<option value="${k}" ${v.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label>Kategorier</label><div>${Object.entries(cats).map(([k, c]) => `<label style="margin-right:10px"><input type="checkbox" name="cat" value="${k}" ${v.categories.includes(k) ? 'checked' : ''}> ${esc(c.label)}</label>`).join('')}</div>
      <label>Land (ISO)</label><input name="country" maxlength="3" value="${esc(v.country)}">
      <label>Språk</label><input name="language" maxlength="5" value="${esc(v.language)}">
      <label>Källtyp</label><select name="source_kind">${Object.entries(KINDS).map(([k, l]) => `<option value="${k}" ${v.source_kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label>Redaktion/koncern</label><input name="media_group" placeholder="Används för att räkna självständiga redaktioner" value="${esc(v.media_group || '')}">
      <label>Prioritet</label><select name="priority">${[[1, '1 – Prioriterad (1–2 min)'], [2, '2 – Normal (2–5 min)'], [3, '3 – Låg (5–10 min)']].map(([k, l]) => `<option value="${k}" ${Number(v.priority) === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <label>Eget intervall (s)</label><input name="interval_sec" type="number" min="30" placeholder="Standard enligt prioritet – respektera källans villkor" value="${esc(v.interval_sec || '')}">
      <label>Tillförlitlighet</label><div><input name="reliability" type="range" min="0" max="100" value="${v.reliability}" oninput="this.nextElementSibling.textContent=this.value"> <span>${v.reliability}</span> <span class="faint">journalistisk tillförlitlighet – påverkar källsäkerhet</span></div>
      <label>Betydelse</label><div><input name="importance" type="range" min="0" max="100" value="${v.importance}" oninput="this.nextElementSibling.textContent=this.value"> <span>${v.importance}</span> <span class="faint">vikt som indikator på allmänintresse – påverkar mediegenomslag</span></div>
      <label>Konfiguration (JSON)</label><textarea name="config" rows="2" class="mono" placeholder='HTML: {"linkPattern":"/nyheter/"} · API: {"authEnv":"TT_API_KEY"}'>${esc(JSON.stringify(v.config || {}))}</textarea>
      <label>Anteckningar</label><input name="notes" value="${esc(v.notes || '')}">
      <label>Aktiv</label><input type="checkbox" name="enabled" ${v.enabled ? 'checked' : ''} style="width:auto">
      <div class="full" style="display:flex;gap:6px"><button class="btn primary">Spara</button><button type="button" class="btn" id="cancelSf">Avbryt</button>${s ? `<span class="spacer"></span><button type="button" class="btn danger" id="delSf">Ta bort källa</button>` : ''}</div>
    </form></div>`;
    $('#cancelSf').onclick = () => { $('#srcForm').innerHTML = ''; };
    if (s) $('#delSf').onclick = async () => { if (!confirm(`Ta bort ${s.name}? Insamlade artiklar från källan tas också bort.`)) return; await api(`/api/sources/${s.id}`, { method: 'DELETE' }); sourcesPage(root, state); };
    $('#sf').onsubmit = async (e) => {
      e.preventDefault(); const fd = new FormData(e.target);
      let config = {}; try { config = JSON.parse(fd.get('config') || '{}'); } catch { return alert('Konfigurationen är inte giltig JSON'); }
      const body = { name: fd.get('name'), url: fd.get('url'), type: fd.get('type'), categories: fd.getAll('cat'), country: fd.get('country'), language: fd.get('language'), source_kind: fd.get('source_kind'), media_group: fd.get('media_group') || null, priority: Number(fd.get('priority')), interval_sec: fd.get('interval_sec') ? Number(fd.get('interval_sec')) : null, reliability: Number(fd.get('reliability')), importance: Number(fd.get('importance')), config, notes: fd.get('notes'), enabled: fd.get('enabled') === 'on' };
      try { if (s) await api(`/api/sources/${s.id}`, { method: 'PUT', body: JSON.stringify(body) }); else await api('/api/sources', { method: 'POST', body: JSON.stringify(body) }); sourcesPage(root, state); } catch (err) { alert(err.message); }
    };
    $('#srcForm').scrollIntoView({ behavior: 'smooth' });
  };
  draw();
}

// ---------------- Inställningar: vikter och varningar ----------------
async function settingsPage(root, state) {
  const [{ settings, defaults }, fb] = await Promise.all([api('/api/categories'), api('/api/feedback')]);
  const cats = state.meta.categories; const dims = state.meta.dimensions;
  let cur = Object.keys(cats)[0];
  const ALERTS = state.meta.alertTypes;
  const FIELDS = { minPriority: 'Min prioritet', minUrgency: 'Min brådska', maxAgeMin: 'Max ålder (min)', minVelocity: 'Min spridningshastighet', minMediaImpact: 'Min mediegenomslag', minNewsValue: 'Min nyhetsvärde', maxMediaImpact: 'Max mediegenomslag' };
  const draw = () => {
    const s = settings[cur];
    root.innerHTML = `<h2>Viktning, bortsortering och varningströsklar</h2>
      <div class="tabs2">${Object.entries(cats).map(([k, v]) => `<button class="btn ${k === cur ? 'primary' : ''}" data-cat="${k}">${esc(v.label)}</button>`).join('')}</div>
      <div class="grid2">
        <div class="box"><h3 style="margin-top:0">Viktning av faktorer – ${esc(cats[cur].label)}</h3>
          <div class="weights">${Object.keys(dims).map((k) => `<span>${esc(dims[k])}</span><input type="range" min="0" max="60" data-w="${k}" value="${Math.round(s.weights[k] * 100)}"><span class="mono" id="wv-${k}">${Math.round(s.weights[k] * 100)}</span>`).join('')}</div>
          <p class="faint">Vikterna normaliseras automatiskt till 100 %. Standard: ${Object.entries(defaults[cur]).map(([k, v]) => `${esc(dims[k])} ${Math.round(v * 100)}`).join(', ')}.</p>
          <div class="form"><label>Bortsorteringsgräns</label><div><input type="number" id="hideTh" min="0" max="100" value="${s.hideThreshold}" style="width:70px"> <span class="faint">Händelser under gränsen döljs från huvudflödet (raderas aldrig).</span></div></div>
        </div>
        <div class="box"><h3 style="margin-top:0">Varningar – ${esc(cats[cur].label)}</h3>
          ${Object.entries(s.alertThresholds).map(([type, cfg]) => `<div style="margin-bottom:8px"><label><input type="checkbox" data-at="${type}" data-k="enabled" ${cfg.enabled ? 'checked' : ''}> <b>${esc(ALERTS[type])}</b></label>
            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-left:22px">${Object.entries(cfg).filter(([k]) => k !== 'enabled').map(([k, v]) => `<label class="faint">${esc(FIELDS[k] || k)} <input type="number" style="width:60px" data-at="${type}" data-k="${k}" value="${v}"></label>`).join('')}</div></div>`).join('')}
          <p class="faint">Upprepade varningar om samma händelse skickas bara vid betydelsefull förändring (t.ex. +10 i prioritet eller nya uppgifter).</p>
        </div>
      </div>
      <div style="margin:10px 0"><button class="btn primary" id="saveCat">Spara ${esc(cats[cur].label)}</button> <button class="btn" id="resetCat">Återställ standardvikter</button></div>
      <div class="grid2">
        <div class="box"><h3 style="margin-top:0">Inlärda justeringar från redaktionell återkoppling</h3>
          ${fb.adjustments.length ? `<table class="tbl"><tr><th>Omfång</th><th>Nyckel</th><th class="num">Justering</th><th class="num">Markeringar</th></tr>${fb.adjustments.map((a) => `<tr><td>${esc(a.scope)}</td><td>${esc(a.scope === 'source' ? (state.sources.find((s) => String(s.id) === a.key)?.name || a.key) : a.key)}</td><td class="num">${a.adjustment > 0 ? '+' : ''}${a.adjustment}</td><td class="num">${a.n}</td></tr>`).join('')}</table>` : '<p class="faint">Inga justeringar ännu.</p>'}
          <p class="faint">Justeringen (max ±15 prioritetspoäng) beräknas från markeringar som Undervärderad/Övervärderad/Irrelevant/Relevant/Publicerad, med krympning mot noll vid få markeringar. AI:n får även en sammanfattning som vägledning.</p></div>
        <div class="box"><h3 style="margin-top:0">Senaste återkoppling</h3><div style="max-height:360px;overflow:auto"><table class="tbl"><tr><th>Tid</th><th>Händelse</th><th>Markering</th><th></th></tr>
          ${fb.feedback.map((f) => `<tr><td>${dateTime(f.at)}</td><td>${evLink({ id: f.event_id, sv_title: f.sv_title })}</td><td>${esc(state.meta.statuses[f.label])}${f.note ? `<div class="faint">${esc(f.note)}</div>` : ''}</td><td>${f.reverted_at ? '<span class="faint">återställd</span>' : `<button class="btn small" data-rv="${f.id}">Återställ</button>`}</td></tr>`).join('')}</table></div></div>
      </div>`;
    $$('[data-cat]').forEach((b) => b.onclick = () => { cur = b.dataset.cat; draw(); });
    $$('[data-w]').forEach((i) => i.oninput = () => { $(`#wv-${i.dataset.w}`).textContent = i.value; });
    $$('[data-rv]').forEach((b) => b.onclick = async () => { await api(`/api/feedback/${b.dataset.rv}/revert`, { method: 'POST', body: '{}' }); settingsPage(root, state); });
    $('#resetCat').onclick = () => { settings[cur].weights = { ...defaults[cur] }; draw(); };
    $('#saveCat').onclick = async () => {
      const weights = Object.fromEntries($$('[data-w]').map((i) => [i.dataset.w, Number(i.value) / 100]));
      const alertThresholds = JSON.parse(JSON.stringify(settings[cur].alertThresholds));
      for (const i of $$('[data-at]')) alertThresholds[i.dataset.at][i.dataset.k] = i.type === 'checkbox' ? i.checked : Number(i.value);
      await api(`/api/categories/${cur}`, { method: 'PUT', body: JSON.stringify({ weights, alertThresholds, hideThreshold: Number($('#hideTh').value) }) });
      const r = await api('/api/categories'); Object.assign(settings, r.settings); draw();
    };
  };
  draw();
}

// ---------------- Analys av missade nyheter ----------------
async function analysisPage(root, state, range = { preset: 'day' }) {
  const q = new URLSearchParams(range);
  const r = await api(`/api/analysis/report?${q}`);
  const evTable = (list, extra = []) => list.length ? `<table class="tbl"><tr><th>Händelse</th><th class="num">Init.</th><th class="num">Max</th><th class="num">Medier</th><th>Först</th>${extra.map((x) => `<th class="num">${x[0]}</th>`).join('')}</tr>${list.map((e) => `<tr><td>${evLink(e)}<div class="faint">${esc(state.meta.categories[e.category]?.label || '')} · ${dateTime(e.first_seen_at)}</div></td><td class="num">${e.initial_priority ?? '–'}</td><td class="num">${e.max_priority ?? '–'}</td><td class="num">${e.outlet_count}</td><td>${esc(e.first_source || '–')}</td>${extra.map((x) => `<td class="num">${esc(e[x[1]])}</td>`).join('')}</tr>`).join('')}</table>` : '<p class="faint">Inga.</p>';
  const lat = r.latency;
  root.innerHTML = `<h2>Analys av missade nyheter</h2>
    <div class="filters" style="border:1px solid var(--line);border-radius:6px;margin-bottom:10px">
      <span class="seg">${[['shift', 'Arbetspass'], ['day', 'Dygn'], ['week', 'Vecka']].map(([k, l]) => `<button data-p="${k}" class="${range.preset === k ? 'on' : ''}">${l}</button>`).join('')}</span>
      <label>Från <input type="datetime-local" id="from"></label><label>Till <input type="datetime-local" id="to"></label><button class="btn" id="custom">Visa intervall</button>
      <span class="spacer"></span><button class="btn" id="dl">Ladda ned rapport (JSON)</button><button class="btn" onclick="window.print()">Skriv ut</button>
    </div>
    <p class="muted">${esc(r.range.label)}: ${dateTime(r.range.from)} – ${dateTime(r.range.to)}</p>
    <div class="cards">
      <div class="card"><b>${r.totals.articles}</b><span>insamlade artiklar</span></div><div class="card"><b>${r.totals.duplicates || 0}</b><span>exakta dubbletter</span></div>
      <div class="card"><b>${r.totals.events}</b><span>händelser</span></div><div class="card"><b>${r.totals.important}</b><span>viktiga händelser</span></div>
      <div class="card"><b>${r.totals.hidden}</b><span>bortsorterade</span></div><div class="card"><b>${r.unnoticed.length}</b><span>viktiga ej uppmärksammade</span></div>
    </div>
    <h3>Fördröjning från publicering till upptäckt</h3>
    <div class="cards">${Object.values(lat).map((l) => `<div class="card"><b>${l.p50 != null ? Math.round(l.p50) + ' s' : '–'}</b><span>${esc(l.label)}: median (p90 ${l.p90 != null ? Math.round(l.p90) + ' s' : '–'}), ${l.withinTarget ?? '–'} % inom mål ${l.targetSec / 60} min, n=${l.n}</span></div>`).join('')}</div>
    <div class="grid2" style="margin-top:12px">
      <div class="box"><h3 style="margin-top:0">Viktiga nyheter som inte uppmärksammades</h3>${evTable(r.unnoticed)}</div>
      <div class="box"><h3 style="margin-top:0">Initialt för låga poäng</h3>${evTable(r.initiallyLow)}</div>
      <div class="box"><h3 style="margin-top:0">Avfärdade/bortsorterade som senare fick stort genomslag</h3>${evTable(r.dismissedThenBig)}</div>
      <div class="box"><h3 style="margin-top:0">Upptäckta för sent (&gt;10 min efter publicering)</h3>${evTable(r.detectedLate, [['Min', 'lagMin']])}</div>
      <div class="box"><h3 style="margin-top:0">Ämnesområden med låg träffsäkerhet</h3>${r.lowAccuracy.length ? `<table class="tbl"><tr><th>Ämne</th><th class="num">Markeringar</th><th class="num">Undervärd.</th><th class="num">Övervärd.</th><th class="num">Fel %</th></tr>${r.lowAccuracy.map((a) => `<tr><td>${esc(a.topic)}</td><td class="num">${a.total}</td><td class="num">${a.under}</td><td class="num">${a.over}</td><td class="num">${a.errorRate}</td></tr>`).join('')}</table>` : '<p class="faint">Kräver redaktionell återkoppling.</p>'}</div>
      <div class="box"><h3 style="margin-top:0">Källor som oftast är först med viktiga nyheter</h3>${r.firstSources.length ? `<table class="tbl">${r.firstSources.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${s.n}</td></tr>`).join('')}</table>` : '<p class="faint">Inga ännu.</p>'}</div>
      <div class="box"><h3 style="margin-top:0">Källor med mest irrelevant material</h3>${r.noisySources.length ? `<table class="tbl"><tr><th>Källa</th><th class="num">Artiklar</th><th class="num">Irrelevant/dubblett</th><th class="num">Andel</th></tr>${r.noisySources.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${s.total}</td><td class="num">${s.noise}</td><td class="num">${s.share} %</td></tr>`).join('')}</table>` : '<p class="faint">För lite data.</p>'}</div>
      <div class="box"><h3 style="margin-top:0">Jämförelse med redaktionens publiceringar</h3>${r.ownComparison ? `<p>${r.ownComparison.published} egna publiceringar, ${r.ownComparison.matched} matchade mot händelser. Mediantid från första publicering i omvärlden till egen publicering: ${r.ownComparison.medianLagMin != null ? Math.round(r.ownComparison.medianLagMin) + ' min' : '–'}.</p><h4>Viktiga händelser utan egen publicering</h4>${evTable(r.ownComparison.notPublished)}` : '<p class="faint">Ange OWN_PUBLISHED_FEED (RSS med redaktionens publicerade nyheter) på servern för att aktivera jämförelsen.</p>'}</div>
    </div>`;
  $$('[data-p]').forEach((b) => b.onclick = () => analysisPage(root, state, { preset: b.dataset.p }));
  $('#custom').onclick = () => { const f = $('#from').value, t = $('#to').value; if (f && t) analysisPage(root, state, { from: Date.parse(f), to: Date.parse(t) }); };
  $('#dl').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })); a.download = `nyhetsradar-rapport-${new Date().toISOString().slice(0, 16)}.json`; a.click(); };
}

// ---------------- Drift: AI-användning, kostnad, insamling ----------------
async function adminPage(root, state) {
  const [s, { logs }] = await Promise.all([api('/api/admin/stats'), api('/api/admin/logs?level=info')]);
  const usd = (v) => `$${(v || 0).toFixed(v < 1 ? 4 : 2)}`;
  root.innerHTML = `<h2>Drift och kostnad</h2>
    <div class="cards">
      <div class="card"><b>${s.config.aiAvailable ? 'Aktivt' : 'Av'}</b><span>AI-lager (${esc(s.config.triageModel)} / ${esc(s.config.deepModel)})</span></div>
      <div class="card"><b>${usd(s.ai.cost24h)}</b><span>beräknad AI-kostnad 24 h</span></div>
      <div class="card"><b>${s.ai.calls24h}</b><span>AI-anrop 24 h</span></div>
      <div class="card"><b>${s.articles.lastHour}</b><span>artiklar senaste timmen</span></div>
      <div class="card"><b>${s.articles.last24h}</b><span>artiklar 24 h (${s.articles.duplicates24h} dubbletter)</span></div>
      <div class="card"><b>${s.events.active}</b><span>aktiva händelser i index</span></div>
      <div class="card"><b>${(s.queue.new || 0) + (s.queue.triaged || 0)}</b><span>i bearbetningskö</span></div>
      <div class="card"><b>${s.worker.lastCycleMs} ms</b><span>senaste pipelinecykel</span></div>
      <div class="card"><b>${s.sources.enabled}/${s.sources.total}</b><span>aktiva källor (${s.sources.health.broken || 0} trasiga)</span></div>
      <div class="card"><b>${s.fetchesLastHour.n || 0}</b><span>hämtningar senaste timmen (${s.fetchesLastHour.n ? Math.round((s.fetchesLastHour.ok / s.fetchesLastHour.n) * 100) : 0} % OK)</span></div>
    </div>
    <div class="grid2" style="margin-top:12px">
      <div class="box"><h3 style="margin-top:0">Insamlade artiklar per timme</h3>${lineChart([{ name: 'Artiklar', color: '#1f5fbf', points: s.articles.series.map((p) => ({ x: p.t, y: p.n })) }], { step: true })}</div>
      <div class="box"><h3 style="margin-top:0">AI-kostnad per timme (USD)</h3>${lineChart([{ name: 'Kostnad', color: '#e0661b', points: s.ai.costSeries.map((p) => ({ x: p.t, y: Number(p.cost.toFixed(4)) })) }], { step: true })}</div>
      <div class="box"><h3 style="margin-top:0">AI-användning 24 h per modell och steg</h3>${s.ai.byModel.length ? `<table class="tbl"><tr><th>Modell</th><th>Steg</th><th class="num">Anrop</th><th class="num">Poster</th><th class="num">In-tokens</th><th class="num">Ut-tokens</th><th class="num">Cache</th><th class="num">Kostnad</th><th class="num">Fel</th></tr>${s.ai.byModel.map((r) => `<tr><td class="mono">${esc(r.model)}</td><td>${esc({ triage: 'Kategorisering', cluster: 'Gruppering', assess: 'Fördjupad värdering' }[r.purpose] || r.purpose)}</td><td class="num">${r.calls}</td><td class="num">${r.items}</td><td class="num">${r.input_tokens}</td><td class="num">${r.output_tokens}</td><td class="num">${r.cache_read}</td><td class="num">${usd(r.cost)}</td><td class="num">${r.errors}</td></tr>`).join('')}</table>` : '<p class="faint">Inga AI-anrop.</p>'}
        <p class="faint">Kostnadssteg: 1) regler + exakta dubbletter (gratis) · 2) billig modell i batchar, byråtext-kopior återanvänder analysen · 3) djupanalys endast för nya/betydelsefulla händelser (tak ${s.config.deepMaxPerHour}/h) · 4) statistik för genomslag (gratis) · 5) ny djupanalys vid betydelsefulla förändringar.</p></div>
      <div class="box"><h3 style="margin-top:0">Kategorisering 24 h</h3><table class="tbl">${s.articles.triageBy.map((t) => `<tr><td>${esc({ ai: 'AI (billig modell)', rules: 'Regelbaserad' }[t.by] || t.by)}</td><td class="num">${t.n}</td></tr>`).join('')}</table>
        <h3>Fördröjning 24 h</h3><table class="tbl"><tr><th>Nivå</th><th class="num">Median</th><th class="num">p90</th><th class="num">Inom mål</th><th class="num">n</th></tr>${Object.values(s.latency).map((l) => `<tr><td>${esc(l.label)}</td><td class="num">${l.p50 != null ? Math.round(l.p50) + ' s' : '–'}</td><td class="num">${l.p90 != null ? Math.round(l.p90) + ' s' : '–'}</td><td class="num">${l.withinTarget ?? '–'} %</td><td class="num">${l.n}</td></tr>`).join('')}</table>
        <h3>Pipeline</h3><p class="mono">${esc(JSON.stringify({ ...s.worker, scheduler: s.scheduler }))}</p></div>
    </div>
    <div class="box" style="margin-top:12px"><h3 style="margin-top:0">Logg</h3><div style="max-height:320px;overflow:auto"><table class="tbl">${logs.map((l) => `<tr><td class="mono">${esc(l.t.slice(11, 19))}</td><td class="${l.level === 'error' ? 'tag-bad' : l.level === 'warn' ? 'tag-warn' : ''}">${esc(l.level)}</td><td>${esc(l.msg)}</td><td class="mono faint">${esc(JSON.stringify(Object.fromEntries(Object.entries(l).filter(([k]) => !['t', 'level', 'msg'].includes(k)))))}</td></tr>`).join('')}</table></div></div>`;
}
