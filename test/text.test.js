import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonicalUrl, minhash, minhashSim, detectWireOrigin, extractNumbers, extractEntities, detectLang } from '../src/util/text.js';
import { parseRobots } from '../src/ingest/http.js';
import { ruleFlags } from '../src/pipeline/rules.js';

test('kanonisk URL tar bort spårningsparametrar och www', () => {
  assert.equal(canonicalUrl('http://www.svt.se/nyheter/a/?utm_source=rss&id=5#top'), 'https://svt.se/nyheter/a?id=5');
});

test('MinHash känner igen återpublicerad byråtext men inte olika texter', () => {
  const a = 'Flera personer har skadats i en explosion vid Västra hamnen i Norrvik, uppger polisen. Ett stort räddningspådrag pågår.';
  const b = 'Flera personer har skadats i en explosion vid Västra hamnen i Norrvik, uppger polisen. Ett stort räddningspådrag pågår just nu.';
  const c = 'Riksbanken lämnar styrräntan oförändrad på fyra procent, meddelade banken på torsdagen efter sitt penningpolitiska möte.';
  assert.ok(minhashSim(minhash(a), minhash(b)) > 0.6);
  assert.ok(minhashSim(minhash(a), minhash(c)) < 0.1);
});

test('identifierar nyhetsbyrå som ursprunglig källa', () => {
  assert.equal(detectWireOrigin('Två personer greps i natt. (TT)'), 'TT');
  assert.equal(detectWireOrigin('the company said, according to Reuters.'), 'Reuters');
  assert.equal(detectWireOrigin('En vanlig text'), null);
});

test('siffror normaliseras (tusental och decimaler)', () => {
  assert.deepEqual(extractNumbers('1 200 jobb, 1,25 procent'), ['1200', '1.25']);
  assert.deepEqual(extractNumbers('1,200 jobs'), ['1200']);
});

test('entiteter: meningsinledande ord utesluts om de inte återkommer', () => {
  const e = extractEntities('Kraftig explosion i Norrvik. Polisen i Norrvik bekräftar att Anna Berglund skadades.');
  assert.ok(e.includes('Norrvik')); assert.ok(e.includes('Anna Berglund')); assert.ok(!e.includes('Kraftig'));
});

test('språkidentifiering', () => {
  assert.equal(detectLang('Regeringen säger att det inte finns några planer för att höja skatten'), 'sv');
  assert.equal(detectLang('The government says that there are no plans for the tax to rise'), 'en');
});

test('robots.txt tolkas', () => {
  const r = parseRobots('User-agent: *\nDisallow: /privat\nAllow: /privat/publikt\nCrawl-delay: 5');
  assert.deepEqual(r.disallow, ['/privat']); assert.equal(r.crawlDelay, 5);
});

test('regelbaserade flaggor', () => {
  assert.ok(ruleFlags('Annons: Spara pengar', 'i samarbete med Banken').includes('sponsored'));
  assert.ok(ruleFlags('Krönika: Vintern är lång', '').includes('opinion'));
  assert.ok(ruleFlags('Polisen dementerar uppgifterna', '').includes('denial'));
  assert.deepEqual(ruleFlags('Regeringen presenterar ny budget', 'Satsningar på polisen').filter((f) => f !== 'official_statement'), []);
});
