// TESTDATA (fiktiva händelser) för utvärdering av händelsegruppering. Visas aldrig i gränssnittet.
// Varje artikel har en facitetikett "event". Innehåller medvetna fällor:
// samma ort/person/organisation i olika händelser, samt samma händelse på olika språk.
import { DEMO_STORIES } from '../../src/demo/scenarios.js';

const extra = [
  { id: 'skjutning-hamnstad', items: [
    { t: 0, src: 'polis', title: 'Man skjuten i Hamnstad – allvarligt skadad', summary: 'En man i 30-årsåldern har skjutits i stadsdelen Östervik i Hamnstad. Han fördes till sjukhus med allvarliga skador. Ingen är gripen.' },
    { t: 6, src: 'kvall', title: 'Skottlossning i Hamnstad – man allvarligt skadad', summary: 'Larmet om skottlossning i Östervik kom strax efter klockan 21. En man har förts till sjukhus.' },
    { t: 15, src: 'syd', title: 'Man skjuten i Östervik i Hamnstad', summary: 'Polisen har inlett en förundersökning om försök till mord efter skottlossningen i Östervik i Hamnstad.' },
  ] },
  { id: 'kniv-hamnstad', items: [
    { t: 30, src: 'syd', title: 'Kvinna knivhuggen i centrala Hamnstad', summary: 'En kvinna har knivhuggits på Storgatan i centrala Hamnstad. Hennes skador beskrivs som lindriga.' },
    { t: 36, src: 'kvall', title: 'Kvinna knivskuren i Hamnstad – man gripen', summary: 'En man har gripits misstänkt för att ha knivhuggit en kvinna på Storgatan i Hamnstad.' },
  ] },
  { id: 'eu-stod', items: [
    { t: 0, src: 'riks', title: 'EU-ledarna enades om stödpaket till Ukraina på 50 miljarder euro', summary: 'EU:s stats- och regeringschefer enades vid toppmötet i Bryssel om ett stödpaket till Ukraina på 50 miljarder euro.' },
    { t: 4, src: 'global', title: 'EU leaders agree 50 billion euro aid package for Ukraine', summary: 'European Union leaders meeting in Brussels agreed a 50 billion euro support package for Ukraine.' },
    { t: 9, src: 'morgon', title: 'Klart: Ukraina får 50 miljarder euro från EU', summary: 'Efter långa förhandlingar i Bryssel klubbade EU-toppmötet stödpaketet till Ukraina.' },
  ] },
  { id: 'hamnstad-if-match', items: [
    { t: 0, src: 'sporten', title: 'IF Hamnstad vann derbyt mot Kustens BK med 2–0', summary: 'IF Hamnstad besegrade Kustens BK med 2–0 inför 18 000 åskådare. Målen gjordes av Leo Ahl och Sami Berg.' },
    { t: 10, src: 'kvall', title: 'Derbysegern: IF Hamnstad slog Kustens BK', summary: 'IF Hamnstad vann derbyt med 2–0 efter mål av Leo Ahl och Sami Berg.' },
  ] },
  { id: 'hamnstad-if-varvning', items: [
    { t: 40, src: 'sporten', title: 'IF Hamnstad värvar anfallaren Jonas Holm', summary: 'IF Hamnstad har skrivit ett treårskontrakt med anfallaren Jonas Holm, som kommer från en dansk klubb.' },
    { t: 46, src: 'syd', title: 'Klart: Jonas Holm klar för IF Hamnstad', summary: 'Anfallaren Jonas Holm har skrivit på för IF Hamnstad. Kontraktet sträcker sig över tre år.' },
  ] },
  { id: 'nordbil-varsel', items: [
    { t: 0, src: 'affar', title: 'Nordbil varslar 1 200 anställda i Göteborg', summary: 'Biltillverkaren Nordbil varslar 1 200 anställda vid fabriken i Göteborg på grund av minskad efterfrågan på elbilar.' },
    { t: 3, src: 'global', title: 'Swedish carmaker Nordbil to cut 1,200 jobs in Gothenburg', summary: 'Nordbil said it would cut 1,200 jobs at its factory in Gothenburg as demand for electric cars slows.' },
    { t: 8, src: 'riks', title: 'Varsel på Nordbil: 1 200 jobb bort i Göteborg', summary: 'Nordbil varslar 1 200 personer i Göteborg. Fackförbundet kallar beskedet ett hårt slag.' },
  ] },
  { id: 'nordbil-rapport', items: [
    { t: 60, src: 'affar', title: 'Nordbils rörelseresultat steg till 6,2 miljarder kronor', summary: 'Nordbils rörelseresultat för tredje kvartalet steg till 6,2 miljarder kronor, bättre än analytikernas förväntningar.' },
  ] },
];

export const EVAL_STORIES = [...DEMO_STORIES, ...extra];
