// Startlista med riktiga, öppet publicerade nyhetsflöden.
// Format: [namn, url, land, språk, kategorier, prioritet, tillförlitlighet, betydelse, källtyp, mediegrupp]
// OBS: Flöden ändras över tid – trasiga flöden flaggas automatiskt i källhälsovyn och kan rättas där.
const G = 'general', SP = 'specialist', O = 'official', L = 'local', W = 'wire';
const ALL = ['inrikes', 'utrikes', 'ekonomi', 'kultur', 'sport'];

export const SEED_SOURCES = [
  // --- Svenska rikstäckande ---
  ['SVT Nyheter', 'https://www.svt.se/nyheter/rss.xml', 'SE', 'sv', ALL, 1, 92, 95, G, 'SVT'],
  ['SVT Inrikes', 'https://www.svt.se/nyheter/inrikes/rss.xml', 'SE', 'sv', ['inrikes'], 1, 92, 90, G, 'SVT'],
  ['SVT Utrikes', 'https://www.svt.se/nyheter/utrikes/rss.xml', 'SE', 'sv', ['utrikes'], 1, 92, 90, G, 'SVT'],
  ['SVT Ekonomi', 'https://www.svt.se/nyheter/ekonomi/rss.xml', 'SE', 'sv', ['ekonomi'], 1, 92, 85, G, 'SVT'],
  ['SVT Kultur', 'https://www.svt.se/kultur/rss.xml', 'SE', 'sv', ['kultur'], 2, 90, 80, G, 'SVT'],
  ['SVT Sport', 'https://www.svt.se/sport/rss.xml', 'SE', 'sv', ['sport'], 1, 90, 90, G, 'SVT'],
  ['Sveriges Radio Ekot', 'https://api.sr.se/api/rss/program/83', 'SE', 'sv', ALL, 1, 93, 92, G, 'SR'],
  ['Sveriges Radio Kulturnytt', 'https://api.sr.se/api/rss/program/478', 'SE', 'sv', ['kultur'], 2, 90, 75, G, 'SR'],
  ['Sveriges Radio Radiosporten', 'https://api.sr.se/api/rss/program/179', 'SE', 'sv', ['sport'], 2, 90, 80, G, 'SR'],
  ['Dagens Nyheter', 'https://www.dn.se/rss/', 'SE', 'sv', ALL, 1, 88, 92, G, 'Bonnier'],
  ['DN Sverige', 'https://www.dn.se/sverige/rss/', 'SE', 'sv', ['inrikes'], 1, 88, 88, G, 'Bonnier'],
  ['DN Världen', 'https://www.dn.se/varlden/rss/', 'SE', 'sv', ['utrikes'], 1, 88, 88, G, 'Bonnier'],
  ['DN Ekonomi', 'https://www.dn.se/ekonomi/rss/', 'SE', 'sv', ['ekonomi'], 2, 88, 85, G, 'Bonnier'],
  ['DN Kultur', 'https://www.dn.se/kultur/rss/', 'SE', 'sv', ['kultur'], 2, 88, 80, G, 'Bonnier'],
  ['DN Sport', 'https://www.dn.se/sport/rss/', 'SE', 'sv', ['sport'], 2, 88, 80, G, 'Bonnier'],
  ['Svenska Dagbladet', 'https://www.svd.se/feed/articles.rss', 'SE', 'sv', ALL, 1, 88, 90, G, 'Schibsted'],
  ['Aftonbladet Senaste nytt', 'https://rss.aftonbladet.se/rss2/small/pages/sections/senastenytt/', 'SE', 'sv', ALL, 1, 78, 92, G, 'Schibsted-AB'],
  ['Aftonbladet Nyheter', 'https://rss.aftonbladet.se/rss2/small/pages/sections/nyheter/', 'SE', 'sv', ['inrikes', 'utrikes'], 1, 78, 90, G, 'Schibsted-AB'],
  ['Sportbladet', 'https://rss.aftonbladet.se/rss2/small/pages/sections/sportbladet/', 'SE', 'sv', ['sport'], 2, 76, 85, G, 'Schibsted-AB'],
  ['Nöjesbladet', 'https://rss.aftonbladet.se/rss2/small/pages/sections/nojesbladet/', 'SE', 'sv', ['kultur'], 3, 70, 75, G, 'Schibsted-AB'],
  ['Expressen Nyheter', 'https://feeds.expressen.se/nyheter/', 'SE', 'sv', ['inrikes', 'utrikes'], 1, 76, 90, G, 'Bonnier-EX'],
  ['Expressen Sport', 'https://feeds.expressen.se/sport/', 'SE', 'sv', ['sport'], 2, 75, 85, G, 'Bonnier-EX'],
  ['Expressen Nöje', 'https://feeds.expressen.se/noje/', 'SE', 'sv', ['kultur'], 3, 70, 75, G, 'Bonnier-EX'],
  ['Expressen Kultur', 'https://feeds.expressen.se/kultur/', 'SE', 'sv', ['kultur'], 3, 80, 65, G, 'Bonnier-EX'],
  ['Göteborgs-Posten', 'https://www.gp.se/rss', 'SE', 'sv', ['inrikes'], 2, 85, 75, G, 'Stampen'],
  ['Sydsvenskan', 'https://www.sydsvenskan.se/rss.xml', 'SE', 'sv', ['inrikes'], 2, 85, 75, G, 'Bonnier-SDS'],
  ['Dagens industri', 'https://www.di.se/rss', 'SE', 'sv', ['ekonomi'], 1, 88, 88, SP, 'Bonnier-Di'],
  ['Breakit', 'https://www.breakit.se/feed/artiklar', 'SE', 'sv', ['ekonomi'], 2, 82, 65, SP, 'Breakit'],
  ['Fotbollskanalen', 'https://www.fotbollskanalen.se/rss/', 'SE', 'sv', ['sport'], 3, 75, 65, SP, 'TV4'],
  ['Altinget', 'https://www.altinget.se/rss', 'SE', 'sv', ['inrikes'], 2, 85, 60, SP, 'Altinget'],
  ['Dagens Medicin', 'https://www.dagensmedicin.se/rss/', 'SE', 'sv', ['inrikes'], 3, 85, 55, SP, 'Dagens Medicin'],
  ['Läkartidningen', 'https://lakartidningen.se/feed/', 'SE', 'sv', ['inrikes'], 3, 88, 50, SP, 'Läkartidningen'],
  // --- Myndigheter och officiella organisationer (Sverige) ---
  ['Polisen – händelser hela landet', 'https://polisen.se/aktuellt/rss/hela-landet/handelser-i-hela-landet/', 'SE', 'sv', ['inrikes'], 1, 95, 60, O, 'Polisen'],
  ['Polisen – nyheter hela landet', 'https://polisen.se/aktuellt/rss/hela-landet/nyheter-hela-landet/', 'SE', 'sv', ['inrikes'], 1, 95, 70, O, 'Polisen'],
  ['Krisinformation.se', 'https://api.krisinformation.se/v3/news?format=xml', 'SE', 'sv', ['inrikes'], 1, 97, 85, O, 'MSB'],
  ['Riksbanken', 'https://www.riksbank.se/sv/rss/pressmeddelanden/', 'SE', 'sv', ['ekonomi'], 1, 98, 85, O, 'Riksbanken'],
  ['Folkhälsomyndigheten', 'https://www.folkhalsomyndigheten.se/nyheter-och-press/nyhetsarkiv/?syndication=rss', 'SE', 'sv', ['inrikes'], 2, 96, 65, O, 'FHM'],
  ['Regeringen – pressmeddelanden', 'https://www.regeringen.se/Filter/RssFeed?filterType=Taxonomy&filterByType=FilterablePageBase&preFilteredCategories=1324&rootPageReference=0', 'SE', 'sv', ['inrikes', 'ekonomi'], 1, 97, 80, O, 'Regeringen'],
  ['SCB – publiceringar', 'https://www.scb.se/feed/rss/', 'SE', 'sv', ['ekonomi'], 2, 98, 60, O, 'SCB'],
  ['Finansinspektionen', 'https://www.fi.se/sv/rss/', 'SE', 'sv', ['ekonomi'], 3, 97, 55, O, 'FI'],
  // --- Norden ---
  ['NRK Toppsaker', 'https://www.nrk.no/toppsaker.rss', 'NO', 'no', ['utrikes'], 2, 92, 75, G, 'NRK'],
  ['NRK Siste nytt', 'https://www.nrk.no/nyheter/siste.rss', 'NO', 'no', ['utrikes'], 2, 92, 70, G, 'NRK'],
  ['DR Nyheder', 'https://www.dr.dk/nyheder/service/feeds/allenyheder', 'DK', 'da', ['utrikes'], 2, 92, 75, G, 'DR'],
  ['Yle Uutiset – viktigaste', 'https://feeds.yle.fi/uutiset/v1/majorHeadlines/YLE_UUTISET.rss', 'FI', 'fi', ['utrikes'], 2, 92, 72, G, 'Yle'],
  ['Yle News (engelska)', 'https://feeds.yle.fi/uutiset/v1/recent.rss?publisherIds=YLE_NEWS', 'FI', 'en', ['utrikes'], 2, 92, 70, G, 'Yle'],
  // --- Internationella allmänmedier ---
  ['BBC News – Top', 'https://feeds.bbci.co.uk/news/rss.xml', 'GB', 'en', ['utrikes'], 1, 92, 92, G, 'BBC'],
  ['BBC News – World', 'https://feeds.bbci.co.uk/news/world/rss.xml', 'GB', 'en', ['utrikes'], 1, 92, 92, G, 'BBC'],
  ['BBC News – Business', 'https://feeds.bbci.co.uk/news/business/rss.xml', 'GB', 'en', ['ekonomi'], 2, 92, 85, G, 'BBC'],
  ['BBC News – Entertainment', 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml', 'GB', 'en', ['kultur'], 2, 90, 80, G, 'BBC'],
  ['BBC Sport', 'https://feeds.bbci.co.uk/sport/rss.xml', 'GB', 'en', ['sport'], 2, 90, 85, G, 'BBC'],
  ['The Guardian – World', 'https://www.theguardian.com/world/rss', 'GB', 'en', ['utrikes'], 1, 88, 88, G, 'Guardian'],
  ['The Guardian – Business', 'https://www.theguardian.com/uk/business/rss', 'GB', 'en', ['ekonomi'], 2, 88, 80, G, 'Guardian'],
  ['The Guardian – Culture', 'https://www.theguardian.com/culture/rss', 'GB', 'en', ['kultur'], 2, 88, 80, G, 'Guardian'],
  ['The Guardian – Sport', 'https://www.theguardian.com/uk/sport/rss', 'GB', 'en', ['sport'], 3, 88, 75, G, 'Guardian'],
  ['The Independent – World', 'https://www.independent.co.uk/news/world/rss', 'GB', 'en', ['utrikes'], 2, 80, 75, G, 'Independent'],
  ['Sky News – World', 'https://feeds.skynews.com/feeds/rss/world.xml', 'GB', 'en', ['utrikes'], 2, 84, 80, G, 'Sky'],
  ['New York Times – World', 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml', 'US', 'en', ['utrikes'], 1, 90, 92, G, 'NYT'],
  ['New York Times – Business', 'https://rss.nytimes.com/services/xml/rss/nyt/Business.xml', 'US', 'en', ['ekonomi'], 2, 90, 85, G, 'NYT'],
  ['New York Times – Arts', 'https://rss.nytimes.com/services/xml/rss/nyt/Arts.xml', 'US', 'en', ['kultur'], 3, 90, 75, G, 'NYT'],
  ['Washington Post – World', 'https://feeds.washingtonpost.com/rss/world', 'US', 'en', ['utrikes'], 2, 88, 85, G, 'WaPo'],
  ['NPR News', 'https://feeds.npr.org/1001/rss.xml', 'US', 'en', ['utrikes'], 2, 88, 80, G, 'NPR'],
  ['CNBC – Top News', 'https://www.cnbc.com/id/100003114/device/rss/rss.html', 'US', 'en', ['ekonomi'], 2, 82, 80, SP, 'NBCU'],
  ['Al Jazeera English', 'https://www.aljazeera.com/xml/rss/all.xml', 'QA', 'en', ['utrikes'], 1, 80, 85, G, 'Al Jazeera'],
  ['Deutsche Welle', 'https://rss.dw.com/rdf/rss-en-all', 'DE', 'en', ['utrikes'], 2, 88, 80, G, 'DW'],
  ['Tagesschau', 'https://www.tagesschau.de/xml/rss2/', 'DE', 'de', ['utrikes'], 2, 92, 80, G, 'ARD'],
  ['Spiegel International', 'https://www.spiegel.de/international/index.rss', 'DE', 'en', ['utrikes'], 3, 85, 75, G, 'Spiegel'],
  ['France 24', 'https://www.france24.com/en/rss', 'FR', 'en', ['utrikes'], 2, 85, 80, G, 'FMM'],
  ['Le Monde – À la une', 'https://www.lemonde.fr/rss/une.xml', 'FR', 'fr', ['utrikes'], 3, 90, 80, G, 'Le Monde'],
  ['Euronews', 'https://www.euronews.com/rss', 'EU', 'en', ['utrikes'], 2, 80, 75, G, 'Euronews'],
  ['Politico Europe', 'https://www.politico.eu/feed/', 'EU', 'en', ['utrikes', 'ekonomi'], 2, 84, 75, SP, 'Politico'],
  ['Kyiv Independent', 'https://kyivindependent.com/feed/', 'UA', 'en', ['utrikes'], 2, 80, 70, G, 'Kyiv Independent'],
  ['Times of Israel', 'https://www.timesofisrael.com/feed/', 'IL', 'en', ['utrikes'], 3, 78, 65, G, 'Times of Israel'],
  // --- Internationella organisationer och myndigheter ---
  ['FN – UN News', 'https://news.un.org/feed/subscribe/en/news/all/rss.xml', 'INT', 'en', ['utrikes'], 2, 92, 70, O, 'FN'],
  ['WHO – nyheter', 'https://www.who.int/rss-feeds/news-english.xml', 'INT', 'en', ['utrikes'], 2, 95, 70, O, 'WHO'],
  ['ReliefWeb – katastrofer', 'https://reliefweb.int/disasters/rss.xml', 'INT', 'en', ['utrikes'], 2, 92, 60, O, 'OCHA'],
  ['USGS – betydande jordbävningar', 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_hour.atom', 'US', 'en', ['utrikes'], 1, 98, 60, O, 'USGS'],
  ['ECB – press', 'https://www.ecb.europa.eu/rss/press.html', 'EU', 'en', ['ekonomi'], 1, 98, 80, O, 'ECB'],
  ['Federal Reserve – press', 'https://www.federalreserve.gov/feeds/press_all.xml', 'US', 'en', ['ekonomi'], 1, 98, 85, O, 'Fed'],
  // --- Kultur/nöje (specialist) ---
  ['Variety', 'https://variety.com/feed/', 'US', 'en', ['kultur'], 3, 82, 75, SP, 'PMC'],
  ['The Hollywood Reporter', 'https://www.hollywoodreporter.com/feed/', 'US', 'en', ['kultur'], 3, 80, 70, SP, 'PMC'],
  ['Billboard', 'https://www.billboard.com/feed/', 'US', 'en', ['kultur'], 3, 80, 70, SP, 'PMC'],
  ['Pitchfork – News', 'https://pitchfork.com/feed/feed-news/rss', 'US', 'en', ['kultur'], 3, 80, 55, SP, 'Condé Nast'],
  // --- Sport (specialist) ---
  ['ESPN', 'https://www.espn.com/espn/rss/news', 'US', 'en', ['sport'], 3, 82, 75, SP, 'ESPN'],
];

// SVT:s lokala redaktioner (regionala källor)
const SVT_LOCAL = ['stockholm', 'skane', 'vast', 'ost', 'uppsala', 'smaland', 'norrbotten', 'vasterbotten', 'gavleborg', 'dalarna', 'varmland', 'orebro', 'jonkoping', 'helsingborg', 'halland', 'blekinge', 'vasternorrland', 'jamtland', 'vastmanland', 'sormland', 'sodertalje', 'ostergotland'];
for (const r of SVT_LOCAL) SEED_SOURCES.push([`SVT Lokalt ${r[0].toUpperCase() + r.slice(1)}`, `https://www.svt.se/nyheter/lokalt/${r}/rss.xml`, 'SE', 'sv', ['inrikes'], 2, 90, 55, L, 'SVT']);

// Mall för licensierat byråflöde (inaktiverad tills avtal och nyckel finns)
export const LICENSED_TEMPLATES = [
  { name: 'TT Nyhetsbyrån (licensierat flöde – mall)', url: 'https://example.invalid/tt-feed', type: 'api', country: 'SE', language: 'sv', categories: ALL, priority: 1, reliability: 95, importance: 95, source_kind: W, media_group: 'TT', enabled: 0, config: { authEnv: 'TT_API_KEY', authScheme: 'Bearer' }, notes: 'Ange avtalad endpoint och lägg nyckeln i miljövariabeln TT_API_KEY på servern.' },
];

export function seedRows() {
  return SEED_SOURCES.map(([name, url, country, language, categories, priority, reliability, importance, source_kind, media_group]) =>
    ({ name, url, type: 'rss', country, language, categories, priority, reliability, importance, source_kind, media_group, enabled: 1 }));
}
