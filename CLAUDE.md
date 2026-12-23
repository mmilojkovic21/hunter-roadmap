# Hunter Roadmap: uputstvo za Claude

Lokalna aplikacija za učenje u Solo Leveling stilu (rangovi E→S, XP, nivoi, niz dana, mapa veština, testovi).
Univerzalna: sadržaj dolazi iz paketa (format `hunter-pack/1`), pa radi za bilo koju oblast.
Vlasnik je Miljan, .NET full stack programer koji kroz ovaj projekat uči i sprema se za intervjue.
Projekat je ujedno portfolio, pa kod mora biti čist i lako objašnjiv na intervjuu.

## Stack i struktura

- `api/src/Hunter.Core`: čista pravila (LevelRules, RankRules, ChapterRules, QuizGrader, StreakRules, DailyQuestRules, PenaltyRules, FreePointRules, BossRules) i format paketa (PackReader, PackValidator). **Bez NuGet zavisnosti.**
- `api/src/Hunter.Api`: ASP.NET Core 10 minimal API. `Endpoints.cs` (rute), `Contracts.cs` (DTO ugovor), `Services/` (PackCatalog, PackImporter, ProgressService), `Data/HunterDb.cs` (EF Core + Npgsql).
- `api/tests/Hunter.Core.Tests`: xUnit testovi za Core.
- `api/tests/Hunter.Api.Tests`: integracioni testovi (`WebApplicationFactory<Program>` + Testcontainers PostgreSQL, primer paket kao seed). Traže pokrenut Docker.
- `web/e2e/*.e2e.ts`: Playwright E2E testovi (Playwright-ov Chromium: `npx playwright install chromium`); tačne odgovore čitaju iz `packs/fullstack-dotnet/chapters.json`. Za UI izmene (animacije, tokovi sa klikom) proveri i `tools/e2e.sh`.
- `web/`: React 19, Vite 8, TypeScript 7 (strict; nativni `tsc`, nema stari tsserver, pa VS Code traži proširenje „TypeScript Native Preview”), TanStack Query 5, React Router 7, react-markdown. Stil je u `src/styles.css` (CSS promenljive po temi, `[data-theme]`, `[data-glow]`).
- `packs/<id>/pack.json + chapters.json`: uvoze se pri pokretanju API-ja. `examples/`: primer paket van IT-a.
- `content/fullstack-dotnet/src/region-*.md` (puna poglavlja) i `vodic-*.md` (test i pitanja sa intervjua za poglavlja PDF vodiča) → `tools/build_pack.sh fullstack-dotnet` → `packs/fullstack-dotnet`. Posle izmene sadržaja povećaj `version` u `tools/make_pack.py`, inače API ne uvozi paket ponovo.
- `docker-compose.yml`: db (postgres:17, bez izloženog porta), api, web (nginx na :8088, proksi `/api` → api:8080).

## Komande

```bash
docker compose up --build                 # cela aplikacija, http://localhost:8088
tools/dev.sh                              # razvoj: baza :5433 + dotnet watch :8080 + Vite :5173
cd api && dotnet build && dotnet test     # backend + testovi
cd web && npm run build && npm test       # tsc + vite build, vitest
tools/build_pack.sh fullstack-dotnet      # sadržaj → paket (Python 3)
tools/e2e.sh                              # E2E (Playwright, Chrome) nad svežom instancom na :8099
```

Posle svake izmene pokreni build i testove dela koji si menjao. Zadatak nije gotov dok oni ne prođu.

## Pravila

- **Pravila igre idu u `Hunter.Core`** kao čiste funkcije sa testovima. Endpointi i servisi ih samo pozivaju.
- **Ugovor:** svaka izmena u `Contracts.cs` ide uz istu izmenu u `web/src/api.ts`.
- **Tačni odgovori testa nikad ne idu frontendu pre predaje** (`PublicQuestion` nema `Correct` ni `Why`).
- **XP je događaj** (`XpEvent`). Ukupan XP, nivo i niz dana se računaju iz događaja, ne čuvaju se kao broj. Isti korak se ne naplaćuje dvaput (jedinstven indeks na `StepCompletion`).
- **Bez MediatR-a i AutoMapper-a** (komercijalne licence; nisu potrebni). Endpoint → servis → `HunterDb`.
- **DI:** singleton ne sme da drži scoped servis; `PackCatalog` pravi svoj scope (captive dependency).
- **Paketi su nepouzdan ulaz:** sve prolazi kroz `PackValidator`. Markdown se prikazuje bez sirovog HTML-a.
- **Svaki tekst u UI-ju ide na dva jezika:** `tr("srpski", "english")` iz `lib/i18n.ts` u web-u, `Lang.Tr(sr, en)` iz `Hunter.Core` na
  serveru. Srpski je podrazumevan. Boot ekran: `data-en` u `index.html`. Nazivi paketa: `content/fullstack-dotnet/en.json`
  (`make_pack.py` odbija nov region ili poglavlje bez prevoda). Ključ kartice je heš srpskog pitanja: ne prevoditi `Cards` pre računanja ključa.
- **Srpski tekst je latinicom.** Bez ćiriličnih slova u latiničnom tekstu (build_content.py to proverava za sadržaj).
- **Komentari objašnjavaju ZAŠTO**, uz uputnicu na poglavlje vodiča kad je to korisno (npr. „vodič, pogl. 9”).
  U `Hunter.Core` i `Endpoints.cs` komentari su na engleskom (ono što regruter i intervjuer prvo otvore; „guide, ch. 9”), ostalo na srpskom.
  README.md je na engleskom, README.sr.md na srpskom: izmene idu u oba.
