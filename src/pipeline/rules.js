// Steg 1: regelbaserad filtrering och heuristisk kategorisering (kostnadsfritt, körs på alla artiklar)
import { CATEGORIES } from '../categories.js';
import { normalize } from '../util/text.js';

const RULES = [
  ['sponsored', /\b(annons|sponsrat|sponsrad|i samarbete med|partnerinnehåll|advertorial|sponsored|paid content|partner content|rabattkod|erbjudande:|köp nu|shoppa)\b/i],
  ['opinion', /^(ledare|krönika|debatt|kolumn|insändare|signerat|analys:|opinion|comment|editorial|op-ed|column)\b|\b(ledare|krönika|debattartikel)\s*:/i],
  ['clickbait', /(du kommer inte (att )?tro|så (mycket|lite) kostar|därför ska du|det här (händer|är)|you won'?t believe|this is why|här är (\d+|de|alla)|\d+ (saker|tips|sätt) |chockade fansen|fansen rasar|hyllas efter|sågas efter|\?\!|!!)/i],
  ['service', /\b(horoskop|korsord|recept|tv-tidning|tv-tablå|quiz|frågesport|veckans meny|väder idag|podcast:|podd:|lyssna:|se:|webb-tv|bildspel|galleri|crossword|wordle|quiz:)\b/i],
  ['live_blog', /^(live|just nu|direktrapport|minut för minut|live:|liveblogg|live updates)\b/i],
  ['correction', /\b(rättelse|rättat|korrigering|correction:|clarification)\b/i],
  ['rumor', /\b(uppgifter:|enligt uppgifter|rykten|ryktas|obekräftade uppgifter|unconfirmed|rumou?rs?|reportedly)\b/i],
  ['celebrity_trivial', /\b(dejtar|nyförälskad|bröllopsbilder|semesterbilder|ny frisyr|klänning|outfit|instagram-bild|influencer|realitystjärna|dokusåpa|bikini|red carpet|röda mattan)\b/i],
  ['official_statement', /\b(bekräftar|meddelar|pressmeddelande|regeringen beslutar|myndigheten|polisen uppger|confirms|announced|statement)\b/i],
  ['denial', /\b(dementerar|förnekar|tillbakavisar|denies|dementi)\b/i],
];

export function ruleFlags(title, summary) {
  const t = `${title} ${summary || ''}`;
  const flags = [];
  for (const [flag, re] of RULES) {
    const target = flag === 'opinion' || flag === 'live_blog' ? title : t;
    if (re.test(target)) flags.push(flag);
  }
  return flags;
}

// Nyckelordslexikon för heuristisk kategorisering (sv + en)
const LEX = {
  inrikes: 'regeringen riksdagen statsminister minister polisen polis åklagare tingsrätt hovrätt dom döms häktad gripen skottlossning skjuten mord knivhuggen brand olycka trafikolycka region kommun sjukhus vården skolan skolverket försäkringskassan migrationsverket socialdemokraterna moderaterna sverigedemokraterna liberalerna kristdemokraterna centerpartiet vänsterpartiet miljöpartiet sverige svensk svenska stockholm göteborg malmö uppsala örebro linköping umeå luleå räddningstjänsten smhi krisinformation försvarsmakten säpo'.split(' '),
  utrikes: 'ukraina ryssland putin zelenskyj usa trump biden kina israel gaza hamas iran nato eu fn kriget krig konflikt attack terror val president premiärminister ambassad diplomati sanktioner jordbävning tsunami orkan översvämning flyktingar ukraine russia china israel war election president ceasefire missile strike earthquake hurricane un nato embassy minister protest coup'.split(' '),
  ekonomi: 'börsen börs aktie aktien aktier riksbanken räntan ränta styrräntan inflation kpi bnp tillväxt arbetslöshet varsel konkurs vinst förlust rapport kvartal omsättning bolaget företaget vd koncern förvärv uppköp handel tullar export import kronan dollarn euro bostadspriser bolån skatt budget market stocks shares bank rate inflation gdp earnings profit revenue ceo merger acquisition tariffs trade economy layoffs bankruptcy'.split(' '),
  kultur: 'film filmen serie serien tv musik låt album artist artisten konsert turné bok boken författare roman teater opera scen konst utställning museum festival melodifestivalen eurovision oscar grammy nobelpriset litteratur kändis skådespelare regissör sångare rappare netflix hbo premiär recension movie film music album singer actor actress director festival award museum novel author celebrity concert'.split(' '),
  sport: 'match matchen mål vann förlorade seger förlust allsvenskan shl nhl fotboll ishockey hockey landslaget vm em os olympiska mästerskap final semifinal tränare spelare övergång skidor skidskytte friidrott tennis golf handboll f1 formel trav zlatan premier league champions league match goal win defeat coach player transfer championship olympics world cup final tournament league season'.split(' '),
};
const PATH_HINTS = [[/\/(sport|sportbladet|fotboll|hockey)\b/, 'sport'], [/\/(kultur|noje|nojesbladet|entertainment|culture|arts|film|musik|music)\b/, 'kultur'], [/\/(ekonomi|naringsliv|business|economy|markets|finans)\b/, 'ekonomi'], [/\/(utrikes|varlden|world|international)\b/, 'utrikes'], [/\/(inrikes|sverige|lokalt|nyheter\/lokalt)\b/, 'inrikes']];

const SEVERITY = [
  [/\b(döda|dödade|omkom|dödsoffer|massaker|terrorattack|explosion|skottlossning|krig|invasion|jordbävning|tsunami|killed|dead|death toll|massacre|terror attack|explosion|invasion|earthquake)\b/i, 30],
  [/\b(statsminister|regeringen|riksbanken|styrräntan|president|nato|eu-kommissionen|prime minister|central bank|interest rate)\b/i, 15],
  [/\b(avgår|avgick|misstroende|kris|larm|evakuer|undantagstillstånd|resigns|crisis|evacuat|state of emergency)\b/i, 18],
  [/\b(varsel|konkurs|uppsägningar|layoffs|bankruptcy)\b/i, 12],
  [/\b(vm-guld|os-guld|världsmästare|världsrekord|world record|world champion|olympic gold)\b/i, 15],
  [/\b(nobelpris|oscar|grammy|avliden|har dött|död vid|dies at|has died)\b/i, 12],
  [/\b(brist på|ransoner\w*|i hela landet|landsomfattande|nationwide|shortage|akut)\b/i, 15],
  [/\b(förundersökning|åtal|mord|haveri|ras|rasade|dödsolycka)\b/i, 8],
];
const BIG_NUMBER = /\b(\d{1,3}(?:[ \u00a0]\d{3}){1,}|\d+ (?:miljoner|miljarder|tusen)|\d+ (?:million|billion))\b/i;

export function heuristicTriage(article, source) {
  const text = `${article.title} ${article.summary || ''}`;
  const tokens = new Set(normalize(text).split(' '));
  const scores = {};
  for (const [cat, words] of Object.entries(LEX)) scores[cat] = words.reduce((n, w) => n + (tokens.has(w) ? 1 : 0), 0);
  for (const [re, cat] of PATH_HINTS) if (re.test(article.url)) scores[cat] += 2.5;
  const srcCats = source?.categories || [];
  for (const c of srcCats) scores[c] = (scores[c] || 0) + (srcCats.length === 1 ? 1.5 : 0.3);
  // Svenska källor om händelser i Sverige -> inrikes, utländska -> utrikes
  if (source?.country && source.country !== 'SE' && scores.inrikes > 0 && !/sverige|svensk|sweden|swedish/i.test(text)) { scores.utrikes += scores.inrikes; scores.inrikes = 0; }
  const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const top = ranked[0][1] > 0 ? ranked[0][0] : (srcCats[0] || 'inrikes');
  const cats = [top, ...ranked.slice(1).filter(([c, v]) => v >= Math.max(2, ranked[0][1] * 0.7) && c !== top).map(([c]) => c)].slice(0, 2);
  let nv = 25 + (source?.importance || 50) * 0.15;
  for (const [re, w] of SEVERITY) if (re.test(text)) nv += w;
  if (BIG_NUMBER.test(text)) nv += 8;
  if (source?.source_kind === 'official' && source?.reliability >= 90) nv += 5;
  const swedish = /\b(sverige|svensk|svenska|svenskar|sweden|swedish|stockholm|göteborg|malmö)\b/i.test(text) || source?.country === 'SE' ? 70 : (source?.country && ['NO', 'DK', 'FI'].includes(source.country) ? 40 : 30);
  const sub = guessSubcategory(top, text);
  return {
    categories: cats, subcategory: sub, sv_title: null, en_keywords: '',
    entities: {}, countries: source?.country && source.country !== 'INT' ? [source.country] : [],
    quick_news_value: Math.min(90, Math.round(nv)), swedish_relevance: swedish, flags: [], low_value_reason: null,
  };
}

const SUB_LEX = {
  inrikes: [['Vård', /läkemedel|apotek|insulin|sjukhus|patient/i], ['Politik', /regering|riksdag|minister|parti|\bval\b|statsminister/i], ['Brott', /polis|skjut|\bmord|gripen|häktad|\brån\b|knivhugg|skottlossning|åtal/i], ['Rättsväsende', /dom\b|döms|tingsrätt|hovrätt|åklagare|rättegång/i], ['Olyckor', /olycka|brand|kollision|omkom|drunkn|explosion|räddningstjänst|ras\b|haveri/i], ['Vård', /vård|sjukhus|patient|läkare|läkemedel|apotek|diabetes|insulin|vaccin/i], ['Utbildning', /skola|elever|lärare|universitet/i], ['Väder & kris', /smhi|storm|snö|översvämning|varning|kris/i], ['Försvar & säkerhet', /försvar|säpo|nato|militär/i], ['Samhälle', /.*/]],
  utrikes: [['Konflikter', /krig|attack|strid|missil|war|strike|missile|troops/i], ['Val', /val\b|election|vote/i], ['Diplomati', /diplomat|förhandl|toppmöte|summit|talks|sanktion/i], ['Katastrofer', /jordbävning|orkan|översvämning|earthquake|hurricane|flood|tsunami/i], ['Terror', /terror/i], ['Migration', /flykting|migrant|asyl/i], ['Klimat', /klimat|climate/i], ['Politik', /president|regering|minister|government|parliament/i], ['Samhälle', /.*/]],
  ekonomi: [['Penningpolitik', /ränta|riksbank|ecb|fed\b|inflation|rate/i], ['Börs', /börs|aktie|index|stocks|shares|market/i], ['Arbetsmarknad', /varsel|arbetslös|uppsägning|layoff|jobs/i], ['Makroekonomi', /bnp|gdp|tillväxt|kpi|konjunktur/i], ['Handel', /tull|handel|export|import|tariff|trade/i], ['Bostad', /bostad|bolån|huspris/i], ['Privatekonomi', /pension|skatt|hushåll|elpris/i], ['Företag', /.*/]],
  kultur: [['Film', /film|movie|bio\b|oscar/i], ['Tv', /tv|serie|netflix|hbo|svt play/i], ['Musik', /musik|låt|album|konsert|artist|music|singer|eurovision|melodifestival/i], ['Litteratur', /bok|roman|författar|novel|author|nobelpris i litteratur/i], ['Scenkonst', /teater|opera|dans|theatre/i], ['Konst', /konst|utställning|museum|art\b/i], ['Kulturpolitik', /kulturminister|kulturpolitik|stöd till kultur/i], ['Kändisar', /.*/]],
  sport: [['Fotboll', /fotboll|allsvenskan|premier league|champions league|football|soccer/i], ['Ishockey', /hockey|shl|nhl/i], ['Vintersport', /skid|skidskytte|alpin|längdåkning|ski/i], ['Friidrott', /friidrott|athletics|maraton/i], ['Motorsport', /f1|formel|rally|motorsport/i], ['Tennis', /tennis/i], ['Golf', /golf/i], ['Handboll', /handboll/i], ['Övrigt', /.*/]],
};
export function guessSubcategory(cat, text) {
  for (const [sub, re] of SUB_LEX[cat] || []) if (re.test(text)) return sub;
  return CATEGORIES[cat]?.subcategories[0] || null;
}
