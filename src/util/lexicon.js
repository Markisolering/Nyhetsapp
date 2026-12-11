// Litet flerspråkigt begreppslexikon (sv/no/da/en/de/fi) för vanliga nyhetsbegrepp.
// Gör att händelser kan matchas över språkgränser även utan AI (AI-lagret ger dessutom engelska nyckelord).
const GROUPS = {
  explosion: 'explosion explosionen explosioner eksplosjon eksplosjonen eksplosion explosions blast räjähdys detonation',
  earthquake: 'jordskalv jordskalvet jordbävning jordbävningen jordskjelv jordskjelvet jordskælv earthquake quake erdbeben maanjäristys skalv',
  killed: 'döda dödade omkom omkomna dödsoffer drept døde dræbt killed dead died death deaths tote kuoli dödats dödsfall',
  injured: 'skadade skadad skadades skadet skadde injured wounded hurt verletzte loukkaantui',
  shooting: 'skjuten skjutits skottlossning skottlossningen skyting skudd shooting shot schießerei ammuskelu',
  stabbing: 'knivhuggen knivhuggits knivskuren knivstukket stabbed stabbing messerangriff puukotus',
  fire: 'brand branden brann brannen fire blaze feuer tulipalo',
  arrest: 'gripen gripits anhållen häktad pågrepet anholdt arrested detained festgenommen pidätettiin',
  ratecut: 'räntesänkning sänker sänkte sänks rentekutt cut cuts lowered senkt',
  rate: 'styrräntan styrränta räntan ränta renten rente rate rates interest zins korko',
  centralbank: 'centralbanken riksbanken sentralbanken nationalbanken centralbank fed ecb zentralbank keskuspankki',
  layoffs: 'varsel varslar varslas uppsägningar permitteringar oppsigelser fyringer layoffs cuts jobs entlassungen irtisanomiset',
  election: 'val valet valresultat valg valget election elections wahl vaalit',
  war: 'krig kriget krigen war krieg sota',
  attack: 'attack attacken anfall angrep angreb angriff hyökkäys strike strikes',
  aid: 'stöd stödpaket stödpaketet bistånd hjelp støtte aid support package hilfe tuki',
  summit: 'toppmöte toppmötet toppmøte topmøde summit gipfel huippukokous',
  resign: 'avgår avgick avgang går resigns resigned resignation rücktritt eroaa',
  death: 'död dör avliden avled døde døren dies died death verstorben kuoli',
  final: 'final finalen finale final',
  win: 'vann vinner seger segern vant vandt won win victory beat besegrade sieg voitti',
  transfer: 'värvar värvning klar signs signed overgang transfer wechsel siirto',
  budget: 'budget budgeten budsjett budsjettet budget haushalt budjetti',
  accident: 'olycka olyckan trafikolycka bilolycka ulykke trafikkulykke accident crash collision unfall onnettomuus kolliderade',
  shortage: 'brist bristen mangel shortage shortages knappheit pula ransonering rationing',
  report: 'rapport kvartalsrapport resultat rörelseresultat earnings profit results quarter kvartal',
  hospital: 'sjukhus sykehus hospital krankenhaus sairaala',
  police: 'polisen polis politiet politi police polizei poliisi',
  government: 'regeringen regjeringen regeringen government regierung hallitus',
  minister: 'minister ministern statsrådet statsråd',
  tourists: 'turister turisterna tourists touristen turistit',
};
const MAP = new Map();
for (const [concept, words] of Object.entries(GROUPS)) for (const w of words.split(/\s+/)) if (w && !MAP.has(w)) MAP.set(w, concept);
export function concept(token) { return MAP.get(token) || null; }

// Räkneord -> siffror (vanliga i rubriker)
const NUMWORDS = { två: 2, tre: 3, fyra: 4, fem: 5, sex: 6, sju: 7, åtta: 8, nio: 9, tio: 10, elva: 11, tolv: 12, to: 2, fire: 4, syv: 7, åtte: 8, ni: 9, ti: 10, elleve: 11, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
export function numberWord(t) { return NUMWORDS[t] ?? null; }
