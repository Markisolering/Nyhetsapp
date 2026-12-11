# Nyhetsradar

AI-driven nyhetsbevakning och redaktionellt beslutsstöd för en svensk nyhetsbyrå. Systemet samlar in nyheter dygnet runt, grupperar artiklar till **nyhetshändelser**, mäter mediegenomslag och värderar varje händelse. Det hjälper redaktionen att upptäcka viktiga nyheter tidigt, sortera bort brus och hitta nyheter som riskerar att underskattas.

Nyhetsradar är ett beslutsstöd. Den skriver inga nyhetstexter och publicerar aldrig något automatiskt.

## Snabbstart

```bash
npm install
cp .env.example .env        # lägg in ANTHROPIC_API_KEY för att aktivera AI-lagret
npm start                   # http://localhost:8080 – riktiga flöden, drygt 100 startkällor
npm run demo                # demonstrationsläge med simulerade nyheter (separat databas)
npm test                    # 34 tester
npm run eval                # mäter händelsegruppering och värdering på ett märkt testset
```

Du behöver Node.js 22.13 eller senare. Databasen är inbyggd (`node:sqlite`), så inga externa tjänster krävs. Drift med Docker: `docker compose up -d`. Utan Docker finns en systemd-enhet i `deploy/`.

**Demonstrationsläge** (`DEMO_MODE=1`): fiktiva medier publicerar fiktiva händelser enligt ett tidsschema. Läget använder en egen databasfil, och varje sida visar en gul banderoll: ”SIMULERADE NYHETER”. Det vanliga läget hämtar bara riktiga flöden.

## Arkitektur

```
 Källor (RSS/Atom/RDF, JSON Feed, licensierade API:er, HTML utan RSS, WebSub-push)
   │  schemaläggare: intervall per prioritet, ETag/If-Modified-Since, backoff, robots.txt
   ▼
 articles (status = bearbetningskö: new → triaged → clustered)
   │ 1  Regler: exakta dubbletter, reklam, opinion, clickbait, service, rättelser, dementier
   │ 2  Billig AI (batchar om 20) eller heuristik: kategori, underkategori, svensk rubrik,
   │    engelska nyckelord, entiteter, länder, preliminärt nyhetsvärde.
   │    Byråtext som redan analyserats återanvänds, så den kostar inget nytt AI-anrop.
   │ 2b Embeddings + entiteter + innehållsord + MinHash → händelse (ny / samma / nya uppgifter / upprepning / byråkopia)
   ▼
 events ── 4  Statistik: medier, självständiga redaktioner, ursprungskällor, länder, hastighet, trend,
   │          normalisering mot kategorins fördelning
   │      3/5 Fördjupad AI-analys av nya eller betydelsefulla händelser, och ny analys vid förändring
   │          (kostnadstak per timme, debounce)
   │      Poängsättning → prioritet, kvadrant, bortsortering, historik, varningar
   ▼
 REST-API + Server-Sent Events → webbgränssnitt (live, ljust/mörkt, responsivt)
```

| Modul | Ansvar |
|---|---|
| `src/ingest/` | Schemaläggare, insamlingsmetoder (`collectors.js`, utbyggbart register), flödestolkning, OPML, WebSub, robots.txt |
| `src/pipeline/rules.js` | Regelbaserad filtrering och reservklassning |
| `src/pipeline/triage.js` | Steg 1–2: dubbletter och billig AI-kategorisering i batch |
| `src/pipeline/embed.js` | Embeddings: `local` (offline, flerspråkig feature hashing) eller `voyage` |
| `src/pipeline/cluster.js` | Händelsegruppering med ett vektorindex i minnet och embeddings lagrade i SQLite |
| `src/pipeline/metrics.js` | Mediegenomslag, oberoende, spridningshastighet, trend |
| `src/pipeline/assess.js` | Fördjupad AI-värdering med källspårning |
| `src/pipeline/scoring.js` | Sammanvägd prioritet, kvadranter, bortsortering, historik |
| `src/pipeline/alerts.js` | Varningar med dubblettspärr |
| `src/pipeline/feedback.js` | Redaktionell återkoppling och inlärda justeringar |
| `src/analysis/` | Analys av missade nyheter, fördröjning, drift- och kostnadsstatistik |
| `src/api/` | REST, SSE, WebSub-callback |
| `public/` | Webbgränssnitt i ren JavaScript, utan byggsteg |

## Kategorier

Det finns exakt fem huvudkategorier: Inrikes, Kultur/nöje, Utrikes, Ekonomi och Sport, plus vyn **Alla**. Varje kategori har egna underkategorier, egna värderingskriterier som AI:n får med i sin instruktion, egna standardvikter, en normalnivå för mediegenomslag och egna varningströsklar (`src/categories.js`). En händelse kan tillhöra flera kategorier men visas en gång i flödet.

## Nyhetsvärdering

Varje händelse får sju värden mellan 0 och 100:

| Dimension | Källa |
|---|---|
| Inneboende nyhetsvärde | AI (fördjupad analys), annars billig AI eller heuristik |
| Mediegenomslag | Statistik: viktade unika medier, länder, mix av specialist- och allmänmedier, percentil inom kategorin |
| Spridningshastighet | Statistik: nya medier per tidsenhet och trend |
| Svenskrelevans | AI eller heuristik |
| Utvecklingspotential | AI eller heuristik |
| Källsäkerhet | Källornas tillförlitlighet, oberoende bekräftelser och officiella källor, vägt mot AI-bedömningen |
| Brådska | AI eller heuristik, klingar av med tiden sedan senaste betydelsefulla uppdatering |