- **Pristupačnost:** prava `<button>`/`<a>`, `aria-*` za radio/switch/tab, dodirne površine bar 44px, vidljiv fokus.
- Male izmene i commit-ovi po Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`).
- Pre dodavanja nove zavisnosti (NuGet ili npm) pitaj i obrazloži.

## Poznato stanje (faze 1 i 2, gotove)

- Faza 2 dodala: dnevni i kazneni zadatak, slobodni poeni, boss test regiona, animacije sistema, boot ekran, E2E testovi (`tools/e2e.sh`), `tools/dev.sh`, testovi za poglavlja vodiča (paket 1.1.0, 385 pitanja, 203 kartice).
- Radi: status, mapa, poglavlje (lekcija/dublje/vežba/kartice/izvori), test sa mešanjem opcija i objašnjenjima, biblioteka (upload .zip, aktivacija), podešavanja (4 teme, sjaj, animacije, dnevni cilj).
- Baza se pravi EF migracijama (`Data/Migrations`, `MigrateAsync` pri startu). Posle izmene modela: `dotnet ef migrations add <Ime> --project src/Hunter.Api --output-dir Data/Migrations`.
- Nalozi (faza 3, stavka 2): Identity + kolačić `hunter.auth`; `UserId` i global query filter u `HunterDb`; upload samo Admin uz antiforgery (`X-XSRF-TOKEN`).
- Stranice su `React.lazy` (main.tsx), `Suspense` je u Layout-u. Početni JS je ~354 kB; react-markdown je samo u delu ChapterPage (`components/Markdown.tsx`, ne uvoziti ga u common.tsx).

## Faza 2 (gotova)

Raditi redom; posle svake stavke build, testovi i commit.

1. ✅ **EF migracije umesto EnsureCreated.** Dodaj `Microsoft.EntityFrameworkCore.Design`, inicijalna migracija, `Database.MigrateAsync()` pri startu. Uputstvo u README za postojeću bazu: `docker compose down -v`. (vodič, pogl. 12)
2. ✅ **Integracioni testovi API-ja.** Projekat `Hunter.Api.Tests`: `WebApplicationFactory<Program>` + Testcontainers.PostgreSql. Pokriti: uvoz paketa, završetak koraka (XP samo jednom), predaju testa (prolaz/pad, prvi prolaz daje XP), aktivaciju paketa, odbijen neispravan zip. (pogl. 17)
3. ✅ **Dnevni zadatak.** Svaki dan 3–4 zadatka iz sledećih koraka, skrojeni prema `DailyGoalMinutes`. Pravila u Core-u (`DailyQuestRules`) sa testovima. Na statusu: „[ ! ] DNEVNI ZADATAK”, napredak X/4, nagrada +1 slobodan poen.
4. ✅ **Kazneni zadatak.** Ako jučerašnji dnevni zadatak nije završen, danas prvo ide ponavljanje slabih tačaka (20 min) pre nove lekcije. Uključuje se ili isključuje u podešavanjima (`PenaltyEnabled`).
5. ✅ **Slobodni poeni.** Dobijaju se za završen dnevni zadatak i za level-up; dodeljuju se statistici (fokus nedelje). Prikaz i dugme „+” na karticama statistika.
6. ✅ **Boss test regiona.** Kad su sva poglavlja regiona očišćena: 20–25 nasumičnih pitanja iz regiona, prolaz 80%, +500 XP, oznaka na mapi.
7. ✅ **Lazy rute** u React-u (`React.lazy` po stranici) da bundle padne ispod 500 kB. (pogl. 28)
8. ✅ **Animacije sistema.** (Urađeno u `components/Fx.tsx` + „Animacije sistema” u `styles.css`. Odstupanja: kašnjenja iz kanvasa sabijena na ≤1,5 s; nema katanca jer poglavlja nisu zaključana, pa novo očišćeno poglavlje samo zasvetli; „STR +1” izostavljen jer korak ne menja statistiku.) Samo CSS (`@keyframes` u `styles.css`), bez novih biblioteka. Trajanje do 1,5 s, nikad ne blokiraju klikove.
   Kad je `reduceMotion` uključen ILI je u sistemu `prefers-reduced-motion: reduce`, ostaje samo kratak fade (≤150 ms).
   Okidači dolaze iz odgovora API-ja (`XpResult.levelUp`, `TestResultView`, promena ranga na statusu), ne iz pogađanja na klijentu.
   - **Poruka sistema** (`SystemNotice` komponenta): prozor se otvara od tanke linije (scaleX pa scaleY, ~0,7 s), tekst ulazi posle. Za dnevni i kazneni zadatak i obaveštenja.
   - **Level up:** XP traka se dopuni do 100%, zasvetli (pulse), „LEVEL UP” iskoči (scale 0,6 → 1,15 → 1), pa traka kreće od nule.
   - **+XP brojevi:** posle završenog koraka „+50 XP”, „STR +1” isplivaju iznad dugmeta (translateY −70px, fade), bez modala.
   - **Ulazak u dungeon:** pre testa dve polovine kapije se razmaknu (translateX ±101%, 1,1 s), u pozadini spor rotirajući prsten.
   - **Novi rang:** romb se okrene 360°, slovo se promeni, talas svetla (scale 0,5 → 2,4, fade). Samo kad se rang zaista promeni.
   - **Otključano poglavlje:** na mapi katanac se zatrese i nestane, kartica zasvetli (border + glow). Prvo otvaranje mape posle prolaza.
   - **Plamen niza:** stalno blago treperenje (scale/rotate) i varnice dok je niz aktivan; mirniji i bleđi ako danas još nema XP-a.
   - **Boss test:** crveni bljesak preko ekrana (3×), okvir se zatrese, „HP traka” bossa se napuni, pa podaci o testu. Ide uz stavku 6.
   - **Region očišćen:** zlatni zrak preko ekrana, „DUNGEON CLEARED”, nagrade se pojavljuju jedna za drugom (+500 XP, statistika, titula). Jednom po regionu.

9. ✅ **Učitavanje aplikacije (boot).** (Overlay i stil u `web/index.html`, logika u `src/boot.ts`, vremena u `src/lib/bootTiming.ts` sa testovima; E2E u `web/e2e/boot.e2e.ts`. Ostali E2E testovi koriste kratku verziju preko fixture-a u `e2e/helpers.ts`.) Kanvas, ekran „8 · Učitavanje aplikacije (boot)”.
   - Overlay je **čist HTML/CSS u `web/index.html`** (stil u `<head>`), da se pojavi odmah, pre nego što se učita JS bundle. React ga uklanja.
   - **Puna verzija (~4 s)** pri prvom otvaranju u danu: tačka → svetla linija → otvaranje prozora sistema → redovi
     „Učitavanje statusa / Sinhronizacija dungeona / Provera dnevnog zadatka / Kalibracija ranga” sa „OK” → segmentna traka → „PRISTUP ODOBREN” (ostaje ~1 s i jednom zasvetli) → prozor se sklopi u liniju → aplikacija se otkrije.
     Vremenska linija: redovi od 1,0 s na svakih 0,3 s, traka 1,1–2,5 s, natpis 2,65 s, zatvaranje 3,6 s, otkrivanje 4,0 s.
     Datum poslednje pune verzije u `localStorage` (`hunter.boot.lastFull`).
   - **Kratka verzija (~0,6 s)** pri refresh-u istog dana: linija + „SISTEM SPREMAN_” i fade.
   - **„OK” prate stvarno učitavanje:** red se potvrđuje kad stigne odgovarajući upit (settings, status...). Overlay nestaje tek kad su
     podaci spremni I istekne minimalno trajanje. Ako API ne odgovori: „[ GREŠKA ] Sistem nedostupan” + dugme „Pokušaj ponovo”.
   - **Preskakanje:** klik, Enter ili Esc odmah završava animaciju.
   - **Tema i smanjene animacije** se čitaju iz `localStorage` keša (podešavanja još nisu stigla sa API-ja), pa boot ima boju aktivne teme.
     Uz `reduceMotion` ili `prefers-reduced-motion`: bez animacije, samo fade ≤150 ms.
   - Pristupačnost: `role="status"`; posle uklanjanja fokus ide na `<main>`.

Dizajn za stavke 3–6 postoji kao Claude Design kanvas „Hunter Roadmap — dizajn aplikacije” (ekrani Status i Podešavanja),
za stavku 8 ekran „7 · Animacije sistema”, a za stavku 9 ekran „8 · Učitavanje aplikacije (boot)” na istom kanvasu (tačne keyframes vrednosti su u njima).

## Provera sadržaja (u toku, pre stavke 2 faze 3)

Cilj: svako pitanje, odgovor, objašnjenje, karticu i lekciju paketa `fullstack-dotnet` proveriti prema pouzdanim izvorima
(Microsoft Learn, MDN, react.dev, PostgreSQL dokumentacija, OWASP...), ispraviti greške, pa onda dodati teme koje nedostaju.
Redosled: prvo provera svih regiona, pa dopune.

Postupak po regionu: pročitaj ceo `content/fullstack-dotnet/src/<fajl>.md` → izdvoj sumnjive tvrdnje → potvrdi u zvaničnoj
dokumentaciji (citat + URL) → kompajliraj i pokreni primere koda (konzolni projekat u scratchpad-u) → ispravi; važne činjenice
koje nedostaju dodaj kao kartice (test mora imati tačno 5 pitanja, kartica bar 2) i dodaj izvor uz ispravku → proveri linkove
(`curl`) → povećaj patch verziju u `tools/make_pack.py` → `tools/build_pack.sh fullstack-dotnet` → testovi i `tools/e2e.sh` →
commit `fix(sadržaj): provera <region>` sa listom ispravki. Radi se sam, region po region (paralelni agenti su skuplji).
Za poglavlja vodiča lekcija je u PDF-u (nije u repozitorijumu): proveravaju se samo pitanja i kartice.

- ✅ region 0 (`region-0.md`, paket 1.1.1): JIT pri prvom pozivu metode, `Math.Round` na paran, `StackOverflowException`
  ne može da se uhvati, `Array.Sort` nestabilan, `PriorityQueue` najmanja vrednost, BFS bez pada. Potrošnja: ~4% limita.
- ✅ region C (`region-c.md`, paket 1.1.2): HybridCache stampede samo po instanci i lokalni keš drugih instanci,
  RabbitMQ publisher confirms i uslovi za DLQ, neispravan HCL (`provider { features {} }` u jednom redu) i
  `subscription_id` od azurerm 4.0, Node 22/24 i akcije v7/v6, `id-token: write`, Gateway API i nešifrovan Secret,
  `AddMeter` za sopstvene metrike, primer za p95. Primeri provereni: C# kompajliran i pokrenut, RabbitMQ uživo,
  `terraform validate`, actionlint, kubeconform. Pomoćno: RabbitMQ sajt blokira curl, docs su na GitHub-u
  (`rabbitmq/rabbitmq-website`); u Docker-u ne pokretati `docker exec … rabbitmq-diagnostics` dok broker ne krene (kvari `.erlang.cookie`).
- ✅ region AI (`region-ai.md`, paket 1.1.3): `record` usred top-level naredbi (CS8803), `static` lokalna funkcija
  zahvata promenljivu (CS8421), MCP stdio server mora da loguje na stderr (provereno uživo), limit
  `MaximumIterationsPerRequest` (40), HNSW indeks u pgvector-u, AGENTS.md, OWASP LLM 2025 stavke, novi linkovi.
- ✅ Reference na vodič (paket 1.1.4): sve „pogl. N” u regionima 0, C, AI i Pro proverene prema PDF-u vodiča
  („Od nule do posla”, Zalihe-intervju.pdf, 20. 11. 2026, nije u repou) i tačne; dodato 29 novih referenci.
  Izvor vodiča: `../zalihe/docs/vodic/intervju.html` (git ga ignoriše, nema istorije: pre izmene kopija);
  PDF: Chrome headless `--print-to-pdf` u `Zalihe-intervju.pdf` (152 strane). Ispravljeno u izvoru i PDF-u 23. 11. 2026:
  pogl. 44 „HybridCache (.NET 9+)” (radi i na starijim, zaštita od stampede-a samo po instanci);
  pogl. 44 sticky sessions za SignalR trebaju na više servera i uz Redis backplane, osim WebSockets-only + SkipNegotiation
  ili Azure SignalR; pogl. 15 tabela OWASP prati listu 2021 (u 2025 SSRF je u A01, nove su A03 Supply Chain i
  A10 Exceptional Conditions); pogl. 38 akcije `@v4` su zastarele (v7/v6/v7).
- ✅ region Pro (`region-pro.md`, paket 1.2.4): MediatR Community licenca (< 5 mil. $), OWASP 2025 predstavljen
  nov. 2025, shadcn/ui od jula 2026. podrazumevano Base UI, Next.js 16 i Cache Components, Daily Scrum po Scrum Guide-u.

## Pune lekcije za poglavlja vodiča (u toku, zahtev 23. 11. 2026)

Svih 49 poglavlja vodiča dobija u aplikaciji punu lekciju, „Dublje”, vežbu, pitanja i izvore, na osnovu vodiča,
provereno u najnovijim zvaničnim izvorima; greške nađene usput ispravljaju se i u `intervju.html` (pa novi PDF).
- Format: blok u `vodic-*.md` sa frontmatter-om `id`, `subtitle`, `minutes` i sekcijama kao region
  (`## Pojmovi`, `## Dublje`, `## Lab`, `## Pitanja sa intervjua`, `## Test`, `## Izvori`). Blok sa `## Pojmovi`
  je pun i prolazi istu validaciju kao region; bez nje ostaje samo test i pitanja (lekcija u PDF-u).
  Puno poglavlje nema `externalRef` (to znači „lekcija van aplikacije”). Postojeći test i pitanja se zadržavaju i proveravaju.
