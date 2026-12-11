import crypto from 'node:crypto';

const SV_STOP = new Set('och i att det som en på är av för med till den har de inte om ett han var jag sig från vi så kan man när år säger hon under också efter eller nu sin där vid mot ska skulle kommer ut får finns vara då sedan hade alla andra mycket än här detta dessa blir blev bli enligt två tre nya ny nytt efter inför över mellan utan vill även samt hur vad varför vilket vilka vem dig mig oss dem deras hans hennes dess sitt sina min mitt mina din ditt dina våra vår vårt era er ert inga ingen inget några någon något många fler flera mer mest bara redan igen ännu just sedan idag igår imorgon dag dagar veckan'.split(' '));
const EN_STOP = new Set('the a an and or of to in on for with at by from as is are was were be been being it its this that these those he she they we you i his her their our your not no but if then than so such into over after before about against between during while says said say will would can could may might has have had do does did up out new more most also just only other some any all one two three us news'.split(' '));
export const STOPWORDS = new Set([...SV_STOP, ...EN_STOP]);

export function decodeEntities(s) {
  if (!s) return '';
  return String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
    .replace(/&hellip;/g, '…').replace(/&laquo;/g, '«').replace(/&raquo;/g, '»');
}

export function stripHtml(s) {
  if (!s) return '';
  return decodeEntities(String(s).replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ').trim();
}

export function normalize(s) {
  return (s || '').toLowerCase().normalize('NFKC').replace(/[“”„"«»'’`´]/g, '').replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
}

export const foldDiacritics = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/æ/g, 'ae');

export function tokenize(s) {
  return normalize(s).split(' ').filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

// Kanonisk URL: ta bort spårningsparametrar, fragment, avslutande snedstreck
const TRACKING = /^(utm_|fbclid|gclid|mc_|ref$|ref_|cmpid|xtor|at_medium|at_campaign|rss|partner|ns_)/i;
export function canonicalUrl(u) {
  try {
    const url = new URL(u);
    url.hash = '';
    for (const k of [...url.searchParams.keys()]) if (TRACKING.test(k)) url.searchParams.delete(k);
    url.hostname = url.hostname.replace(/^www\./, '').replace(/^amp\./, '');
    url.protocol = 'https:';
    let p = url.pathname.replace(/\/amp\/?$/, '/').replace(/\/+$/, '');
    url.pathname = p || '/';
    return url.toString();
  } catch { return (u || '').trim(); }
}

export const sha1 = (s) => crypto.createHash('sha1').update(s || '').digest('hex');

export function titleKey(title) { return tokenize(title).slice(0, 12).sort().join(' '); }

// MinHash-signatur av ord-shinglar (3-gram) – för att känna igen återpublicerad byråtext
const MH_N = 48;
const MH_SEEDS = Array.from({ length: MH_N }, (_, i) => (0x9e3779b1 * (i + 1)) >>> 0);
function fnv1a(str, seed) {
  let h = (0x811c9dc5 ^ seed) >>> 0;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
export function minhash(text) {
  const words = normalize(text).split(' ').filter(Boolean);
  if (words.length < 4) return null;
  const sh = new Set();
  for (let i = 0; i + 2 < words.length; i++) sh.add(words[i] + ' ' + words[i + 1] + ' ' + words[i + 2]);
  const sig = new Array(MH_N).fill(0xffffffff);
  for (const s of sh) for (let k = 0; k < MH_N; k++) { const h = fnv1a(s, MH_SEEDS[k]); if (h < sig[k]) sig[k] = h; }
  return sig;
}
export function minhashSim(a, b) {
  if (!a || !b) return 0;
  let eq = 0; for (let i = 0; i < a.length; i++) if (a[i] === b[i]) eq++;
  return eq / a.length;
}

export function jaccard(a, b) {
  const A = a instanceof Set ? a : new Set(a); const B = b instanceof Set ? b : new Set(b);
  if (!A.size || !B.size) return 0;
  let i = 0; for (const x of A) if (B.has(x)) i++;
  return i / (A.size + B.size - i);
}

// Enkel språkidentifiering för vanliga språk i flödena
const LANG_HINTS = {
  sv: /\b(och|att|det|som|för|med|inte|på|är|av|efter|säger|till|från)\b/g,
  en: /\b(the|and|of|to|in|is|for|with|that|on|after|says|from)\b/g,
  no: /\b(og|ikke|på|er|av|etter|sier|til|fra|det|som|med|har|blir)\b/g,
  da: /\b(og|ikke|på|er|af|efter|siger|til|fra|det|som|med|har|bliver)\b/g,
  de: /\b(und|der|die|das|nicht|mit|für|ist|von|auf|nach|sagt)\b/g,
  fr: /\b(le|la|les|et|des|du|pour|avec|est|dans|sur|une)\b/g,
  fi: /\b(ja|on|ei|että|oli|kun|mutta|myös|joka|hän)\b/g,
  es: /\b(el|la|los|las|y|de|que|en|por|con|para|una)\b/g,
};
export function detectLang(text, fallback = 'sv') {
  const t = ` ${(text || '').toLowerCase()} `;
  let best = fallback, bestN = 0;
  for (const [l, re] of Object.entries(LANG_HINTS)) { const n = (t.match(re) || []).length; if (n > bestN) { bestN = n; best = l; } }
  if (bestN < 2) return fallback;
  if (best === 'no' || best === 'da' || best === 'sv') {
    if (/[äö]/.test(t)) return 'sv'; if (/[øæ]/.test(t)) return /\bikke\b/.test(t) && /\bblir\b|\bsier\b/.test(t) ? 'no' : (/\bsiger\b|\baf\b/.test(t) ? 'da' : 'no');
  }
  return best;
}

// Heuristisk entitetsutvinning (versala ordsekvenser) – kompletteras av AI-triage
const NOT_ENTITY = new Set([ 'Two', 'Three', 'Over', 'At', 'Två', 'Tre', 'Minst', 'Klart', 'Därför', 'Derbysegern', 'Varsel', 'Räntechocken', 'Oväntad', 'Kraftig', 'Kraftigt', 'Akut', 'Powerful', 'Annons', 'Krönika', 'Veckans', 'Rekordmånga', 'Programledaren', 'Författaren', 'Finansminister', 'Finansministern', 'Biltillverkaren', 'Anfallaren', 'Målvakten', 'EU-ledarna', 'Kvinna', 'Man','Den', 'Det', 'De', 'En', 'Ett', 'I', 'På', 'Han', 'Hon', 'Nu', 'Efter', 'Under', 'När', 'Men', 'Och', 'Som', 'The', 'A', 'An', 'In', 'On', 'After', 'He', 'She', 'They', 'It', 'This', 'That', 'But', 'And', 'Of', 'For', 'Så', 'Där', 'Här', 'Vi', 'Jag', 'Från', 'Till', 'Med', 'Om', 'Vid', 'Mot', 'Inför', 'Över', 'Enligt', 'Också', 'Även', 'Måndag', 'Tisdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lördag', 'Söndag', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday', 'Live', 'Just', 'JUST', 'NU', 'LIVE', 'JUST NU', 'TT', 'Demobyrån', 'Reuters', 'AFP', 'AP', 'NTB', 'Swedish', 'Svenska', 'Swede', 'Nyheter', 'Uppdaterad', 'Breaking', 'Video', 'Bild', 'Ny', 'Nya', 'Hur', 'Vad', 'Varför', 'Why', 'How', 'What', 'Who', 'Läs', 'Se']);
export function extractEntities(text) {
  const out = new Map();
  const starts = new Map();
  const re = /(?:^|[\s(«"„])((?:[A-ZÅÄÖÉÜØÆ][\p{L}\-]+|[A-ZÅÄÖ]{2,})(?:\s+(?:[A-ZÅÄÖÉÜØÆ][\p{L}\-]+|af|von|van|de|der|al-|bin))*)/gu;
  const sentences = (text || '').split(/(?<=[.!?:–])\s+/);
  for (const s of sentences) {
    let m; re.lastIndex = 0;
    while ((m = re.exec(s))) {
      let e = m[1].trim().replace(/[-]+$/, '');
      let stripped = false;
      while (e && NOT_ENTITY.has(e.split(/\s+/)[0])) { e = e.split(/\s+/).slice(1).join(' '); stripped = true; }
      if (!e || e.length < 2 || NOT_ENTITY.has(e)) continue;
      // första ordet i en mening är ofta bara versalt p.g.a. meningsstart – kräver att ordet förekommer igen
      if (m.index === 0 && !stripped && !e.includes(' ') && !/^[A-ZÅÄÖ]{2,}$/.test(e)) { starts.set(e, (starts.get(e) || 0) + 1); continue; }
      out.set(e, (out.get(e) || 0) + 1);
    }
  }
  for (const [e, n] of starts) if (n >= 2 || out.has(e)) out.set(e, (out.get(e) || 0) + n);
  return [...out.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([e]) => e);
}

export function extractNumbers(text) {
  const raw = (text || '').match(/\b\d{1,3}(?:[ \u00a0.,]\d{3})+\b|\b\d+(?:[.,]\d+)?\b/g) || [];
  return [...new Set(raw.map((n) => {
    if (/^\d{1,3}(?:[ \u00a0.,]\d{3})+$/.test(n)) return n.replace(/[ \u00a0.,]/g, ''); // tusentalsavgränsare
    return n.replace(',', '.');
  }))].filter((n) => !/^(19|20)\d\d$/.test(n));
}

// Exonymer: olika språks namn på samma plats/organisation
const EXONYMS = { gothenburg: 'goteborg', sweden: 'sverige', swedish: 'sverige', svensk: 'sverige', brussels: 'bryssel', ukraine: 'ukraina', copenhagen: 'kopenhamn', kobenhavn: 'kopenhamn', norway: 'norge', denmark: 'danmark', germany: 'tyskland', russia: 'ryssland', china: 'kina', 'united states': 'usa', us: 'usa', 'european union': 'eu', helsinki: 'helsingfors', poland: 'polen', france: 'frankrike', spain: 'spanien', italy: 'italien', 'united kingdom': 'storbritannien', uk: 'storbritannien', britain: 'storbritannien', finland: 'finland', iceland: 'island', greece: 'grekland', turkey: 'turkiet', egypt: 'egypten', israel: 'israel', iran: 'iran', japan: 'japan', india: 'indien', moscow: 'moskva', kyiv: 'kiev', kiev: 'kiev', washington: 'washington' };
export function canonicalEntity(e) { const k = e.toLowerCase(); return EXONYMS[k] || k; }

// Upptäck nyhetsbyrå / ursprunglig källa (spridning ≠ oberoende bekräftelse)
const WIRE_PATTERNS = [
  ['TT', /\(TT\)|\bTT\s*[–-]|\/TT\b|\bTT Nyhetsbyrån\b|\bmeddelar TT\b|\buppger TT\b|\benligt TT\b|\bskriver TT\b/],
  ['Reuters', /\bReuters\b/],
  ['AP', /\(AP\)|\bAssociated Press\b|\bAP reports\b|\benligt AP\b/],
  ['AFP', /\bAFP\b|Agence France-Presse/],
  ['NTB', /\bNTB\b/],
  ['Ritzau', /\bRitzau\b/],
  ['dpa', /\bdpa\b/],
  ['Bloomberg', /\bBloomberg\b/],
  ['Direkt', /\(Direkt\)|\bNyhetsbyrån Direkt\b/],
  ['Pressmeddelande', /\bpressmeddelande\b|\bpress release\b|\bCision\b|\bMFN\b|\bvia GlobeNewswire\b|\bBusiness Wire\b/i],
];
export function detectWireOrigin(text) {
  for (const [name, re] of WIRE_PATTERNS) if (re.test(text || '')) return name;
  return null;
}

export function truncate(s, n) { s = s || ''; return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; }

export function parseDate(v) {
  if (!v) return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const t = Date.parse(String(v).trim());
  if (!isNaN(t)) return t;
  // Svenska månadsnamn i vissa flöden
  const sv = { jan: 0, feb: 1, mar: 2, apr: 3, maj: 4, jun: 5, jul: 6, aug: 7, sep: 8, okt: 9, nov: 10, dec: 11 };
  const m = String(v).toLowerCase().match(/(\d{1,2})\s+([a-zåäö]{3})[a-zåäö]*\.?\s+(\d{4})(?:\D+(\d{1,2})[:.](\d{2}))?/);
  if (m && sv[m[2]] !== undefined) return new Date(Number(m[3]), sv[m[2]], Number(m[1]), Number(m[4] || 0), Number(m[5] || 0)).getTime();
  return null;
}