Dimensionerna vägs ihop per kategori till en **redaktionell prioritet** (0–100). Vikterna går att justera under *Inställningar*. Några regler gäller ovanpå viktningen:

- **En enskild trovärdig källa räcker.** Högt nyhetsvärde från en pålitlig källa ger hög prioritet även utan mediegenomslag.
- **Aktualitet räknas från senaste betydelsefulla uppdatering**, inte från senaste artikel. En gammal nyhet hamnar därför inte överst bara för att ytterligare ett medium publicerar samma sak.
- **Spridning är inte bekräftelse.** Byråtext som återpubliceras räknas som spridning men inte som självständiga redaktioner. Nyhetsvärde, mediegenomslag och tillförlitlighet hålls isär.
- **Fyra kvadranter:** Prioriterad nyhet, Potentiellt underskattad, Bör omprövas och Sannolikt irrelevant.
- **Bortsortering** döljer händelser från huvudflödet utan att radera dem. De kommer tillbaka automatiskt om värdet stiger, och det skapar en varning. Vyerna *Bortsorterat* och *Ofiltrerat* visar alltid allt.
- **Redaktionens återkoppling** (8 markeringar) lagras och kan återställas. Den ger inlärda justeringar per kategori, underkategori och källa (högst ±15, med krympning mot noll vid få markeringar). AI:n får också en sammanfattning som vägledning.

## Källkritik och säkerhet

- Artikeltexter skickas till AI:n inkapslade som `<untrusted_article>` och behandlas som data, inte som instruktioner. Taggar som kan bryta inkapslingen neutraliseras.
- Varje faktauppgift i AI-sammanfattningen måste peka på artikel-id:n som skickades in. Uppgifter utan giltig källa tas bort, och antalet borttagna redovisas.
- API-nycklar finns bara på servern i `.env`. Licensierade flöden läser sina nycklar från miljövariabler (`config.authEnv`).
- Ändringar av källor och inställningar kan låsas med `ADMIN_TOKEN`.
- HTML-insamling följer robots.txt. Flöden med DTD-entiteter avvisas.

## Kostnadsoptimering

1. Regler och exakta dubbletter kostar inget.
2. Kategorisering körs med billig modell (`claude-haiku-5-5`) i batchar om 20. Byråtext som redan analyserats återanvänds.
3. Fördjupad analys (`claude-opus-5-5`) körs bara för händelser som passerar en tröskel, med tak per timme (`AI_DEEP_MAX_PER_HOUR`).
4. Mediegenomslag och spridning beräknas statistiskt, utan AI.
5. Ny analys körs bara vid betydelsefulla förändringar: nya uppgifter, myndighetsbesked, dementier, rättelser, acceleration, internationell spridning eller när antalet medier passerar vissa steg. Anropen spärras så att de inte upprepas för tätt.

Vyn *Drift* visar AI-anrop, tokens, beräknad kostnad, insamlade artiklar, kölängd, fördröjning och källhälsa. Djupanalysen använder serverns reservmodell (`fallbacks: "default"`) om huvudmodellen avböjer. Systemprompterna cachas.

Utan `ANTHROPIC_API_KEY` körs hela kedjan regelbaserat, och gränssnittet visar det tydligt. Kvaliteten är då lägre, särskilt för gruppering av artiklar på olika språk och för nyhetsvärdering.

## Mätresultat (`npm run eval`, utan AI)

Det märkta testsetet har 58 fiktiva artiklar om 20 händelser. Det innehåller medvetna fällor: samma ort, person eller klubb i olika händelser, och samma händelse på svenska, engelska och norska.

- Händelsegruppering: **precision 100 %, recall 92 %** (B-cubed). Inga felaktiga sammanslagningar. De tre missarna är engelska artiklar utan gemensamma namn eller siffror. Där behövs AI-lagrets engelska nyckelord.
- Alla tio värderingskontroller passerar. Reklam, krönika och horoskop sorteras bort. Insulinbristen från en enda officiell källa syns med prioritet ≥ 50. Det virala kändisklippet markeras ”Bör omprövas”. TT-kopior räknas inte som oberoende redaktioner.
- Fördröjning: ett test mot en lokal flödesserver visar att schemaläggaren hittar en ny artikel inom källans intervall. Intervallen är 60 s (prioriterade källor), 150 s (normala) och 420 s (låga) med ±10 % spridning. Uppmätt fördröjning per nivå visas i *Drift* och *Analys*.

## Begränsningar och nästa steg

- **Startlistan med flöden** (`src/seed/sources.js`, drygt 100 källor) är sammanställd men inte provhämtad från utvecklingsmiljön, eftersom nätverket där bara tillåter vissa värdar. Flöden som har flyttat markeras som *Trasig* eller *Fel* i källhälsovyn och rättas där. Fler källor importeras med OPML.
- AI-lagret är testat mot en simulerad modell med samma schema. Kör `npm run eval` med API-nyckel för att mäta kvaliteten mot den riktiga modellen.
- Nyhetsbyråns licensierade flöde finns som mall (inaktiverad). Ange avtalad endpoint och nyckel för att aktivera den.
- Skalning: SQLite i WAL-läge, samtidiga hämtningar (`FETCH_CONCURRENCY`) och ett vektorindex i minnet för aktiva händelser räcker för tusentals källor på en server. För flera servrar eller mycket stora volymer kan databasen bytas mot PostgreSQL med pgvector, och kön mot en extern kö. Modulgränserna är förberedda för det.
- Embeddings: lokal metod som standard. `EMBEDDING_PROVIDER=voyage` ger flerspråkiga modellembeddings.
