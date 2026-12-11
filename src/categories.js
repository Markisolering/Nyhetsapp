// De fem huvudkategorierna med underkategorier, standardvikter och värderingskriterier.
// Vikterna kan justeras av användaren per kategori (lagras i tabellen category_settings).

export const CATEGORIES = {
  inrikes: {
    label: 'Inrikes',
    subcategories: ['Politik', 'Brott', 'Rättsväsende', 'Olyckor', 'Vård', 'Utbildning', 'Samhälle', 'Väder & kris', 'Försvar & säkerhet'],
    criteria: 'Värdera hur många i Sverige som påverkas, samhällelig betydelse, maktutövning och granskning, allvar (dödsfall, våld, kris), myndighetsbeslut och politiska konsekvenser. Lokala händelser ska ha bredare principiell eller nationell relevans för att få högt värde.',
    weights: { newsValue: 0.32, mediaImpact: 0.16, velocity: 0.1, swedishRelevance: 0.16, developmentPotential: 0.1, sourceReliability: 0.06, urgency: 0.1 },
    mediaBaseline: 4,
  },
  kultur: {
    label: 'Kultur/nöje',
    subcategories: ['Film', 'Tv', 'Musik', 'Litteratur', 'Scenkonst', 'Kändisar', 'Kulturpolitik', 'Konst', 'Spel'],
    criteria: 'Värdera personers och verks internationella och svenska betydelse, publikintresse, kulturpolitiska konsekvenser, priser och utmärkelser, dödsfall bland betydande kulturpersoner. Obetydliga kändisnyheter, skvaller och PR ska få lågt värde.',
    weights: { newsValue: 0.3, mediaImpact: 0.22, velocity: 0.12, swedishRelevance: 0.16, developmentPotential: 0.06, sourceReliability: 0.06, urgency: 0.08 },
    mediaBaseline: 3,
  },
  utrikes: {
    label: 'Utrikes',
    subcategories: ['Politik', 'Konflikter', 'Diplomati', 'Katastrofer', 'Samhälle', 'Val', 'Migration', 'Klimat', 'Terror'],
    criteria: 'Värdera geopolitisk betydelse, humanitära konsekvenser (döda, skadade, fördrivna), risk för eskalering, påverkan på Sverige, Norden och EU, svenskar inblandade, och internationella maktförskjutningar.',
    weights: { newsValue: 0.32, mediaImpact: 0.18, velocity: 0.12, swedishRelevance: 0.12, developmentPotential: 0.1, sourceReliability: 0.06, urgency: 0.1 },
    mediaBaseline: 6,
  },
  ekonomi: {
    label: 'Ekonomi',
    subcategories: ['Börs', 'Näringsliv', 'Företag', 'Handel', 'Privatekonomi', 'Arbetsmarknad', 'Makroekonomi', 'Penningpolitik', 'Bostad'],
    criteria: 'Värdera ekonomiska konsekvenser för hushåll, företag och statsfinanser, marknadspåverkan, räntebeslut, varsel och uppsägningar, stora svenska bolag, konkurser, makrodata och oväntade avvikelser från prognoser.',
    weights: { newsValue: 0.3, mediaImpact: 0.16, velocity: 0.12, swedishRelevance: 0.18, developmentPotential: 0.08, sourceReliability: 0.08, urgency: 0.08 },
    mediaBaseline: 3,
  },
  sport: {
    label: 'Sport',
    subcategories: ['Fotboll', 'Ishockey', 'Vintersport', 'Friidrott', 'Motorsport', 'Tennis', 'Golf', 'Handboll', 'Övrigt', 'Idrottspolitik'],
    criteria: 'Värdera svenska framgångar och misslyckanden, mästerskap och finaler, stora övergångar, skador på stjärnor, rekord, dopning och skandaler, samt idrottens samhällsfrågor. Vanliga ligaresultat utan särskild betydelse får lägre värde.',
    weights: { newsValue: 0.3, mediaImpact: 0.18, velocity: 0.12, swedishRelevance: 0.2, developmentPotential: 0.06, sourceReliability: 0.04, urgency: 0.1 },
    mediaBaseline: 3,
  },
};

export const CATEGORY_KEYS = Object.keys(CATEGORIES);

export const REGIONS = {
  SE: 'Sverige', NO: 'Norden', DK: 'Norden', FI: 'Norden', IS: 'Norden',
  GB: 'Europa', DE: 'Europa', FR: 'Europa', ES: 'Europa', IT: 'Europa', NL: 'Europa', BE: 'Europa', PL: 'Europa', UA: 'Europa', RU: 'Europa', EU: 'Europa', AT: 'Europa', CH: 'Europa', IE: 'Europa', PT: 'Europa', GR: 'Europa', EE: 'Europa', LV: 'Europa', LT: 'Europa',
  US: 'Nordamerika', CA: 'Nordamerika', MX: 'Latinamerika', BR: 'Latinamerika', AR: 'Latinamerika',
  CN: 'Asien', JP: 'Asien', IN: 'Asien', KR: 'Asien', TW: 'Asien', HK: 'Asien', SG: 'Asien',
  IL: 'Mellanöstern', PS: 'Mellanöstern', IR: 'Mellanöstern', QA: 'Mellanöstern', SA: 'Mellanöstern', TR: 'Mellanöstern', LB: 'Mellanöstern', SY: 'Mellanöstern',
  ZA: 'Afrika', NG: 'Afrika', KE: 'Afrika', EG: 'Afrika',
  AU: 'Oceanien', NZ: 'Oceanien', INT: 'Internationellt',
};
export const regionOf = (cc) => REGIONS[(cc || '').toUpperCase()] || 'Övrigt';