- Postupak po delu: pročitaj poglavlje u PDF-u → proveri tvrdnje (izvor + URL) → kod iz lekcije i vežbe pokreni →
  napiši blok → proveri linkove → verzija → build, testovi, e2e → commit.
- „Dublje” u 31 poglavlje dodataka (nisu ga imala): ✅ region 0, ✅ C (paket 1.2.2), ✅ AI (1.2.3), ✅ Pro (1.2.4)
- ✅ Deo I: 1, 2 (paket 1.2.0)
- ✅ Deo II temelji: 3–7 (paket 1.2.1; u vodiču ispravljeno: .NET 11 i kraj .NET 8/9, STS dve godine, LOH 85.000 B)
- ✅ Deo II srednji: 8–12 (paket 1.2.5; u vodiču ispravljen SQL iz EF-a: LIKE umesto strpos)
- ✅ Deo II napredni: 13–17 (paket 1.2.6; u vodiču: Repeatable Read u Postgresu sprečava fantome, PKCE po RFC 9700)
- ✅ Deo II: 18, 19 (paket 1.2.7; pogl. 18 provereno na kodu i testovima Zaliha, uz eksperiment bez `FOR UPDATE`;
  u vodiču pogl. 19: prioritet konfiguracije sa argumentima komandne linije, spojeno dvostruko „Rate limiting?”)
- ✅ Deo III temelji: 20–23 (paket 1.2.8; najnovije: React 19.3, TypeScript 7.0 (Go, jul 2026.), Node 24 sa type stripping-om;
  u vodiču: primitivni tipovi JS-a, TDZ za let/const, `strict` podrazumevan od TS 6.0, kaskada sa @layer)
- ✅ Deo III srednji: 24–27 (paket 1.2.10; kod iz lekcija proveren sa TS 7 nad tipovima React 19.3, React Router 7.18, TanStack Query 5;
  podrazumevane vrednosti Query-ja pročitane iz izvornog koda; u vodiču: `<Context value>` umesto `.Provider`)
- ✅ Deo III: 28–31 (paket 1.2.11; pogl. 30 provereno na kodu i testovima Zaliha; Vitest/RTL/MSW 3 i Zustand 5 pokrenuti;
  ispravljeno: React Router 8 (jun 2026., bez `react-router-dom`) u pogl. 26, `SubmitEvent` umesto zastarelog `FormEvent`
  u pogl. 27; u vodiču pogl. 30: prodaja je porudžbina (`useCreateOrder`), novo ime testa, Zustand 5 selektor sa novim
  objektom = beskonačna petlja. Pogl. 42 u vodiču još opisuje prodaju kao `POST /api/items/{id}/movements`: proveriti uz 42.)
- ✅ Deo IV: 32–34 (paket 1.2.12; skripta, Git scenariji i TLS 1.3 preko openssl pokrenuti; u vodiču pogl. 33: TLS 1.3
  redosled rukovanja (razmena ključeva pre sertifikata) i kraći sertifikati: 200 dana od 15. 3. 2026., Let's Encrypt 64/45 dana.
  Pazi: red koji je tačno `=======` (oznaka konflikta) u vodic-*.md cepa blok, jer je separator `=====`.)
- ✅ Deo IV: 35–37 (paket 1.2.13; Dockerfile, compose i Caddy ispred API-ja pokrenuti; u vodiču: Dockerfile pogl. 35 se nije gradio
  (komentar u redu sa `COPY`/`USER` je argument), compose pogl. 36 bez `POSTGRES_USER`/`POSTGRES_DB` (prijava `lib` pada),
  `expose` je samo dokumentacija, postgres:19 (izašao 19. 11. 2026); pogl. 37: sam `UseForwardedHeaders()` ne radi
  (podrazumevano `None` i veruje se samo loopback-u; .NET 10 `KnownIPNetworks`). Zalihe su ispravne.)
- ✅ Deo IV: 38, 39 (paket 1.2.14; workflow iz vodiča i lekcije prošao actionlint, akcije checkout v7, setup-dotnet v6,
  setup-node v7 i dalje najnovije; health check live/ready uz ugašenu bazu i OTLP u Aspire dashboard pokrenuti;
  u vodiču nije bilo grešaka)
- ✅ Deo IV: 40, 41 (paket 1.2.15; pogl. 40 dobilo prvi blok, sa testom, provereno na kodu Zaliha (Dockerfile, deploy/, workflow,
  DEPLOY.md), bez IP-a i imena bucket-a; healthcheck sa `bash /dev/tcp` pokrenut. U vodiču pogl. 40: CI/CD postoji od 6. 11. 2026
  (push na main/dev, SSH ključ ograničen sa `restrict,command=`), stvarni server koristi Nginx + certbot umesto Caddy-ja;
  pogl. 41 dva nova reda. Svih 49 poglavlja vodiča sada ima test: 400 pitanja, 332 kartice.)
- ✅ Deo V: 42, 43 (paket 1.2.16; pogl. 42 proveren korak po korak na kodu Zaliha: prodaja je ručna porudžbina
  (`POST /api/orders`, `OrdersController.Create` → `ManualOrderService` → `OrderMovements`, `FOR UPDATE` po redu id-ja,
  201 sa porudžbinom R-0001, SignalR posle COMMIT-a preko interceptora); kartice i test 42 prepisani (stanje sme ispod nule
  kod ručne prodaje). U vodiču: tabela i slika pogl. 42, deploy preko CI-ja; pogl. 43 priča i tabela odluka.)
