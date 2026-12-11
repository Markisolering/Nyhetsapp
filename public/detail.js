import { $, $$, esc, api, ago, clock, dateTime, pclass, plabel, QUADRANTS, TREND, RELATION, FLAGS, lineChart, safeUrl } from './util.js';
import { state } from './app.js';

const DIM_ORDER = ['newsValue', 'mediaImpact', 'velocity', 'swedishRelevance', 'developmentPotential', 'sourceReliability', 'urgency'];
const COLORS = { priority: '#1f5fbf', newsValue: '#e0661b', mediaImpact: '#8e44ad', outlets: '#1f5fbf', independent: '#2e7d32', articles: '#9aa3ad' };

export function renderDetail(el, d, { close, refresh }) {
  const meta = state.meta; const pc = pclass(d.priority); const tr = TREND[d.trend] || TREND.flat;
  const a = d.assessment || {};
  const artById = new Map(d.articles.map((x) => [x.id, x]));
  const refs = (ids) => (ids || []).map((id) => { const x = artById.get(id); return x ? `<a class="ref" href="${safeUrl(x.url)}" target="_blank" rel="noopener noreferrer" title="${esc(x.title)}">${esc(x.source)}</a>` : ''; }).join('');
  const status = { 'bekräftat': ['tag-ok', 'Bekräftat'], 'obekräftat': ['tag-warn', 'Obekräftat'], 'omstritt': ['tag-bad', 'Omstritt'] };
  const facts = a.key_facts || [];
  const confirmed = facts.filter((f) => f.status === 'bekräftat'), unconfirmed = facts.filter((f) => f.status !== 'bekräftat');
  const factList = (list) => `<ul class="facts">${list.map((f) => `<li>${esc(f.fact)} <span class="${status[f.status]?.[0] || ''}">${status[f.status]?.[1] || ''}</span>${refs(f.article_ids)}</li>`).join('')}</ul>`;
  const scores = d.scores || {};
  const mot = d.motivations || {};
  const first = d.articles[0];
  const m = d.metrics || {};

  const hist = d.history || [];
  const prioChart = lineChart([
    { name: 'Prioritet', color: COLORS.priority, points: hist.map((h) => ({ x: h.at, y: h.priority })) },
    { name: 'Nyhetsvärde', color: COLORS.newsValue, points: hist.map((h) => ({ x: h.at, y: h.scores.newsValue ?? 0 })) },
    { name: 'Mediegenomslag', color: COLORS.mediaImpact, points: hist.map((h) => ({ x: h.at, y: h.scores.mediaImpact ?? 0 })) },
  ], { yMax: 100 });
  const series = m.series || [];
  const mediaChart = lineChart([
    { name: 'Unika medier (kumulativt)', color: COLORS.outlets, points: series.map((s) => ({ x: s.t, y: s.outlets })) },
    { name: 'Artiklar', color: COLORS.articles, points: series.map((s) => ({ x: s.t, y: s.articles })) },
  ], { step: true });

  el.innerHTML = `
  <div class="detail-head">
    <div style="display:flex;gap:8px;align-items:center;justify-content:space-between">
      <div class="meta" style="margin:0">
        <span class="score bg-${pc}" style="width:auto;height:auto;padding:2px 8px;font-size:13px;flex-direction:row;gap:4px">${d.priority} <small style="margin:0">${plabel(d.priority)}</small></span>
        ${d.categories.map((c, i) => `<span class="chip ${i === 0 ? 'cat' : ''}">${esc(meta.categories[c]?.label || c)}${i === 0 && d.subcategory ? ' · ' + esc(d.subcategory) : ''}</span>`).join('')}
        ${QUADRANTS[d.quadrant] ? `<span class="chip q-${d.quadrant}">${esc(QUADRANTS[d.quadrant])}</span>` : ''}
        ${d.visibility === 'hidden' ? `<span class="chip" title="${esc(d.hidden_reason || '')}">Bortsorterad</span>` : ''}
        ${d.is_demo ? '<span class="chip">SIMULERAD</span>' : ''}
      </div>
      <button class="iconbtn" id="closeDetail" title="Stäng (Esc)">✕</button>
    </div>
    <h2>${esc(d.sv_title)}</h2>
    <div class="fbbtns" id="fb">${Object.entries(meta.statuses).filter(([k]) => k !== 'new').map(([k, v]) => `<button data-l="${k}" class="${d.editorial_status === k ? 'on' : ''}">${esc(v)}</button>`).join('')}</div>
  </div>
  <div class="detail-body">
    <section>
      <h4>Sammanfattning ${d.assessed_by ? `<span class="faint" style="text-transform:none;letter-spacing:0">– AI-genererad (${esc(d.assessed_by)}), ${ago(d.assessed_at)} sedan</span>` : '<span class="faint" style="text-transform:none;letter-spacing:0">– ingen AI-analys ännu, text från första källan</span>'}</h4>
      <div>${esc(d.summary || '–')}</div>
      ${d.short_motivation ? `<div class="callout" style="margin-top:6px"><b>Motivering:</b> ${esc(d.short_motivation)}</div>` : ''}
      ${d.visibility === 'hidden' ? `<div class="callout warn" style="margin-top:6px"><b>Bortsorterad:</b> ${esc(d.hidden_reason || '')}. Händelsen finns kvar och återkommer automatiskt om nyhetsvärdet eller genomslaget ökar.</div>` : ''}
    </section>
    ${a.whats_new ? `<section><h4>Nytt i senaste rapporteringen</h4><div class="callout">${esc(a.whats_new)}</div></section>` : ''}
    <section class="kv">
      <div><b>${d.outlet_count}</b><span>unika medier</span></div>
      <div><b>${d.independent_count}</b><span>självständiga redaktioner</span></div>
      <div><b>${d.origin_count}</b><span>ursprungliga källor</span></div>
      <div><b>${d.article_count}</b><span>artiklar</span></div>
      <div><b>${d.country_count}</b><span>länder ${d.countries.length ? '(' + esc(d.countries.join(', ')) + ')' : ''}</span></div>
      <div><b class="${tr[2]}">${tr[0]}</b><span>${esc(tr[1])}</span></div>
      <div><b>${ago(d.first_published_at)}</b><span>sedan första publicering</span></div>
      <div><b>${ago(d.last_significant_at)}</b><span>sedan betydelsefull uppdatering</span></div>
      ${m.minutesTo3Outlets != null ? `<div><b>${m.minutesTo3Outlets} min</b><span>till 3 medier</span></div>` : ''}
      ${(m.wireOrigins || []).length ? `<div><b style="font-size:13px">${esc(m.wireOrigins.join(', '))}</b><span>byrå/gemensam källtext</span></div>` : ''}
    </section>
    <section>
      <h4>Först rapporterat (enligt insamlade data)</h4>
      ${first ? `<div><a href="${safeUrl(first.url)}" target="_blank" rel="noopener noreferrer">${esc(first.source)}</a> – ${esc(first.title)} <span class="faint">(${dateTime(first.published_at || first.discovered_at)}, upptäckt ${clock(first.discovered_at)})</span></div>` : '–'}
    </section>
    <section>
      <h4>Nyhetsvärdering <span class="faint" style="text-transform:none;letter-spacing:0">– redaktionella bedömningar, inte statistiska sannolikheter</span></h4>
      <div class="bars">${DIM_ORDER.map((k) => `<span>${esc(meta.dimensions[k])}</span><div class="bar"><i style="width:${scores[k] ?? 0}%;background:var(--p-${pclass(scores[k] ?? 0)})"></i></div><span class="val">${scores[k] ?? '–'}</span>${motFor(k, mot, m, d)}`).join('')}</div>
      <div class="faint" style="margin-top:6px;font-size:11.5px">Färskhet ${scores.freshness ?? '–'} · inlärd justering från redaktionens återkoppling ${scores.adjustment ? (scores.adjustment > 0 ? '+' : '') + scores.adjustment : '0'} · initial prioritet ${d.initial_priority ?? '–'}, högsta ${d.max_priority ?? '–'}. Mediegenomslag och spridningshastighet beräknas statistiskt; källsäkerhet väger samman källornas tillförlitlighet, oberoende bekräftelser${a.scores ? ' och AI-bedömning' : ''}. Mediegenomslag är aldrig bevis för att uppgifter stämmer.</div>
    </section>
    ${facts.length ? `<section><h4>Viktigaste faktauppgifter</h4>${confirmed.length ? `<div class="tag-ok" style="margin:4px 0 2px">Bekräftat</div>${factList(confirmed)}` : ''}${unconfirmed.length ? `<div class="tag-warn" style="margin:6px 0 2px">Obekräftat eller omstritt</div>${factList(unconfirmed)}` : ''}
      <div class="faint" style="font-size:11px">Varje uppgift är kopplad till källartiklar. ${a.unsupported_facts_removed ? `${a.unsupported_facts_removed} uppgift(er) utan källstöd har filtrerats bort.` : ''}</div></section>` : ''}
    ${(a.contradictions || []).length ? `<section><h4>Motstridiga uppgifter</h4>${a.contradictions.map((c) => `<div style="margin-bottom:6px"><b>${esc(c.topic)}</b><ul class="facts">${c.claims.map((cl) => `<li>${esc(cl.claim)}${refs(cl.article_ids)}</li>`).join('')}</ul></div>`).join('')}</section>` : ''}
    <section><h4>Mediegenomslag över tid</h4>${mediaChart}</section>
    <section><h4>Nyhetsvärdets utveckling</h4>${prioChart}</section>
    <section><h4>Tidslinje</h4><ul class="timeline">${d.timeline.map((t) => `<li class="k-${esc(t.kind)}"><span class="t">${dateTime(t.at)}</span>${esc(t.text)}</li>`).join('') || '<li>–</li>'}</ul></section>
    <section><h4>Samtliga rapporterande medier (${d.articles.length} artiklar)</h4>
      <table class="arts"><thead><tr><th>Publ.</th><th>Upptäckt</th><th>Källa</th><th>Rubrik</th><th>Typ</th></tr></thead><tbody>
      ${d.articles.map((x) => `<tr><td class="t">${clock(x.published_at)}</td><td class="t" title="Fördröjning: ${x.published_at ? Math.round((x.discovered_at - x.published_at) / 1000) + ' s' : 'okänd'}">${clock(x.discovered_at)}</td><td>${esc(x.source)}<div class="faint">${esc(x.country)} · tillf. ${x.reliability}</div></td>
        <td><a href="${safeUrl(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a>${x.flags.filter((f) => f !== 'backfill').map((f) => ` <span class="chip">${esc(FLAGS[f] || f)}</span>`).join('')}</td>
        <td><span class="chip">${esc(RELATION[x.relation] || x.relation || '')}</span>${x.wire_origin ? `<div class="faint">${esc(x.wire_origin)}</div>` : ''}</td></tr>`).join('')}
      </tbody></table>
    </section>
    <section><h4>Redaktionell återkoppling</h4>
      ${d.feedback.length ? `<table class="arts">${d.feedback.map((f) => `<tr><td class="t">${dateTime(f.at)}</td><td>${esc(meta.statuses[f.label] || f.label)}${f.note ? ` – ${esc(f.note)}` : ''}</td><td>${f.reverted_at ? '<span class="faint">återställd</span>' : `<button class="btn small" data-revert="${f.id}">Återställ</button>`}</td></tr>`).join('')}</table>` : '<div class="faint">Ingen återkoppling ännu. Markeringarna används för att successivt anpassa värderingen.</div>'}
    </section>
    <section class="faint" style="font-size:11px">Händelse #${d.id} · första upptäckt ${dateTime(d.first_seen_at)}${d.reassess_reasons.length ? ` · väntar på omvärdering (${esc(d.reassess_reasons.join(', '))})` : ''}</section>
  </div>`;
  $('#closeDetail', el).onclick = close;
  $$('#fb button', el).forEach((b) => b.onclick = async () => {
    const note = ['undervalued', 'overvalued', 'irrelevant'].includes(b.dataset.l) ? prompt('Valfri kommentar (varför?):') : null;
    await api(`/api/events/${d.id}/feedback`, { method: 'POST', body: JSON.stringify({ label: b.dataset.l, note }) });
    refresh();
  });
  $$('[data-revert]', el).forEach((b) => b.onclick = async () => { await api(`/api/feedback/${b.dataset.revert}/revert`, { method: 'POST', body: '{}' }); refresh(); });
}

function motFor(k, mot, m, d) {
  let t = mot[k];
  if (!t && k === 'mediaImpact') t = `${d.outlet_count} medier, ${d.independent_count} oberoende, ${d.country_count} länder${m.categoryPercentile != null ? `, percentil ${Math.round(m.categoryPercentile)} inom kategorin` : ''}.`;
  if (!t && k === 'velocity') t = `${m.outletsLast30 ?? 0} nya medier senaste 30 min, ${m.outletsPrev60 ?? 0} under föregående timme.`;
  return t ? `<span class="mot">${esc(t)}</span>` : '';
}
