import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFeed, parseOpml, toOpml } from '../src/ingest/parse.js';

test('tolkar RSS 2.0 med CDATA, entiteter och datum', () => {
  const xml = `<?xml version="1.0"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Test</title>
  <atom:link rel="hub" href="https://hub.example/"/><atom:link rel="self" href="https://x.example/feed"/>
  <item><title><![CDATA[Regeringen &amp; riksdagen <b>enas</b>]]></title><link>https://x.example/a?utm_source=rss</link><guid>a1</guid>
  <description>&lt;p&gt;Ingress med &amp;quot;citat&amp;quot;&lt;/p&gt;</description><pubDate>Tue, 10 Dec 2026 08:00:00 GMT</pubDate><dc:creator>TT</dc:creator></item></channel></rss>`;
  const f = parseFeed(xml);
  assert.equal(f.hub, 'https://hub.example/');
  assert.equal(f.items.length, 1);
  assert.equal(f.items[0].title, 'Regeringen & riksdagen enas');
  assert.equal(f.items[0].summary, 'Ingress med "citat"');
  assert.equal(f.items[0].publishedAt, Date.parse('2026-12-10T08:00:00Z'));
  assert.equal(f.items[0].author, 'TT');
});

test('tolkar Atom', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><title>A</title><link rel="hub" href="https://pubsubhubbub.appspot.com/"/>
  <entry><id>urn:1</id><title>Rubrik</title><link rel="alternate" type="text/html" href="https://a.example/1"/><updated>2026-12-10T10:00:00Z</updated><summary>Sammanfattning</summary></entry></feed>`;
  const f = parseFeed(xml);
  assert.equal(f.hub, 'https://pubsubhubbub.appspot.com/');
  assert.equal(f.items[0].url, 'https://a.example/1');
  assert.equal(f.items[0].publishedAt, Date.parse('2026-12-10T10:00:00Z'));
});

test('tolkar RSS 1.0 (RDF) och JSON Feed', () => {
  const rdf = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>R</title></channel>
  <item rdf:about="https://r.example/1"><title>T1</title><link>https://r.example/1</link><dc:date>2026-12-10T09:00:00Z</dc:date></item></rdf:RDF>`;
  assert.equal(parseFeed(rdf).items[0].title, 'T1');
  const json = JSON.stringify({ version: 'https://jsonfeed.org/version/1.1', title: 'J', items: [{ id: '1', url: 'https://j.example/1', title: 'JT', date_published: '2026-12-10T09:00:00Z' }] });
  assert.equal(parseFeed(json, 'application/feed+json').items[0].title, 'JT');
});

test('avvisar flöden med DTD-entiteter (skydd mot entity expansion)', () => {
  assert.throws(() => parseFeed('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaa">]><rss><channel></channel></rss>'));
});

test('OPML import/export rundresa', () => {
  const opml = `<?xml version="1.0"?><opml version="2.0"><body><outline text="Svenska"><outline type="rss" text="Källa A" xmlUrl="https://a.example/rss" htmlUrl="https://a.example"/></outline><outline text="B" xmlUrl="https://b.example/feed"/></body></opml>`;
  const list = parseOpml(opml);
  assert.equal(list.length, 2);
  assert.equal(list[0].folder, 'Svenska');
  const back = parseOpml(toOpml(list.map((x) => ({ ...x, language: 'sv' }))));
  assert.deepEqual(back.map((x) => x.url), ['https://a.example/rss', 'https://b.example/feed']);
});

test('tomt flöde är giltigt (inga artiklar, inget fel)', () => {
  assert.deepEqual(parseFeed('<rss><channel></channel></rss>').items, []);
  assert.deepEqual(parseFeed('<feed xmlns="http://www.w3.org/2005/Atom"></feed>').items, []);
});
