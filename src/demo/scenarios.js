// SIMULERADE NYHETER – används endast i demonstrationsläget (DEMO_MODE=1).
// Alla medier, orter och personer är fiktiva. t = minuter relativt demostart (negativt = redan publicerat).
export const DEMO_SOURCES = [
  { key: 'riks', name: 'Riksnytt (demo)', country: 'SE', language: 'sv', categories: ['inrikes', 'utrikes', 'ekonomi'], priority: 1, reliability: 90, importance: 90, source_kind: 'general', media_group: 'Riksnytt' },
  { key: 'kvall', name: 'Kvällsbladet (demo)', country: 'SE', language: 'sv', categories: ['inrikes', 'kultur', 'sport'], priority: 1, reliability: 75, importance: 88, source_kind: 'general', media_group: 'Kvällsbladet' },
  { key: 'morgon', name: 'Morgontidningen (demo)', country: 'SE', language: 'sv', categories: ['inrikes', 'ekonomi', 'kultur'], priority: 1, reliability: 88, importance: 85, source_kind: 'general', media_group: 'Morgontidningen' },
  { key: 'lokal', name: 'Norrviks-Kuriren (demo)', country: 'SE', language: 'sv', categories: ['inrikes'], priority: 2, reliability: 82, importance: 45, source_kind: 'local', media_group: 'Kuriren' },
  { key: 'syd', name: 'Sydposten (demo)', country: 'SE', language: 'sv', categories: ['inrikes'], priority: 2, reliability: 82, importance: 60, source_kind: 'general', media_group: 'Sydposten' },
  { key: 'affar', name: 'Affärsdagen (demo)', country: 'SE', language: 'sv', categories: ['ekonomi'], priority: 1, reliability: 88, importance: 75, source_kind: 'specialist', media_group: 'Affärsdagen' },
  { key: 'sporten', name: 'Sportsidan (demo)', country: 'SE', language: 'sv', categories: ['sport'], priority: 2, reliability: 78, importance: 70, source_kind: 'specialist', media_group: 'Sportsidan' },
  { key: 'myndighet', name: 'Läkemedelsmyndigheten (demo)', country: 'SE', language: 'sv', categories: ['inrikes'], priority: 1, reliability: 97, importance: 70, source_kind: 'official', media_group: 'Myndighet' },
  { key: 'polis', name: 'Polismyndigheten (demo)', country: 'SE', language: 'sv', categories: ['inrikes'], priority: 1, reliability: 96, importance: 65, source_kind: 'official', media_group: 'Polisen-demo' },
  { key: 'global', name: 'Global Herald (demo)', country: 'GB', language: 'en', categories: ['utrikes', 'ekonomi'], priority: 1, reliability: 90, importance: 90, source_kind: 'general', media_group: 'Herald' },
  { key: 'tribune', name: 'Atlantic Tribune (demo)', country: 'US', language: 'en', categories: ['utrikes', 'kultur'], priority: 2, reliability: 88, importance: 85, source_kind: 'general', media_group: 'Tribune' },
  { key: 'nord', name: 'Nordavisen (demo)', country: 'NO', language: 'no', categories: ['utrikes'], priority: 2, reliability: 88, importance: 70, source_kind: 'general', media_group: 'Nordavisen' },
  { key: 'noje', name: 'Nöjesportalen (demo)', country: 'SE', language: 'sv', categories: ['kultur'], priority: 3, reliability: 60, importance: 60, source_kind: 'specialist', media_group: 'Nöjesportalen' },
];

const WIRE = 'Demobyrån'; // fiktiv nyhetsbyrå
const wire = (s) => `${s} (${WIRE})`;

