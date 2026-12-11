// Embeddings för semantisk jämförelse. Modulärt: "local" (offline, flerspråkig feature-hashing
// förstärkt med AI-genererade engelska nyckelord och entiteter) eller "voyage" (flerspråkig modell).
import { config } from '../config.js';
import { normalize, STOPWORDS, foldDiacritics } from '../util/text.js';
import { concept } from '../util/lexicon.js';
import { log } from '../log.js';

export const LOCAL_DIM = 1024;

const SUFFIXES = ['arnas', 'ernas', 'ornas', 'arna', 'erna', 'orna', 'heten', 'ningen', 'ningar', 'ning', 'ande', 'ende', 'else', 'ades', 'ade', 'are', 'aren', 'erna', 'ens', 'ets', 'ing', 'ings', 'ed', 'es', 'en', 'et', 'er', 'ar', 'or', 'na', 's'];
export function stem(w) {
  if (w.length <= 4 || /\d/.test(w)) return w;
  for (const s of SUFFIXES) if (w.length - s.length >= 4 && w.endsWith(s)) return w.slice(0, -s.length);
  return w;
}

function hash32(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

function addFeature(vec, feat, w) {
  const h = hash32(feat);
  vec[h % LOCAL_DIM] += (h & 0x80000000 ? -1 : 1) * w;
}

/** Text -> normaliserad vektor. parts: { text, entities: [], keywords: '' } */
export function localEmbed({ text = '', entities = [], keywords = '' }) {
  const v = new Float32Array(LOCAL_DIM);
  const toks = normalize(text).split(' ').filter((t) => t.length > 1 && !STOPWORDS.has(t));
  for (const t of toks) { const c = concept(t); if (c) addFeature(v, 'c:' + c, 1.5); const s = stem(foldDiacritics(t)); addFeature(v, 'w:' + s, 1); if (s.length >= 6) addFeature(v, 'p:' + s.slice(0, 5), 0.4); }
  for (let i = 0; i + 1 < toks.length; i++) addFeature(v, 'b:' + stem(toks[i]) + '_' + stem(toks[i + 1]), 0.5);
  for (const e of entities) {
    const n = foldDiacritics(normalize(e)).replace(/s$/, ''); if (!n) continue;
    addFeature(v, 'e:' + n, 1.5);
    for (const part of n.split(' ')) if (part.length > 2 && !STOPWORDS.has(part)) addFeature(v, 'w:' + stem(part), 0.6);
  }
  for (const k of normalize(keywords).split(' ')) if (k.length > 2 && !STOPWORDS.has(k)) addFeature(v, 'k:' + stem(k), 1.6);
  let n = 0; for (let i = 0; i < LOCAL_DIM; i++) n += v[i] * v[i];
  n = Math.sqrt(n) || 1; for (let i = 0; i < LOCAL_DIM; i++) v[i] /= n;
  return v;
}

export function cosine(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let d = 0; for (let i = 0; i < a.length; i++) d += a[i] * b[i];
  return d;
}

async function voyageEmbed(texts) {
  const res = await fetch('https://api.voyageai.com/v1/embeddings', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.voyageKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ input: texts, model: config.voyageModel, input_type: 'document' }),
  });
  if (!res.ok) throw new Error(`Voyage HTTP ${res.status}`);
  const j = await res.json();
  return j.data.map((d) => { const v = Float32Array.from(d.embedding); let n = 0; for (const x of v) n += x * x; n = Math.sqrt(n) || 1; return v.map((x) => x / n); });
}

export function embeddingText(a) {
  const ents = entityList(a.entities);
  return { text: `${a.sv_title || ''} ${a.title} ${(a.summary || '').slice(0, 400)}`, entities: ents, keywords: a.en_keywords || '' };
}

export function entityList(entities) {
  if (!entities) return [];
  if (Array.isArray(entities)) return entities;
  return [...(entities.persons || []), ...(entities.organizations || []), ...(entities.places || [])];
}

/** Embedda en lista artiklar. Faller tillbaka till lokal metod om extern tjänst fallerar. */
export async function embedArticles(articles) {
  if (config.embeddingProvider === 'voyage' && config.voyageKey) {
    try {
      const vecs = await voyageEmbed(articles.map((a) => { const p = embeddingText(a); return `${p.text}\n${p.entities.join(', ')}\n${p.keywords}`; }));
      return vecs;
    } catch (e) { log.warn('Voyage-embeddings misslyckades, använder lokal metod', { error: e.message }); }
  }
  return articles.map((a) => localEmbed(embeddingText(a)));
}