- ✅ Deo VI: 44, 45 (paket 1.2.17; stampede pokrenut: `IMemoryCache.GetOrCreateAsync` 500 zahteva = 500 učitavanja,
  HybridCache 1; .NET zamke pokrenute (async void, DbContext iz dve operacije, FromSql kao parametar, CS1996, CS1612, 333);
  C# 14 `field` i extension members na .NET 10, C# 15 (union) sa .NET 11, 10. 11. 2026. U vodiču: napomena o stampede-u,
  `IgnoreQueryFilters()` uz noćno čišćenje, `Lock` tip, C# 14/15 (Zalihe ih još ne koriste).)
- ✅ Deo VI: 46, 47 (paket 1.2.18; JS iz vodiča pokrenut u Node 24, React primeri (setter 3×, stale closure, StrictMode)
  u testu sa React 19.3 i jsdom-om iz Zaliha; SQL na Postgres 19 (LEFT→INNER kroz WHERE, COUNT, RANK/DENSE_RANK, alias u WHERE),
  pet zadataka sa ivicama na .NET 10; u vodiču nije bilo grešaka. Najnovije: React 19.3.1, Next.js 16.4, React Router 8.5.)
- ✅ Deo VI: 48, 49 (paket 1.2.19; svih 49 poglavlja vodiča puno, 348 kartica; commit-i iz priča u pogl. 48 postoje u Zalihama;
  u vodiču: Daily Scrum po Scrum Guide-u 2020 (bez obavezna tri pitanja), `dotnet package list --vulnerable`, 12 novih pojmova u rečniku.)
- ✅ `vodic-1-osnove-backend.md` … `vodic-5-intervju.md` (pitanja i kartice): pregledani uz pisanje lekcija, svih 23 pitanja
  sa kodom pokrenuto (C# na .NET 10, JS u Node 24, TS sa tsc 7.0.2); grešaka nije bilo.
- ✅ dopune (odobreno i urađeno 1. 12. 2026, „sve”): dva nova dodatka sa onim što .NET oglasi traže, a vodič ne pokriva.
  - ✅ Dodatak B · Backend u .NET firmama (paket 1.2.22): B1 SQL Server i T-SQL, B2 planovi i indeksi, B3 ADO.NET i Dapper,
    B4 testiranje dublje, B5 gRPC, B6 sa .NET Framework-a na .NET. Provereno uživo: SQL Server 2025 CU11 u Docker-u
    (`--platform linux/amd64`; RCSI podrazumevano isključen, `REGEXP_LIKE` traži nivo 170 i razlikuje velika/mala slova uz CI kolaciju,
    implicitna konverzija 815 prema 27 čitanja, `DbString IsAnsi` 791 prema 3, GUID v7 NIJE rastući u SQL Server-u),
    Dapper 2.1.100 i SqlClient 8.0, NSubstitute 6.2 i xUnit v3 (uz .NET 10 SDK traži `global.json` sa Microsoft.Testing.Platform),
    gRPC 2.85 sa JSON transcoding-om (bez TLS-a `Http1AndHttp2` ne radi HTTP/2), YARP + System.Web adapteri 2.3, EF6 6.5 na .NET 10.
  - ✅ Dodatak F · Frontend u .NET firmama (paket 1.2.23): F1 Angular osnove, F2 Angular: podaci, RxJS i forme, F3 Blazor.
    Angular 22.3 projekat (bez zone.js, OnPush podrazumevan i `Default` → `Eager`, Vitest, TypeScript 6.0, HttpClient na fetch-u,
    Signal Forms `@publicApi 22.0` sa `[formField]`) i 4 Vitest testa; zamka: `whenStable()` pre `flush`-a visi zbog `httpResource`-a.
    Blazor Web App na .NET 10 u Chrome-u preko Playwright-a: streaming 0,0/0,5 s, SSR forma bez tokena 400, prerender
    učitava 2×, `[PersistentState]` 1×; šablon iz SDK 10.0.401 ima ranjiv WebAssembly.Server 10.0.12 (NU1903, popravka 10.0.15);
    bUnit 2.x (`BunitContext`, `Render<T>`). Bez `ASPNETCORE_ENVIRONMENT=Development` `dotnet run` nema `blazor.web.js`.
    Ukupno 89 poglavlja, 445 pitanja, 392 kartice. Rang u E2E `tok-igre`: 9/89 = 10% (D); na 91+ poglavlja pada ispod 10%.

 (Sistem 2.0, nalozi i Intervju arena)

Raditi redom; posle svake stavke build, testovi (i `tools/e2e.sh` za UI) i commit. Dizajn: ekran „Intervju arena” na istom kanvasu.
Materijal: kartice „Pitanja sa intervjua” iz paketa (203). Oblasti arene su statistike paketa (npr. INT/STR/AGI/VIT/PER), pa arena radi za svaki paket.

Dogovorene odluke: Sistem 2.0 izgled prvi (stranice Prijava/Registracija i arena se odmah prave u novom izgledu); nalozi odmah posle, pre arene (svaka nova tabela arene je odmah po korisniku; jedina tabela iz stavke 1, događaj preskakanja kazne, dobija `UserId` u stavci 2); intervali 1/3/7/14 dana; ponavljanje daje mali XP sa dnevnim limitom; simulacija je sa samoocenjivanjem; faza 3 ide pre faze 4 (deploy).

1. ✅ **Sistem 2.0 izgled.** Po kanvasu, ekran „9 · Sistem 2.0 (predlog izgleda)”; originalan dizajn u žanru „sistem prozora”, bez logoa,
   likova, slika ili doslovnih elemenata iz serije.
   - Paneli kao staklo: poluprovidna pozadina, dvostruki obris (spoljni sjajni + unutrašnji tanki okvir), unutrašnji sjaj.
     `backdrop-filter` samo na nekoliko velikih prozora (performanse), ne na svakoj kartici.
   - Naslovna traka prozora: uokviren `!` + centriran, razmaknut naslov velikim slovima.
   - Font Rajdhani (Google Fonts) za naslove, brojke i meni; telo teksta ostaje Inter.
   - Pozadina kao scena: mreža koja sporo klizi, vinjeta, scan linije (prekidač u podešavanjima), retko jedva primetno treperenje.
   - Brojke se odbrojavaju do nove vrednosti (XP, poeni, nagrade).
   - Status je jedan prozor „STATUS”: levo **romb ranga (zadržan)** sa slovom, broj nivoa, podaci (ime, klasa, rang, niz), segmentna XP traka;
     desno statistike kao lista sa „+” i slobodni poeni. Romb zadržava animaciju novog ranga (okret + talas).
   - Meni: velika slova, `▸` i svetleći okvir za aktivnu stavku.
   - Pravila ostaju: kontrast teksta ≥ 4,5:1 i na staklu; uz smanjene pokrete stoje mreža, treperenje, scan linije i odbrojavanje.
   - Redosled: zajednički tokeni i komponente (prozor, naslovna traka), pa Status, pa ostali ekrani; E2E testovi moraju da prođu.
   - ✅ Korak 1, zajednički delovi: font Rajdhani (`--display`), tokeni `--glass-rgb`/`--label`/`--bright` po temi, scena u Layout-u
     (`.scene`: mreža, vinjeta, scan linije), `components/Window.tsx` (`.win*`, `glass` = zamućenje samo za velike prozore),
     meni sa `▸`, postojeći paneli (`.sys`, `.card`, `.quest`, `.notice`) u staklu. Podešavanje `ScanLines` (migracija `AddScanLines`, `data-scan`).
   - ✅ Korak 2, Status: prozori „STATUS” (`StatusWindow`) i „DNEVNI ZADATAK” (`QuestWindow`, upozorenje o kazni u njemu) u `StatusPage.tsx`.
     Odbrojavanje: `lib/countUp.ts` (čista funkcija, testovi) + `useCountUp`; početna vrednost je ono što je korisnik poslednji put
     video (`useSeenNumbers`, localStorage `hunter.seen.<paket>`), pa se posle završenog koraka XP odbroji od stare vrednosti.
     Od 23. 12. 2026 na vrhu je „Sledeći korak” (`lib/nextStep.ts`, prvi nezavršen zadatak dana) i mirna traka sa rangom, nivoom,
     XP-om i nizom (`StatusTop`); prozor STATUS (podaci, statistike, poeni) je ispod. Svetli samo „Sledeći korak”, ostalo je `.win-quiet`.
   - ✅ Korak 3a, Mapa: `MapPage.tsx` sa prozorima MAPA VEŠTINA (gate-ovi), GATE (pločice, Boss gate) i DETALJI (`?c=` bira poglavlje).
     API: `RegionView.Rank` (RankRules nad poglavljima regiona), `ChapterView.StepXp` (XP po koraku).
     Od 23. 12. 2026 regioni su put koji se vodoravno skroluje (`GatePath`), a bez `?r=` se otvara region u toku (`lib/map.ts`). Dugmad `.btn` u stilu sistema. E2E `mapa.e2e.ts`.
   - ✅ Korak 3b, Dungeon test: prozor DUNGEON (poglavlje, odgovoreno, prolaz, `AnswerPips`), pitanja kao stakleni paneli
     (`QuestionCard`, deli ga boss test), „[ SISTEM ] NETAČNO · TAČAN ODGOVOR: X” posle predaje. Od 23. 12. 2026
     pitanja idu jedno po jedno (`QuestionRun`, `nextQuestion`), a server i dalje ocenjuje tek pri predaji; posle predaje su sva
     na jednoj strani. Test, borba sa bossom i simulacija nemaju glavni meni (`useFocusMode`, `html[data-focus]`).
   - ✅ Korak 3c, Poglavlje: prozor POGLAVLJE sa koracima kao karticama-tabovima (`✓ +XP`, vežba `[x/N]`, Test kao ulaz u dungeon),
     sadržaj u `.card.glass`, vežba kao čeklista (pravi checkbox, `.check-list`), desno prozor NAGRADE (iz `ChapterView.StepXp`).
     Na telefonu su koraci tanka traka sa jednim natpisom (`.step-now`), a dugme za kraj koraka stoji pri dnu (`.step-end`).
   - ✅ Korak 3d, Kazneni zadatak: `components/PenaltyDialog.tsx` (pravi `<dialog>` + `showModal()`, bljeskovi na `::backdrop`,
     `.win-red` menja promenljive boje), otvara se jednom dnevno (localStorage `hunter.penalty.seen.<paket>`), crvena tabla ga ponovo otvara.
     Pravilo: `StreakRules.Current(..., brokenOn)`; događaj `PenaltySkips` (migracija `AddPenaltySkips`), `POST /api/penalty/skip`
     (uklanja nezavršena ponavljanja; prazan zadatak se ne „završava”). E2E `kazna.e2e.ts` podmeće status preko `page.route`.
     Žeton odlaganja sa kanvasa ide uz Inventar (stavka 11). „Nove lekcije su zaključane” se ne prikazuje: lekcije nisu zaključane.
   - **Ostali ekrani po kanvasu (red „Sistem 2.0 — ostali ekrani i novi prozori”):**
     - „10 · Mapa veština”: regioni kao gate-ovi (dugmad sa rangom u rombu i % očišćeno), poglavlja kao pločice sa stanjem
       ✓ očišćeno / ▸ u toku / ○ novo, Boss gate panel na dnu regiona, desno prozor „DETALJI” sa koracima i XP-om.
       Stanje ⊘ „zaključano” sa kanvasa se ne pravi: poglavlja nisu zaključana (odluka iz faze 2).
     - „11 · Dungeon test”: gornji prozor (poglavlje, pitanje X/N, prolaz), segmentna traka napretka (zelena/crvena/aktivna),
       opcije kao staklena dugmad sa slovom, posle predaje „[ SISTEM ] TAČNO · +XP” / „NETAČNO · tačan odgovor: X” sa objašnjenjem.
       Prikaz vremena samo ako se uvede tajmer (sada ga nema). Tačni odgovori i dalje stižu tek posle predaje.
     - „12 · Poglavlje”: koraci kao sistemske kartice sa stanjem (✓ +XP, vežba [x/N]), vežba kao čeklista u stilu dnevnog zadatka,
       desno prozor „NAGRADE” (XP po koraku).
     - „13 · Kazneni zadatak”: postojeći kazneni zadatak (faza 2) se prikazuje kao **crveni prozor sistema** pri ulasku, sa 3 crvena
       bljeska (alarm) i animacijom otvaranja; lista zadataka sa [x/N] i preostalim vremenom. Dugmad: „PRIHVATI” i
       „PRESKOČI · NIZ SE PREKIDA”. **Novo pravilo** (Core, sa testovima): preskakanje odmah prekida niz i nema druge kazne.
       Uz `reduceMotion`: bez bljeskova, samo fade.
2. ✅ **Nalozi (registracija i prijava).** (Urađeno 30. 11. 2026: `IUserOwned` + `HasQueryFilter` + `StampOwner` u `HunterDb`,
   `Services/Accounts.cs` (`HttpCurrentUser`, `MySettingsAsync` sa podrazumevanim paketom, `AccountService.EnsureOwnerAsync`
   preko `/api/auth/me` + `RefreshSignInAsync`), migracija `AddAccounts` (ručno uklonjen `DeleteData` seed reda; stari redovi
   dobijaju `UserId = ''`), ključevi u volumenu `keys` (`Hunter:KeysPath`), lozinka bar 8 znakova (NIST). Frontend:
   `pages/AuthPages.tsx`, Layout čuva rute, `QueryCache` na 401 ponovo pita `/me`, boot bez prijave završi odmah.
   Testovi: `AccountTests.cs` (8), E2E `nalozi.e2e.ts`; fixture u `e2e/helpers.ts` prijavljuje `lovac@hunter.test`, a `request` = `context.request`.)
   Original: ASP.NET Core Identity (`Microsoft.AspNetCore.Identity.EntityFrameworkCore`, odobreno)
   sa `MapIdentityApi`; prijava kolačićem (HttpOnly, SameSite), ne JWT: frontend i API su na istom domenu preko nginx-a.
   - `UserId` u svim tabelama napretka (StepCompletions, XpEvents, TestAttempts, DailyQuests, StatPoints, BossAttempts, RegionClears);
     jedinstveni indeksi uključuju korisnika; `UserSettings` jedan red po korisniku (više nema `Id = 1`).
   - EF Core global query filter po prijavljenom korisniku, da nijedan upit ne može da ga zaobiđe. Integracioni test: A ne vidi napredak B.
   - Paketi su zajednički; upload i aktivacija paketa za sve: samo uloga `Admin`. Svaki korisnik bira svoj aktivni paket.
   - Registracija otvorena; bez potvrde mejlom i resetovanja lozinke za sada (nema mail servera).
   - CSRF: antiforgery se vraća na upload (kolačić sada nosi identitet); ukloniti `.DisableAntiforgery()`.
   - Migracija postojećih podataka: dosadašnji napredak dobija prvi (vlasnikov) nalog, koji je i `Admin`.
   - Frontend: stranice Prijava i Registracija, zaštićene rute, odjava u meniju; E2E se prijavljuje kroz fixture.
3. ✅ **Pravila ponavljanja (`ReviewRules` u Core-u).** (`Progress/ReviewRules.cs`: `NextInterval`, `Replay`, `BuildQueue`,
   `ReadinessPercent`, `CardKey` = id poglavlja + 12 heks znakova SHA-256 teksta pitanja; „Znao sam” za novu karticu → 7 dana; 16 testova.)
   Leitner kutije 1/3/7/14 dana: „Nisam znao” → 1 dan, „Delimično” → 3 dana,
   „Znao sam” → sledeći interval (7, pa 14). Red za danas: zakasnele prve, najviše 10 novih kartica dnevno. Čiste funkcije sa testovima.
4. ✅ **Ocena kartice je događaj.** (`CardRatingEntry` u `HunterDb`, tabela `CardRatings`, migracija `AddCardRatings`, ocena kao tekst.)
   Tabela `CardRatings` (kartica, ocena, vreme) + migracija; kutija i sledeći datum se računaju iz istorije
   (isti princip kao XP). Kartica se prepoznaje po id-ju poglavlja + hešu teksta pitanja, ne po indeksu, da izmena paketa ne pomeša istoriju.
5. ✅ **API arene.** (`Services/ArenaService.cs`, `GET /api/arena?area=`, `POST /api/arena/cards/{key}/rate`; limit novih je dnevni
   za ceo paket, ne po oblasti; „ocenjeno danas” broji kartice; `ArenaTests.cs` (6).)
   `GET /api/arena?area=…` (današnji red, brojevi za danas, spremnost po oblasti = % kartica na intervalu ≥ 7 dana),
   `POST /api/arena/cards/{id}/rate`. Integracioni testovi. Izmene u `Contracts.cs` uz iste u `api.ts`.
6. ✅ **Stranica „Intervju arena”** (`pages/ArenaPage.tsx`, ruta `/arena`, prozori INTERVJU ARENA / KARTICA / SPREMNOST; kanvas nije
   bio dostupan, pa je izgled iz postojećeg Sistema 2.0; red se prolazi lokalno i osvežava posle poslednje kartice; E2E `arena.e2e.ts`.)
   po kanvasu: stavka u meniju, filter po oblasti, kartica sa „Otkrij odgovor” i tri ocene,
   brojevi za danas, trake spremnosti. Prečice: Space = otkrij, 1/2/3 = ocena. E2E test toka.
7. ✅ **Arena u dnevnom zadatku.** (`ReviewRules.XpFor` (5 XP, prva ocena kartice u danu, 20 kartica dnevno) i `QuestTask`
   (do 10 kartica, ~1 min po kartici); `DailyQuestTask.ArenaCards` (migracija `AddArenaQuest`), `Step` = "Arena", ide na kraj zadatka;
   `DailyQuestTaskView.Step` je null za arenu; XP dodeljuje `ProgressService.ArenaRatedAsync` iz endpoint-a (arena ne zavisi od ProgressService).)
   Novi tip zadatka „Ponovi N kartica” kad ih ima na redu (`DailyQuestRules`). XP za ponavljanje
   (npr. 5 po kartici, dnevni limit), pravilo u Core-u sa testovima.
8. ✅ **STAR priča.** (`StarStory` (više priča po korisniku, migracija `AddStarStories`), `/api/stories` GET/POST/PUT/DELETE sa
   validacijom u `Endpoints.cs`, `components/StarStories.tsx` u areni; `StoryTests.cs` (3), E2E u `arena.e2e.ts`.)
   Forma S/T/A/R sačuvana u bazi; prikaz u areni (kao na kanvasu) i u simulaciji. Popunjava se uz poglavlje 43.
9. ✅ **Simulacija intervjua.** (`SimulationRules` (izbor po oblastima: najslabija prva, u oblasti nove i kratki intervali; ocena
   100/50/0), `Simulation` (migracija `AddSimulations`), `SimulationService` preko `ArenaService.DeckAsync`, `/api/simulations`
   (POST, POST {id}/finish, GET istorija); `pages/SimulationPage.tsx` sa `DungeonGate`, tajmerom i izveštajem; neocenjeno posle
   isteka vremena = „Nisam znao”; ocene simulacije ne ulaze u ponavljanje arene. Testovi: Core 4, API 4, E2E `simulacija.e2e.ts`.)
   45 min sa tajmerom: 10 kartica iz svih oblasti (bira server, prednost slabijim), jedan zadatak na tabli,
   STAR priča; samoocenjivanje; izveštaj po oblastima se čuva (napredak kroz vreme). Ulazna animacija iz postojećeg sistema animacija.
10. ✅ **Sadržaj: zadaci na tabli.** (Urađeno pre stavke 9, jer simulacija bira zadatak: opciono polje `boardTasks` u formatu paketa
   (`BoardTaskDef`, provera u `PackValidator`), sekcija `## Zadaci na tabli` u bloku 47 (`### Naslov`, `Vrsta: sql|algoritam`,
   `**Zadatak:**`, `**Rešenje:**`, `**Zašto:**`, parser u `build_content.py`); 6 SQL rešenja pokrenuto na Postgres 19, 6 algoritama
   na .NET 10 sa ivicama; prikaz u poglavlju ispod vežbe; paket 1.2.21.)
    10–15 SQL i algoritamskih zadataka sa rešenjem i objašnjenjem, u `vodic-*.md` formatu sa istom proverom.
11. ✅ **Inventar** (`InventoryRules` (nizovi sa prekidom na preskočenoj kazni, žeton na 7., 14.… dan niza, najviše 2, kamen po
    pobeđenom bossu, `NextPointValue`), `PenaltyRules.IsDue(..., postponedOn)`; `ItemUse` događaj, `StatPoint.Amount`, `UserSettings.ActiveTitle`
    (migracija `AddInventory`); nazivi u `Services/InventoryCatalog.cs`, `InventoryService` čita regione iz `GetMapAsync`; `/api/inventory`,
    `PUT /api/inventory/title`, `POST /api/inventory/focus-stone`, `POST /api/penalty/postpone`; titula regiona = „Vitez · {region}”;
    `pages/InventoryPage.tsx`, dugme žetona u `PenaltyDialog`, titula u prozoru STATUS. Testovi: Core 5, API 5, E2E `inventar.e2e.ts` + kraj `tok-igre`.)
    (kanvas „14 · Inventar i nagrade”). Stranica „INVENTAR” u meniju: mreža slotova, filteri SVE / TITULE / BEDŽEVI / PREDMETI,
    desno prozor „PREDMET” (ime, retkost, opis, kako se dobija, akcija). Retkost: obično / retko / epsko / legendarno (siva, plava, ljubičasta, zlatna).
    - **Predmeti se računaju iz događaja** (kao XP), pravila u Core-u (`InventoryRules`) sa testovima; troši se upisom događaja `ItemUses`.
    - Titule: niz od 7 dana → „Onaj koji ne odustaje”, prvi očišćen region → „Prvi gate”, Boss test regiona → titula regiona
      (npr. „Backend vitez” za .NET). Jedna aktivna titula, prikazuje se ispod imena u prozoru STATUS.
    - Bedževi: po jedan za svaki očišćen region (`RegionClears`).
    - Žeton odlaganja: 1 za svaki niz od 7 dana, najviše 2 u inventaru; pomera kazneni zadatak na sutra, a niz ostaje (dugme u prozoru kazne).
    - Kamen fokusa: nagrada za Boss test; sledeći dodeljen slobodni poen vredi 2.
    - Neosvojeni predmeti se prikazuju kao „?” sa uslovom dobijanja. Bez kupovine i bez slučajnih nagrada.
12. ✅ **Vojska senki** (`ShadowRules` (lestvica 7/14/30/60 od dana izvlačenja, `IsReady`, rang po najslabijoj kartici, snaga =
    kartice bez „Nisam znao” u 60 dana, raspuštanje na 0%); `Shadow` događaj (migracija `AddShadows`), arena računa stanje preko
    `ShadowRules.Replay` i posle ocene raspušta senku na 0% (`RateCardResult.ShadowDissolved`); raspuštena senka je slaba tačka na Statusu;
    `ShadowService`, `/api/shadows`, `POST /api/shadows/{id}/extract`; `pages/ShadowsPage.tsx` sa animacijom pojave. Testovi: Core 12,
    API 3, E2E `vojska-senki.e2e.ts` (posle tok-igre, jer dodaje XP). Faza 3 je ovim završena, 1. 12. 2026.)
    (kanvas „15 · Vojska senki”). Zavisi od stavki 3–4 (ponavljanje).
    - Poglavlje je **spremno za izvlačenje** kad: najbolji test ≥ 90%, vežba završena i sve njegove kartice bar jednom na intervalu ≥ 7 dana.
      Izvlačenje je ručna akcija („IZVUCI SENKU”) sa animacijom pojave; čuva se kao događaj.
    - Senka produžava ponavljanje preko 14 dana: rang senke prati interval njenih kartica: vojnik 7, vitez 14, elitni vitez 30, komandant 60 dana.
    - **Snaga** senke = udeo njenih kartica koje nisu pale u poslednjih 60 dana; „Nisam znao” na kartici senke spušta snagu i vraća tu karticu na 1 dan.
      Senka sa snagom < 50% je „slaba” (crveni okvir); na 0% se raspušta, a poglavlje se vraća među slabe tačke.
    - Kartice senki ulaze u dnevni red arene kao i ostale (ne posebna lista). Prikaz: broj senki, prosečna snaga, kartice senki danas.
    - Pravila (`ShadowRules`) u Core-u sa testovima; stranica „VOJSKA SENKI” u meniju.

Dizajn za stavke 1, 11 i 12: ekrani 9–15 na kanvasu „Hunter Roadmap — dizajn aplikacije”.

## Animacije sistema 2 (1. 12. 2026, po predlogu iz artifact-a „Animacije sistema”)

Sve u `styles.css` („Animacije sistema 2”), samo CSS, smanjeni pokreti = fade ≤150 ms.
- Prijava i registracija (`AuthPages.tsx`): prozor iz linije, skener dok traje provera, redovi „OK” posle stvarnih odgovora
  (nalog, prijava, `/api/auth/me`), „PRISTUP ODOBREN” ili buđenje igrača (romb E), pa sklapanje i navigacija (`pause()` iz Fx-a
  ne čeka uz smanjene pokrete). Greška: `auth-denied` je u JSX-u + `replayClass` u efektu (klasa dodata samo u DOM nestane pri
  sledećem iscrtavanju). Rang lozinke E–S: `lib/passwordRank.ts` (savet; server traži samo ≥ 8).
- Poruke sistema u uglu: `lib/toasts.ts` + `components/Toasts.tsx` u Layout-u; region je `aria-live`, NE `role="status"`
  (E2E traži statuse stranica po tekstu). Koriste ih arena (level up, zadatak, raspuštena senka), senke, inventar.
- Arena: odgovor se otvara okretom (`fx-flip-in`). Senke: dim i silueta na novoj senci. Inventar: nov predmet (`useNewSince("hunter.items")`).
  Status: novo završen zadatak dana dobija žig i segment trake (`useNewSince("hunter.quest.<paket>")`). Simulacija: prsten tajmera, poslednji minut crveno.
- Unapređene postojeće animacije (artifact „Unapređene animacije”), isti okidači: level up (segmenti, bljesak, ostatak XP-a
  preko `LevelUp percent`, zraci, prsten, razdvojene boje), +XP (luk, odbrojavanje `useCountUp`, varnice, talas), kapija
  (šav, drhtaj, prsten se iscrta, zamućenje stranice nestaje), rang (`useRankChanged` vraća prethodni rang: komadi starog slova,
  dva okreta, boja ranga `data-rank`), kartica mape (svetlo obiđe ivicu, `@property --fx-ang`), plamen (`Fx.Flame`, `flameTier`:
  idle/1/7/30), boss (trake, vinjeta umesto bljeska, HP u segmentima, otkucaji), region očišćen (stubovi, prašina, slovo po slovo,
  karte), poruka sistema (uglovi, skener, kucanje sa `--n`), kazna (rotaciono svetlo, „cepanje” prozora, ivica koja teče).
  Pazi: `.rank-letter` (ne `.rank span`), jer su komadi i zraci takođe span-ovi u rotiranom rombu.

## Animacije sistema 3 i zvuk (16. 12. 2026)

Po izboru iz artifact-a „Zvuci i animacije A/B” (zvuk) i „Sada, stari stil, Sistem 3.0” (za svih 14 postojećih:
„novo u starom stilu”). Okidači su isti kao pre (odgovori API-ja), izgled isti (staklo, Rajdhani, boje teme), menja se pokret.
Samo CSS (`styles.css`: „Animacije sistema 3”, `fx3-*` keyframes), bez nove biblioteke; smanjeni pokreti = fade.
- **Zvuk:** `lib/sfx.ts` (Web Audio: oscilatori, šum, kratak odjek; bez fajlova i licenci), `sfx(name)` + `useSfx(name, when)`
  u `Fx.tsx` (jednom po pojavi, opet tek posle `when = false`). Podešavanje po uređaju u localStorage (`hunter.sound`:
  `on` podrazumevano false, `ui` za klik/meni/prelaz/tajmer, `volume`), sekcija „Zvuk” u Podešavanjima; nije u nalogu.
  Pregledač ne pušta zvuk pre prvog klika (boot je obično tih). Izbor: A „Kristal” svuda osim B „Puls” za poruke u uglu,
  nov predmet, štikliranje, ocenu kartice, slobodni poen i zvuke interfejsa; izvučena senka bez zvuka.
  `pushToast(text, tone, silent)`: stranica koja pušta svoj zvuk (predmet, kamen) utišava zvuk poruke.
- **Postojeće, nov pokret:** veliki prozor (`Window glass`) i poruka sistema se rasklope iz svetle linije sa kratkim
  zastojem, svetlo obiđe ivicu (`.win-trace`, `.notice-trace`); poruke u uglu sa obojenim znakom i odsjajem; +XP veliki
  obris broja iza dugmeta (`.fx-anchor` je `isolation: isolate`); level up prelom panela i veliki broj (`.levelup-half`);
  kapija portal (`.gate-seam` → `.gate-lens`, `GATE_MS` 1700); rang „kovanje” (`.rank-draw`, `.rank-reel-strip` od starog
  do novog slova); boss RGB glitch, HP od centra, tri trzaja; region pečat sa slovom regiona (`RegionCleared mark`);
  kazna crvene roletne (`.penalty-shut`, fixed u dijalogu bez transform-a, z-index -1); senka krug na podu i silueta;
  predmet stub u boji retkosti na `li:has(> .fx-drop)` (slot je providan dok se ne okrene); odgovor u areni skener.
- **Nove animacije:** pečat ocene u areni (onSuccess čeka 650 ms pa prelazi), skener rezultata testa (`.pips.fx-graded`),
  slobodni poen (`StatRow`: red zasvetli, cifra se prevrne, „+N”), niz dana +1 i nova titula (`SeenStatus.streak/title`,
  stari zapis bez njih ne pokreće animaciju), kamen fokusa (`StoneActivated`), trake izveštaja simulacije.
- Sistem 3.0 (nov izgled svih ekrana) se razvija posebno, kao kanvas; u aplikaciju ne ulazi bez posebne odluke.

## Animacije logoa (23. 12. 2026, artifact „Animacije logoa”: učitavanje B, prijava 2)

- **Boot „Kristalizacija”** (`index.html`, `boot.ts`): delovi logoa dolete i sklope se, četiri romba (`.boot-row[data-step]`)
  zasvetle kad podatak STVARNO stigne, a na kraju logo odleti u zaglavlje (`landLogo`, `.boot-land`). Bez cilja (telefon,
  prijava, preskakanje pre `ASSEMBLED_AT`) sloj samo izbledi. Vremena su ista kao pre (`bootTiming.ts`).
- **Prijava „Luk prati unos”** (`AuthPages`, `lib/bowPull.ts`): `--pull` zateže tetivu dok se kuca, greška je popusti
  (`bow-slack`), uspeh odapne strelu (`bow-shot`). U `Logo.tsx` spoljna grupa je stanje, `.lg-in` ulazna animacija.
- Crtež logoa postoji na četiri mesta: `Logo.tsx`, `index.html`, `web/public`, `docs/logo.svg`.

## Engleski (23. 12. 2026)

- ✅ Interfejs, poruke servera, inventar, nazivi regiona, nivoa i poglavlja. Jezik je po uređaju (`hunter.lang`), promena ponovo učita stranu.
- Lekcije, testovi, kartice i vežbe su još na srpskom; na strani poglavlja to piše (`ChapterView.Language`).

## Pravila izgleda i pokreta (23. 12. 2026, artifact „Pregled dizajna”)

- **Krive kretanja su četiri** (`--ease-out/-inout/-in/-pop` u `styles.css`); nova animacija bira jednu, ne piše `cubic-bezier`.
  `--ease-pop` (odskok) je samo za uspeh. Boot u `index.html` ima svoje kopije, jer se crta pre `styles.css`.
- **Slova:** 13, 14, 15, 16, 18, 20, 24, 28, 34 px; ispod 13 ništa. Veće su samo velike brojke i animacije.
- Prozori i paneli imaju oštre uglove; zaobljeni su samo meni (dok, ostrvo, pilule) i inline kod.
- Završen korak: `StepReward`, logo mahne krilima i XP se odbroji. To je znak uspeha, ne praviti drugi.
- Kod i tabele šire od ekrana primaju fokus (`Scroller.tsx`), da se skroluju tastaturom.

## Glavni meni (14. 12. 2026, artifact „Predlozi menija”, kartica „Finalno”)

Bočni meni je uklonjen. `components/Menu.tsx` (komponente), `lib/menu.ts` (pravila: strane, značke, smer prelaza,
prevlačenje; `menu.test.ts`), stil „glavni meni” na kraju `styles.css`, E2E `meni.e2e.ts`.
- Web: gornja traka (Nastavi ili crvena oznaka kazne, `[ SISTEM ]`, rang · nivo, plamen), stakleni dok sa 8 strana
  (značke: zadatak X/N ili `!`, kartice na redu, spremne senke, nov predmet), sistemski prozor (`<dialog>`, taster S,
  bento pločice, nalog i odjava).
- Telefon (≤ 700 px, isti DOM, CSS): ostrvo na vrhu (dodir ili povlačenje nadole otvara sistemski prozor odozgo),
  donja traka sa 4 strane + „Više” (list sa ostalim stranama, nalog, odjava), prevlačenje po sadržaju, vibracija 10 ms.
- Prelazi: React Router `viewTransition`; `html[data-dir]` daje smer, `html[data-vt="tile"]` širi pločicu u stranu
  (`useDialog` zatvara prozor u layout effect-u, pre snimka nove strane). Plamen od 100 dana je plav (`t100`).
- **Odluka:** iz makete NE ulaze zaključavanje strana tokom kazne ni nasumične nagrade za dnevni zadatak;
  kazna se u meniju samo prikazuje (crvena vinjeta, oznaka, značka).
- Značka novog predmeta samo čita `hunter.items`; zapis pravi stranica Inventar (da njena animacija ostane).

## Faza 4: CI/CD i deploy (plan 14. 12. 2026, po uzoru na Zalihe)

Cilj: Hunter javno na HTTPS-u, na postojećem VPS-u (netcup, Debian 13 ARM64, 2 vCPU, 3,8 GB RAM) pored Zaliha i portfolija,
uz CI koji pokreće testove i deploy posle zelenog build-a. Raditi redom; posle svake stavke build, testovi i commit.
**Na serveru se ništa ne menja bez Miljanove potvrde** (deli ga sa Zalihama u produkciji). IP servera, putanje i stanje
bezbednosti servera ne idu u repo.

Konvencija na serveru (tako su postavljene Zalihe): skripta `app` (`nova`/`deploy`/`uvezi`/`lista`/`logovi`/`env`), kod u
`/srv/<ime>` (git clone, build na serveru), compose iz `deploy/` ako postoji, web servis samo na `127.0.0.1:300x` preko
`docker-compose.override.yml` koji pravi skripta, host Nginx + certbot za HTTPS. Portovi 3000–3002 su zauzeti.
Skripta servis sa portom 80/443 u kontejneru smatra proksijem iz repoa i isključuje ga, a kad se gradi više servisa pita koji je web.

**Odluka: u produkciji jedan kontejner aplikacije, kao u Zalihama.** ASP.NET servira i API i izgrađeni React, pa je jedini
proksi host Nginx. Lokalni `docker-compose.yml` (web sa nginx-om + api) i `tools/e2e.sh` ostaju kakvi jesu.

Odluke (14. 12. 2026): domen `hunter.miljanmilojkovic.com`; registracija otvorena za sve; Admin je Miljanov mejl
(samo u `.env` na serveru, ne u repo); bez dev instance (memorija servera), pa deploy ide samo sa `main`.

1. ✅ **Jedan kontejner za produkciju.** (Urađeno 14. 12. 2026: `deploy/Dockerfile`, `deploy/docker-compose.yml`, `deploy/.env.example`,
   `.dockerignore` u korenu, `SpaFiles.cs` (keširanje kao u Zalihama), `/api/{**path}` → 404 i `MapFallbackToFile`; `SpaTests.cs` (6),
   fabrika testova ima privremeni wwwroot. Odstupanja: paketi su **u image-u** (`/app/packs`), ne u volumenu, jer commit koji menja
   samo sadržaj inače ne bi promenio image i deploy ne bi uvezao novu verziju; compose ima i `ports: 127.0.0.1:${HOST_PORT:-8090}`
   za lokalnu probu (override skripte ga zamenjuje); `name: ${COMPOSE_PROJECT_NAME:-hunter}`, inače bi se projekat zvao `deploy`.
   Provereno lokalno: image 364 MB, app ~80 MB i baza ~40 MB memorije, uvezen paket, prijava, keš zaglavlja; analiza skripte `app`
   pokrenuta nad ovim compose-om: servis `app`, port 8080, ništa se ne isključuje.)
   - `deploy/Dockerfile` (kontekst je koren repoa): faza `node:24` gradi `web/` (`npm ci`, `npm run build`), faza SDK-a objavljuje
     API, runtime `aspnet:10.0` dobija `web/dist` u `wwwroot`. Ključevi u `/data/keys` kao sada. Proveriti `.dockerignore`
     (bez `node_modules`, `bin`, `obj`) i da se image gradi na ARM64.
   - API: `UseDefaultFiles` + `UseStaticFiles` (dugo keširanje za `/assets/*`, kao u `web/nginx.conf`) i
     `MapFallbackToFile("index.html")`, a nepoznat `/api/...` i dalje 404, ne `index.html` (kao u Zalihama, vodič pogl. 30).
     Kad `wwwroot` ne postoji (lokalni razvoj, testovi), ništa se ne menja.
   - `deploy/docker-compose.yml`: servisi `app` (port 8080, `expose`) i `db` (postgres:17, svoj volumen; nova major verzija traži
     dump/restore), volumen za ključeve, paketi iz `../packs` (read-only), `restart: unless-stopped`, healthcheck za `app`
     preko `/api/health` (aspnet image nema curl), `mem_limit` (server deli memoriju sa Zalihama).
     `POSTGRES_PASSWORD: ${POSTGRES_PASSWORD:?…}` bez podrazumevane vrednosti; `deploy/.env.example` (skripta iz njega pravi
     `.env` i generiše praznu lozinku baze).
   - Integracioni test: `/` i nepoznata ruta SPA-a vraćaju `index.html`, nepoznat `/api/x` vraća 404.
   - Proba lokalno: `docker compose -f deploy/docker-compose.yml up --build`, pa prijava, test i upload paketa u browser-u.
2. ✅ **Forwarded headers** (vodič, pogl. 37), jedan proksi: host Nginx (HTTPS) → `app`. (Urađeno 14. 12. 2026: `ForwardedHeaders:Enabled`
   u `Program.cs` kao u Zalihama, uz `ForwardLimit = 1`, HSTS iza proksija i `SameAsRequest` i za antiforgery kolačić (podrazumevano
   nikad nije `Secure`); `ForwardedHeadersTests.cs` (2; pada kad se middleware isključi). Provereno i u produkcijskom kontejneru
   preko Docker mreže: sa `X-Forwarded-Proto: https` kolačić ima `secure` i stiže HSTS, bez zaglavlja ne.)
   - `ForwardedHeadersOptions` sa `XForwardedFor | XForwardedProto`, `ForwardLimit = 1`; liste pouzdanih proksija se prazne
     (`KnownProxies`, `KnownIPNetworks`), jer je port aplikacije objavljen samo na `127.0.0.1`, pa do nje stiže samo host Nginx
     (isto kao u Zalihama). Uključuje se podešavanjem (`ForwardedHeaders__Enabled` u produkcijskom compose-u), ne lokalno.
   - `UseForwardedHeaders()` pre autentifikacije: tada `SecurePolicy.SameAsRequest` daje `Secure` kolačić, a ograničenje
     po IP-u (stavka 3) vidi pravog klijenta (host Nginx šalje `X-Forwarded-For` i `X-Forwarded-Proto`, to već radi skripta `app`).
   - Integracioni test: zahtev sa `X-Forwarded-Proto: https` → kolačić prijave ima `secure`.
3. ✅ **Javna instanca: nalozi i zloupotreba.** (Urađeno 14. 12. 2026: `AccountService.IsConfiguredAdmin` i `EnsureOwnerAsync`
   (podešeni vlasnik dobija ulogu i kad Admin već postoji, a stare podatke preuzima samo prvi Admin); `AuthGuards.cs`:
   `GlobalLimiter` po IP-u samo za POST `/api/auth/login` (10/min) i `/register` (20/h), `RateLimiting:*`, 429 sa `detail`
   `TooManyRequests` i `Retry-After`, **samo uz `ForwardedHeaders:Enabled`** (bez proksija svi imaju adresu nginx-a, pa bi jedan
   korisnik ili E2E zaključao sve); `WithRegistrationGate` (filter na grupi `/api/auth` hvata `RegisterRequest`): zatvorena
   registracija vraća ValidationProblem `RegistrationClosed`, ali **Admin mejl prolazi** (nema potvrde mejlom, pa prvi deploy ide
   zatvoren). Lockout je Identity-jev (5 promašaja). Poruke u `lib/authErrors.ts`. Compose: `HUNTER_ADMIN_EMAIL` obavezan,
   `HUNTER_REGISTRATION_OPEN` podrazumevano `false`. Testovi: `PublicInstanceTests.cs` (5).)
   - Admin više nije „prvi nalog”: na javnom serveru to bi bio bilo ko ko se prvi registruje. Podešavanje `Hunter:AdminEmail`;
     kad je zadato, Admin postaje samo taj nalog (`AccountService.EnsureOwnerAsync`); bez njega ostaje dosadašnje ponašanje (lokalno).
   - Rate limiting (ugrađeni `AddRateLimiter`, bez paketa) po IP-u na registraciju i prijavu; Identity lockout posle više
     neuspelih prijava. `Hunter:RegistrationOpen` (podrazumevano `true`) da se registracija može zatvoriti.
   - Integracioni testovi za sve tri stvari.
4. ✅ **CI** (`.github/workflows/deploy.yml`, kao u Zalihama): (Urađeno 14. 12. 2026: posao `test` (backend, pa frontend) i posao
   `e2e` paralelno (`npx playwright install --with-deps chromium`, pa `tools/e2e.sh`; trace-ovi kao artifact kad padne);
   `paths-ignore` za `docs/**` i `*.md` u korenu, `concurrency` prekida samo stare PR run-ove. Akcije provereno najnovije:
   checkout v7, setup-dotnet v6, setup-node v7, upload-artifact v7. actionlint (Docker image `rhysd/actionlint`) bez grešaka.)
   Plan: na push na `main` (bez `docs/**`) posao `test`: `dotnet test`
   (Testcontainers radi na ubuntu runner-u), `npm ci`, `npm test`, `npm run build`; E2E (`tools/e2e.sh`) kao poseban posao.
   Najnovije akcije (checkout v7, setup-dotnet v6, setup-node v7, pogl. 38), keš npm-a, `permissions: contents: read`,
   provera actionlint-om. Za PR isti testovi bez deploy-a.
5. ✅ **Prvi deploy** (Urađeno 14. 12. 2026 posle zelenog CI-ja: `HUNTER_ADMIN_EMAIL=… app nova hunter mmilojkovic21/hunter-roadmap
   hunter.miljanmilojkovic.com` (mejl iz okruženja, jer je u novom `.env` prazan, pa upisan i u `.env`); port 3003, sertifikat
   Let's Encrypt, HTTP → 301, HSTS stiže (forwarded headers rade), paket 1.2.23 uvezen; app ~100 MB, baza ~67 MB.
   Miljan se registrovao (jedini nalog, Admin), pa `HUNTER_REGISTRATION_OPEN=true` i `docker compose up -d`.)
   Plan (ručno na serveru, uz potvrdu): DNS A zapis → `app nova hunter <repo> <domen>` (jedan servis koji se gradi,
   pa skripta ne pita) → u `.env` `HUNTER_ADMIN_EMAIL` (registracija ostaje `false`) → registracija Admin naloga →
   `app env hunter`: `HUNTER_REGISTRATION_OPEN=true` → provera: HTTPS i preusmerenje sa HTTP-a,
   `Secure` kolačić, prijava i odjava, upload paketa (antiforgery), `/api/health`, uvezen paket, `app lista`.
6. ✅ **CD** (Urađeno 14. 12. 2026: posao `deploy` u `deploy.yml` posle `test` i `e2e`, samo za push na `main` i kad postoji
   promenljiva `DEPLOY_HOST` (= domen, ne IP: logovi javnog repoa su javni), `environment: production`, `concurrency: server-deploy`
   bez prekidanja, pa `curl --retry` na `/api/health`. `deploy/hunter-ci` (u repou i u `/usr/local/bin`): `flock` na
   `/var/lock/server-deploy.lock`, pa `app deploy hunter`. Ključ `hunter-github-actions` (ed25519, bez lozinke) samo u GitHub
   Secrets (`DEPLOY_SSH_KEY`), `DEPLOY_KNOWN_HOSTS` iz `ssh-keyscan` preko domena, proveren prema poznatom ključu servera.
   Isti `flock` dodat i u Zalihe (`deploy/ci-deploy.sh`, instaliran kao `lagerko-ci`, stara verzija u `lagerko-ci.bak.*`);
   provereno da čeka zauzet lock.)
   Plan (kao Zalihe, `docs/DEPLOY.md` odeljak 15 u Zalihama): posao `deploy` posle `test`, samo kad postoji promenljiva
   `DEPLOY_HOST`. SSH ključ sa `restrict,command="/usr/local/bin/hunter-ci"`, a `hunter-ci` poziva samo `app deploy hunter`.
   Ključ (`DEPLOY_SSH_KEY`) i `DEPLOY_KNOWN_HOSTS` u GitHub Secrets (ne `StrictHostKeyChecking=no`).
   `concurrency` važi samo unutar jednog repoa, a dva build-a (Hunter i Zalihe) ne staju u memoriju servera: zato `flock`
   na zajedničkom lock fajlu u `hunter-ci` (i, uz potvrdu, u `lagerko-ci`). Posle deploy-a provera `https://<domen>/api/health`.
7. ✅ **Backup baze** (Urađeno 14. 12. 2026: `deploy/backup.sh` i `deploy/restore.sh` kao u Zalihama: `pg_dump` custom format + ključevi
   kolačića (`keys.tar`), provera `pg_restore --list`, čuvanje `BACKUP_KEEP_DAYS`, kopija na `BACKUP_REMOTE` (na serveru
   `b2-crypt:hunter`, isti šifrovani B2 remote kao Zalihe), cron u 3:30 (Zalihe u 3:15). Restore traži da se upiše `vrati`.
   Krug isproban lokalno: backup → novi nalog → restore: ostaje samo stari nalog, stari kolačić važi. Na Windows-u Git Bash
   menja `/data` u putanju, pa lokalno `MSYS_NO_PATHCONV=1`.)
   Plan: `deploy/backup.sh` i `deploy/restore.sh` po uzoru na Zalihe (noćni `pg_dump` iz kontejnera preko cron-a,
   čuvanje poslednjih N dana van kontejnera); jednom isprobati vraćanje u lokalnu bazu.
8. **Bezbednost servera** (van repoa, posebno odobrenje jer utiče i na Zalihe): SSH, automatska bezbednosna ažuriranja,
   firewall na hostu. Šta tačno treba: lokalna memorija Claude-a, ne repo.
9. **Dokumentacija:** `docs/DEPLOY.md` (postavljanje, `.env`, CI/CD, backup i vraćanje), README.md i README.sr.md: odeljak o
   deploy-u (put zahteva host Nginx → app → db, zašto jedan kontejner u produkciji i dva lokalno, forwarded headers),
   link na živu aplikaciju; „Poznato stanje” u ovom fajlu.