export const DEMO_STORIES = [
  // 1. Stor inrikeshändelse: lokal källa först, byråtext sprids, officiellt besked, stigande dödstal
  { id: 'explosion', items: [
    { t: -40, src: 'lokal', title: 'Kraftig explosion vid industriområde i Norrvik', summary: 'En kraftig explosion inträffade på tisdagseftermiddagen vid ett industriområde i Norrvik. Räddningstjänsten är på plats med ett stort antal enheter.' },
    { t: -34, src: 'polis', title: 'Explosion i Norrvik – flera personer skadade', summary: 'Polisen bekräftar att flera personer har skadats vid en explosion på industriområdet Västra hamnen i Norrvik. Området är avspärrat.' },
    { t: -30, src: 'riks', title: wire('Explosion i Norrvik – flera skadade'), summary: wire('Flera personer har skadats i en explosion vid Västra hamnen i Norrvik, uppger polisen. Ett stort räddningspådrag pågår.') },
    { t: -29, src: 'syd', title: wire('Explosion i Norrvik – flera skadade'), summary: wire('Flera personer har skadats i en explosion vid Västra hamnen i Norrvik, uppger polisen. Ett stort räddningspådrag pågår.') },
    { t: -28, src: 'morgon', title: wire('Explosion i Norrvik – flera skadade'), summary: wire('Flera personer har skadats i en explosion vid Västra hamnen i Norrvik, uppger polisen. Ett stort räddningspådrag pågår.') },
    { t: -22, src: 'kvall', title: 'JUST NU: Stort pådrag efter explosion i Norrvik', summary: 'Vittnen berättar om en öronbedövande smäll vid Västra hamnen i Norrvik. Röken syns över hela staden.' },
    { t: 3, src: 'polis', title: 'Två personer omkomna efter explosionen i Norrvik', summary: 'Polismyndigheten bekräftar att två personer har omkommit och elva skadats vid explosionen på Västra hamnen i Norrvik. Förundersökning om allmänfarlig ödeläggelse har inletts.' },
    { t: 5, src: 'riks', title: 'Två döda och elva skadade i explosionen i Norrvik', summary: 'Två personer har omkommit och elva skadats i explosionen vid Västra hamnen i Norrvik, bekräftar polisen. En förundersökning har inletts.' },
    { t: 7, src: 'global', title: 'Two killed in industrial explosion in Swedish town of Norrvik', summary: 'Two people were killed and eleven injured when an explosion tore through an industrial area at Vastra hamnen in Norrvik, Sweden, police said.' },
    { t: 9, src: 'nord', title: 'To drept i eksplosjon i Norrvik i Sverige', summary: 'To personer er drept og elleve skadet etter en eksplosjon i et industriområde i Norrvik i Sverige, opplyser svensk politi.' },
    { t: 12, src: 'kvall', title: 'Två döda i Norrvik – det här vet vi', summary: 'Två personer har omkommit i explosionen vid Västra hamnen i Norrvik. Elva personer har förts till sjukhus.' },
  ] },
  // 2. Potentiellt underskattad: en enda trovärdig officiell källa
  { id: 'lakemedel', items: [
    { t: -15, src: 'myndighet', title: 'Akut brist på insulin – myndigheten inför ransonering i hela landet', summary: 'Läkemedelsmyndigheten inför från och med torsdag ransonering av insulin på apotek i hela Sverige efter ett produktionsstopp hos den största leverantören. Cirka 500 000 personer med diabetes kan påverkas.' },
  ] },
  // 3. Bör omprövas: lågt nyhetsvärde men stort genomslag (viralt kändisklipp)
  { id: 'viral', items: [
    { t: -50, src: 'noje', title: 'Programledaren Kim Falk visar upp ny frisyr – fansen rasar', summary: 'Programledaren Kim Falk har bytt frisyr och bilderna på Instagram får fansen att rasa.' },
    { t: -45, src: 'kvall', title: 'Kim Falks nya frisyr – fansen rasar', summary: 'Bilderna på Instagram där Kim Falk visar sin nya frisyr har fått tusentals kommentarer.' },
    { t: -40, src: 'morgon', title: 'Därför pratar alla om Kim Falks frisyr', summary: 'Kim Falks nya frisyr har blivit en av veckans mest delade bilder på Instagram.' },
    { t: -35, src: 'syd', title: 'Kim Falk sågas efter frisyrbytet', summary: 'Kim Falk delade bilder på sin nya frisyr på Instagram – och fansen rasar.' },
    { t: -32, src: 'riks', title: 'Kim Falks frisyr engagerar tusentals', summary: 'Programledaren Kim Falks nya frisyr har fått stor spridning på Instagram.' },
    { t: -30, src: 'tribune', title: 'Swedish TV host Kim Falk new haircut goes viral', summary: 'Swedish television host Kim Falk shared photos of a new haircut on Instagram, drawing thousands of comments.' },
  ] },
  // 4. Ekonomi: centralbanken sänker räntan oväntat (specialist + allmänmedier)
  { id: 'ranta', items: [
    { t: 2, src: 'affar', title: 'Centralbanken sänker styrräntan oväntat till 1,25 procent', summary: 'Centralbanken sänker styrräntan med 0,5 procentenheter till 1,25 procent. Analytiker hade väntat sig oförändrad ränta. Kronan försvagas kraftigt.' },
    { t: 4, src: 'riks', title: 'Oväntad räntesänkning – styrräntan ned till 1,25 procent', summary: 'Centralbanken sänker styrräntan till 1,25 procent, en större sänkning än väntat. Beslutet motiveras med svag tillväxt och snabbt fallande inflation.' },
    { t: 6, src: 'morgon', title: 'Styrräntan sänks till 1,25 procent – så påverkas ditt bolån', summary: 'Centralbanken sänker styrräntan med 0,5 procentenheter. För ett hushåll med bolån på 2 miljoner kan det innebära 800 kronor lägre kostnad per månad.' },
    { t: 8, src: 'global', title: 'Swedish central bank surprises markets with half-point rate cut', summary: 'Sweden\'s central bank cut its policy rate by 50 basis points to 1.25 percent, surprising economists who had expected no change. The krona weakened.' },
    { t: 10, src: 'kvall', title: 'Räntechocken: Styrräntan sänks kraftigt', summary: 'Centralbanken sänker styrräntan till 1,25 procent. Beskedet kom som en överraskning för marknaden.' },
  ] },
  // 5. Sport: svensk VM-final
  { id: 'vm', items: [
    { t: -20, src: 'sporten', title: 'Sverige till VM-final i handboll efter dramatisk förlängning', summary: 'Sveriges herrlandslag i handboll är klart för VM-final efter seger med 31–30 mot Danmark efter förlängning. Målvakten Erik Lind räddade 18 skott.' },
    { t: -16, src: 'kvall', title: 'Sverige klart för VM-final – vann rysaren mot Danmark', summary: 'Herrlandslaget i handboll vann semifinalen mot Danmark med 31–30 efter förlängning och spelar VM-final på söndag.' },
    { t: -12, src: 'riks', title: 'Handbollslandslaget till VM-final', summary: 'Sverige besegrade Danmark med 31–30 efter förlängning i VM-semifinalen i handboll.' },
  ] },
  // 6. Utrikes: jordbävning (flerspråkig rapportering, stigande dödstal)
  { id: 'skalv', items: [
    { t: -8, src: 'global', title: 'Powerful 7.4 earthquake strikes coastal region of Kaldoria', summary: 'A magnitude 7.4 earthquake struck the coastal region of Kaldoria early on Wednesday, collapsing buildings in the port city of Varnes. At least 40 people were killed, authorities said.' },
    { t: -5, src: 'tribune', title: 'Kaldoria earthquake: at least 40 dead as buildings collapse in Varnes', summary: 'At least 40 people died after a 7.4 magnitude quake hit Kaldoria. Rescue teams are searching collapsed buildings in Varnes.' },
    { t: -3, src: 'riks', title: 'Kraftigt jordskalv i Kaldoria – minst 40 döda', summary: 'Ett jordskalv med magnituden 7,4 har drabbat kustregionen i Kaldoria. Minst 40 personer har omkommit när byggnader rasade i hamnstaden Varnes.' },
    { t: 11, src: 'global', title: 'Kaldoria quake death toll rises to 180, Swedish tourists among injured', summary: 'The death toll from the 7.4 earthquake in Kaldoria rose to 180. The Swedish foreign ministry said several Swedish tourists in Varnes were injured.' },
    { t: 13, src: 'nord', title: 'Over 180 døde etter jordskjelvet i Kaldoria', summary: 'Dødstallet etter jordskjelvet i Kaldoria har steget til over 180. Flere svenske turister er skadet i Varnes.' },
    { t: 15, src: 'kvall', title: 'Svenskar skadade i jordskalvet i Kaldoria', summary: 'Flera svenska turister har skadats i jordskalvet i Varnes, Kaldoria. Dödssiffran har stigit till 180, enligt myndigheterna.' },
  ] },
  // 7. Samma person – olika händelser (ska INTE slås samman)
  { id: 'minister-budget', items: [
    { t: -25, src: 'morgon', title: 'Finansminister Anna Berglund presenterar vårbudgeten', summary: 'Finansminister Anna Berglund presenterade på onsdagen vårändringsbudgeten med satsningar på 12 miljarder kronor på försvar och polis.' },
    { t: -21, src: 'affar', title: 'Berglunds vårbudget: 12 miljarder till försvar och polis', summary: 'Regeringens vårändringsbudget innehåller satsningar på 12 miljarder kronor. Finansminister Anna Berglund räknar med svagare tillväxt.' },
  ] },
  { id: 'minister-trafik', items: [
    { t: 14, src: 'kvall', title: 'Anna Berglund inblandad i trafikolycka – lindrigt skadad', summary: 'Finansminister Anna Berglund var på torsdagsmorgonen inblandad i en trafikolycka på E4 utanför Uppsala. Hon fördes till sjukhus med lindriga skador.' },
    { t: 17, src: 'riks', title: 'Finansministern lindrigt skadad i bilolycka på E4', summary: 'Anna Berglund skadades lindrigt i en trafikolycka på E4 utanför Uppsala. Ministerns bil kolliderade med en lastbil.' },
  ] },
  // 8. Kultur: författare död (internationell betydelse)
  { id: 'forfattare', items: [
    { t: 20, src: 'morgon', title: 'Författaren Margit Ekholm är död – blev 88 år', summary: 'Författaren Margit Ekholm, vars romaner översatts till över 40 språk, har avlidit 88 år gammal. Hon tilldelades Nordiska rådets litteraturpris 1979.' },
    { t: 24, src: 'tribune', title: 'Margit Ekholm, Swedish novelist translated into 40 languages, dies at 88', summary: 'Swedish author Margit Ekholm, whose novels were translated into more than 40 languages, has died at 88.' },
  ] },
  // 9. Bortsorteras: reklam, opinion, service
  { id: 'reklam', items: [{ t: -10, src: 'kvall', title: 'Annons: Så sparar du 3 000 kronor på elräkningen – i samarbete med Elbolaget', summary: 'Sponsrat innehåll i samarbete med Elbolaget. Använd rabattkod SPARA.' }] },
  { id: 'opinion', items: [{ t: -18, src: 'morgon', title: 'Krönika: Varför ingen längre orkar med vintern', summary: 'Vintern är lång och mörk, och det är dags att vi pratar om det.' }] },
  { id: 'horoskop', items: [{ t: -60, src: 'noje', title: 'Veckans horoskop: Det här väntar dig i helgen', summary: 'Läs veckans horoskop för alla stjärntecken.' }] },
  // 10. Lokal nyhet utan bredare relevans
  { id: 'lokal-lopp', items: [{ t: -55, src: 'lokal', title: 'Rekordmånga anmälda till Norrviks vårlopp', summary: 'Över 400 löpare har anmält sig till årets vårlopp i Norrvik, vilket är rekord.' }] },
];
