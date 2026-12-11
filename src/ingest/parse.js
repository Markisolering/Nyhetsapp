import { XMLParser } from 'fast-xml-parser';
import { stripHtml, parseDate, decodeEntities } from '../util/text.js';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  removeNSPrefix: false,
  processEntities: false,      // vi avkodar själva (skydd mot entity-expansion)
  htmlEntities: false,
  trimValues: true,
  isArray: (name) => ['item', 'entry', 'link', 'category', 'atom:link', 'outline'].includes(name),
});

const txt = (v) => {
  if (v == null) return '';
  if (Array.isArray(v)) return txt(v[0]);
  if (typeof v === 'object') return decodeEntities(v['#text'] ?? v['@href'] ?? '');
  return decodeEntities(String(v));
};

function atomLink(links, rel = 'alternate') {
  if (!links) return '';
  const arr = Array.isArray(links) ? links : [links];
  const l = arr.find((x) => typeof x === 'object' && (x['@rel'] || 'alternate') === rel && (!x['@type'] || /html/.test(x['@type']))) || arr.find((x) => typeof x === 'object' && (x['@rel'] || 'alternate') === rel);
  return l ? l['@href'] : (typeof arr[0] === 'string' ? arr[0] : '');
}

/**
 * Tolkar RSS 2.0, RSS 1.0 (RDF), Atom och JSON Feed.
 * Returnerar { title, hub, self, items: [{guid,url,title,summary,author,publishedAt,categories}] }
 */
export function parseFeed(body, contentType = '') {
  const trimmed = (body || '').trimStart();
  if (/json/.test(contentType) || trimmed.startsWith('{')) return parseJsonFeed(JSON.parse(trimmed));
  if (/<!ENTITY/i.test(trimmed.slice(0, 2000))) throw new Error('Flödet innehåller DTD-entiteter – avvisas av säkerhetsskäl');
  const doc = parser.parse(trimmed);
  if (doc.rss) {
    let ch = Array.isArray(doc.rss.channel) ? doc.rss.channel[0] : doc.rss.channel;
    if (!ch || typeof ch !== 'object') ch = {}; // tomt flöde är giltigt
    const links = ch['atom:link'] || [];
    return {
      title: txt(ch.title),
      hub: (links.find?.((l) => l['@rel'] === 'hub') || {})['@href'] || null,
      self: (links.find?.((l) => l['@rel'] === 'self') || {})['@href'] || null,
      items: (ch.item || []).map((it) => ({
        guid: txt(it.guid) || txt(it.link),
        url: txt(it.link) || (txt(it.guid).startsWith('http') ? txt(it.guid) : ''),
        title: stripHtml(txt(it.title)),
        summary: stripHtml(txt(it.description) || txt(it['content:encoded'])).slice(0, 2000),
        author: stripHtml(txt(it['dc:creator']) || txt(it.author)),
        publishedAt: parseDate(txt(it.pubDate) || txt(it['dc:date']) || txt(it['a10:updated'])),
        categories: (it.category || []).map(txt).filter(Boolean),
      })),
    };
  }
  if (doc.feed !== undefined) {
    const f = typeof doc.feed === 'object' ? doc.feed : {};
    const links = f.link || [];
    return {
      title: txt(f.title),
      hub: atomLink(links, 'hub') || null,
      self: atomLink(links, 'self') || null,
      items: (f.entry || []).map((e) => ({
        guid: txt(e.id) || atomLink(e.link),
        url: atomLink(e.link),
        title: stripHtml(txt(e.title)),
        summary: stripHtml(txt(e.summary) || txt(e.content)).slice(0, 2000),
        author: stripHtml(txt(e.author?.name ?? e.author)),
        publishedAt: parseDate(txt(e.published) || txt(e.updated)),
        categories: (e.category || []).map((c) => c['@term'] || txt(c)).filter(Boolean),
      })),
    };
  }
  const rdf = doc['rdf:RDF'];
  if (rdf) {
    return {
      title: txt(rdf.channel?.title),
      hub: null, self: null,
      items: (rdf.item || []).map((it) => ({
        guid: txt(it['@rdf:about']) || txt(it.link),
        url: txt(it.link),
        title: stripHtml(txt(it.title)),
        summary: stripHtml(txt(it.description)).slice(0, 2000),
        author: stripHtml(txt(it['dc:creator'])),
        publishedAt: parseDate(txt(it['dc:date'])),
        categories: [],
      })),
    };
  }
  throw new Error('Okänt flödesformat');
}

export function parseJsonFeed(j) {
  // JSON Feed 1.x eller generiskt nyhets-API (articles[] med title/url/publishedAt)
  const list = j.items || j.articles || j.results || j.data || [];
  return {
    title: j.title || '',
    hub: j.hubs?.[0]?.url || null,
    self: j.feed_url || null,
    items: list.map((it) => ({
      guid: String(it.id ?? it.url ?? it.link ?? ''),
      url: it.url || it.link || it.external_url || '',
      title: stripHtml(it.title || it.headline || ''),
      summary: stripHtml(it.summary || it.description || it.content_text || it.content_html || it.content || '').slice(0, 2000),
      author: stripHtml(it.author?.name || it.author || it.byline || ''),
      publishedAt: parseDate(it.date_published || it.publishedAt || it.published_at || it.pubDate || it.date),
      categories: it.tags || it.categories || [],
    })),
  };
}

export function parseOpml(xml) {
  const doc = parser.parse(xml);
  const out = [];
  const walk = (nodes, cat) => {
    for (const n of nodes || []) {
      const url = n['@xmlUrl'] || n['@xmlurl'];
      const label = n['@title'] || n['@text'] || '';
      if (url) out.push({ name: decodeEntities(label) || url, url, homepage: n['@htmlUrl'] || null, folder: cat || null, language: n['@language'] || null });
      if (n.outline) walk(n.outline, cat || decodeEntities(label));
    }
  };
  walk(doc.opml?.body?.outline, null);
  return out;
}

export function toOpml(sources) {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const lines = sources.map((s) => `    <outline type="rss" text="${esc(s.name)}" title="${esc(s.name)}" xmlUrl="${esc(s.url)}"${s.homepage ? ` htmlUrl="${esc(s.homepage)}"` : ''} language="${esc(s.language)}" />`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>Nyhetsradar – källor</title></head>\n  <body>\n${lines.join('\n')}\n  </body>\n</opml>\n`;
}
