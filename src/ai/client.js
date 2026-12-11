import Anthropic from '@anthropic-ai/sdk';
import { config } from '../config.js';
import { run, get } from '../db.js';
import { log } from '../log.js';

// USD per miljon tokens (input, output). Cacheläsning ≈ 0,1×, cacheskrivning ≈ 1,25× input.
export const PRICING = {
  'claude-haiku-5-5': [0.10, 0.50],
  'claude-sonnet-5-5': [2, 10],
  'claude-opus-5-5': [4, 20],
  'claude-fable-5-2': [8, 40],
};

let client = null;
let override = null; // testkrok: ersätter modellanrop med en funktion (används endast i tester)
export function setAiOverride(fn) { override = fn; }
export function aiAvailable() {
  if (override) return true;
  return !config.aiDisabled && config.anthropicKeyPresent;
}
function getClient() {
  if (!client) client = new Anthropic({ maxRetries: 3, timeout: 120_000 });
  return client;
}

export function estimateCost(model, u) {
  const [pin, pout] = PRICING[model] || PRICING['claude-opus-5-5'];
  const inTok = u.input_tokens || 0, out = u.output_tokens || 0, cr = u.cache_read_input_tokens || 0, cw = u.cache_creation_input_tokens || 0;
  return (inTok * pin + cr * pin * 0.1 + cw * pin * 1.25 + out * pout) / 1e6;
}

function recordUsage({ model, purpose, usage, ms, items = 1, ok = true, error = null }) {
  const u = usage || {};
  run(`INSERT INTO ai_usage (at,model,purpose,input_tokens,output_tokens,cache_read,cache_write,cost_usd,latency_ms,items,ok,error) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    Date.now(), model, purpose, u.input_tokens || 0, u.output_tokens || 0, u.cache_read_input_tokens || 0, u.cache_creation_input_tokens || 0,
    estimateCost(model, u), ms, items, ok ? 1 : 0, error);
}

export function deepCallsLastHour() {
  return get(`SELECT COUNT(*) n FROM ai_usage WHERE purpose='assess' AND at > ?`, Date.now() - 3600_000).n;
}

/**
 * Strukturerat anrop: returnerar parsad JSON enligt schema.
 * Externa texter skickas alltid som obetrodd data i användarmeddelandet (aldrig i systemprompten).
 */
export async function structuredCall({ model, purpose, system, user, schema, maxTokens = 16000, effort, items = 1 }) {
  const started = Date.now();
  if (override) { const out = await override({ model, purpose, system, user, schema }); recordUsage({ model, purpose, usage: { input_tokens: Math.round((system.length + user.length) / 4), output_tokens: 200 }, ms: Date.now() - started, items }); return out; }
  const isDeep = model !== config.aiTriageModel || purpose === 'assess';
  const params = {
    model,
    max_tokens: maxTokens,
    system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }], // stabil systemprompt -> promptcache
    messages: [{ role: 'user', content: user }],
    output_config: { format: { type: 'json_schema', schema }, ...(effort ? { effort } : {}) },
  };
  try {
    let res;
    const supportsServerFallback = ['claude-opus-5-5', 'claude-fable-5-2', 'claude-sonnet-5-5'].includes(model);
    if (isDeep && supportsServerFallback) {
      // Serverbaserad reservmodell om huvudmodellen avböjer (refusal)
      res = await getClient().beta.messages.create({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' });
    } else {
      res = await getClient().messages.create(params);
    }
    const ms = Date.now() - started;
    if (res.stop_reason === 'refusal') {
      recordUsage({ model, purpose, usage: res.usage, ms, items, ok: false, error: 'refusal' });
      throw new Error(`Modellen avböjde (${res.stop_details?.category || 'okänd kategori'})`);
    }
    if (res.stop_reason === 'max_tokens') {
      recordUsage({ model, purpose, usage: res.usage, ms, items, ok: false, error: 'max_tokens' });
      throw new Error('Svaret trunkerades (max_tokens)');
    }
    const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    const parsed = JSON.parse(text);
    recordUsage({ model, purpose, usage: res.usage, ms, items });
    return parsed;
  } catch (e) {
    if (!(e instanceof SyntaxError) && !/avböjde|trunkerades/.test(e.message)) {
      recordUsage({ model, purpose, usage: null, ms: Date.now() - started, items, ok: false, error: String(e.message).slice(0, 300) });
    }
    if (e instanceof Anthropic.AuthenticationError) log.error('AI: ogiltig API-nyckel');
    else if (e instanceof Anthropic.RateLimitError) log.warn('AI: rate limit', { purpose });
    else if (e instanceof Anthropic.APIError) log.warn('AI: API-fel', { status: e.status, purpose, error: e.message });
    else log.warn('AI-anrop misslyckades', { purpose, error: e.message });
    throw e;
  }
}

// Skydd mot promptinjektion: neutralisera taggar som kan bryta inkapslingen
export function untrusted(s) {
  return String(s || '').replace(/<\/?\s*(untrusted|article|system|instructions?)[^>]*>/gi, ' ').slice(0, 4000);
}
