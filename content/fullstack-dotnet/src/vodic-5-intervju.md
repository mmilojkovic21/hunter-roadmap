---
id: 42
subtitle: "jedna prodaja u Zalihama korak po korak: React, proxy, pipeline, servis, transakcija i zaključavanje, Hangfire, prodavnica, SignalR"
minutes: 45
---
# 42 Jedna prodaja kroz ceo sistem

Korisnik u Zalihama otvori artikal sa stanjem 24, klikne „Prodaja”, upiše 2 i klikne „Zabeleži”. Prodaja se beleži kao **ručna porudžbina** sa jednom stavkom (broj R-0001, R-0002…), isto kao prodaja preko Instagrama ili telefona. Ovo poglavlje prati taj klik kroz ceo sistem, sa brojem poglavlja u kome je svaki pojam objašnjen. Na intervjuu je to odgovor na pitanje „provedi me kroz jedan zahtev”.

## Pojmovi

### Pregled

```
React ──POST /api/orders──▶ proxy (TLS) ──HTTP──▶ ASP.NET Core pipeline ──▶ OrdersController
                                                                              │
     ◀── 201 Created { porudžbina R-0001 } ◀── ManualOrderService: BEGIN, FOR UPDATE, kretanje, COMMIT
     │                                                │ posle COMMIT-a
     ▼                                                ├──▶ SignalR: ostali ekrani firme
  invalidacija upita, ekran: 22                       └──▶ Hangfire (posle 30 s) ──PUT──▶ WooCommerce
```

Korisnik dobija odgovor posle COMMIT-a; slanje u prodavnicu ide u pozadini i ne usporava ga.

### Korak po korak

| # | Šta se dešava | Pogl. |
|---|---|---|
| 1 | `MovementModal`: `readDecimal("2")` → broj 2; klijentska provera prođe; za vrstu `sale` poziva se generisani hook `useCreateOrder` sa `{ lines: [{ itemId, quantity: 2 }], reference, note }`. `customFetch` doda `X-XSRF-TOKEN` iz kolačića `XSRF-TOKEN`; browser sam doda kolačić `zalihe.auth`. `POST /api/orders`. | 21, 23, 25, 27, 30 |
| 2 | DNS pretvori domen u IP servera; TLS rukovanje sa reverse proxy-jem (na serveru Nginx, u postavci iz repoa Caddy); proxy prosledi običan HTTP aplikaciji uz `X-Forwarded-Proto: https` i `X-Forwarded-For`. | 33, 37, 40 |
| 3 | Pipeline redom: `UseForwardedHeaders` (prava šema i IP) → `UseExceptionHandler` → statički fajlovi → `UseAuthentication` (kolačić → `HttpContext.User` sa korisnikom, firmom i ulogom) → `TenantMiddleware` (firma za ovaj zahtev) → `UseAuthorization` → `MapControllers`: `[Authorize]`, `CookieAntiforgeryFilter` uporedi token iz zaglavlja i kolačića, model binding JSON-a u `CreateOrderRequest` i validacioni atributi → akcija. | 8, 10, 11, 15, 18 |
| 4 | `OrdersController.Create` (tanak) napravi `CreateManualOrderCommand` i zove `ManualOrderService.CreateAsync`, dobijen kroz DI (scoped, sa istim `AppDbContext`-om). | 9, 11, 13 |
| 5 | Servis proveri unos (1–100 stavki, količina pozitivna, najviše 3 decimale); otvori transakciju; proveri da artikal postoji, a global query filter doda uslov po firmi, pa je tuđi artikal „nepostojeći” (400 `order.item_not_found` za `lines[0].itemId`). Dodeli sledeći broj (R-0001). | 7, 12, 14, 18 |
| 6 | Domen: `ExternalOrder.CreateManual` napravi potvrđenu porudžbinu i izračuna promene stanja: koliko porudžbina treba da drži, umanjeno za ono što već drži (ovde −2). Isto pravilo važi i za porudžbine iz prodavnice. | 5, 13, 18 |
| 7 | `OrderMovements.RecordAsync`: za svaki artikal, uvek po redu id-ja (da dve porudžbine sa istim artiklima ne naprave deadlock), `SELECT *, xmin FROM "StockLevels" ... FOR UPDATE` zaključa red stanja; `StockMovement.Sale` čuva količinu kao −2 sa oznakom porudžbine; `level.Apply` menja keširano stanje 24 → 22. | 14, 18 |
| 8 | `MarkChangedAsync` označi artikal za povezane prodavnice; `SaveChangesAsync`: Change Tracker napravi INSERT porudžbine, stavke i kretanja, UPDATE stanja (provera `xmin`) i oznake; `SaveChanges` proveri da nijedan nov red nije tuđe firme. | 12, 14, 16, 18 |
| 9 | `COMMIT`: sve ili ništa; zaključavanje se oslobađa. Interceptor posle commit-a javi promenu: SignalR poruka ide ostalim otvorenim ekranima iste firme (`GroupExcept`, bez ekrana koji je poslao izmenu). | 14, 18 |
| 10 | Tek posle COMMIT-a `stockPush.Schedule` zakaže Hangfire posao za svaku označenu prodavnicu, sa odlaganjem od 30 s (`Jobs:StockPushDelaySeconds`). Nema HTTP poziva prodavnici unutar transakcije. | 16, 18 |
| 11 | Kontroler vrati **201 Created** sa porudžbinom (broj, stavke). Da je unos bio neispravan: 400 ProblemDetails sa kodom, npr. `validation.positive` za polje `lines[0].quantity`, koje frontend prikaže ispod polja za količinu. | 2, 11, 18 |
| 12 | `onSaved`: invalidacija upita artikla, liste, istorije, stanja u prodavnicama, grafika, sažetka i porudžbina; aktivni upiti se ponovo dohvate i ekran pokaže 22 (formatirano kroz `Intl`). Dugme pokaže „Sačuvano”, modal se zatvori. Kolega na drugom ekranu dobije SignalR poruku i osveži svoje upite. | 18, 25, 27, 30 |
| 13 | Hangfire (u istom procesu, red u Postgres-u) pokrene posao u novom DI scope-u, postavi firmu iz argumenta i pročita označene artikle. | 16, 18 |
| 14 | `StockPushService` preko `ISalesChannel` (implementacija `WooCommerceClient`, `IHttpClientFactory`, timeout 20 s) pošalje novo stanje prodavnici. API ključ prodavnice je dešifrovan Data Protection-om. | 9, 15, 16, 18 |
| 15 | Prodavnica prihvati; oznaka se skida. Artikal izmenjen dok je posao radio zadržava oznaku za sledeći put. Ako prodavnica nije dostupna, oznake ostaju, greška se beleži na kanalu i korisnici dobiju email. Posao svakog sata (u :05) šalje upozorenje za artikle ispod minimuma. | 16, 39 |

### Zašto baš tako

- **Prodaja je porudžbina.** Ručna prodaja i porudžbina iz prodavnice idu istim putem (`OrderMovements`), pa postoji jedno pravilo za stanje, istorija pokazuje broj porudžbine, a porudžbina može da se otkaže i tada vraća robu.
- **Stanje sme ispod nule kod ručne prodaje.** Porudžbina iz prodavnice je možda stigla trenutak ranije, a prodavac zna šta je stvarno prodao. Odbijanje prodaje bi stvorilo razliku između stvarnosti i aplikacije; negativno stanje je vidljiv signal da nešto treba proveriti.
- **Pesimističko zaključavanje** (`FOR UPDATE`): isti artikal često menjaju i korisnik i porudžbine iz prodavnice, pa je čekanje jeftinije od ponavljanja posle konflikta. Cena: transakcije moraju biti kratke, bez HTTP poziva.
- **Spoljni poziv posle COMMIT-a, sa odlaganjem:** prodavnica sporo odgovara ili ne radi, a to ne sme da obori ni uspori prodaju; 30 s skuplja više izmena u jedan poziv.

### A obrnuto: kupac kupi u prodavnici

WooCommerce pošalje webhook sa HMAC potpisom → kontroler proveri potpis u konstantnom vremenu (`CryptographicOperations.FixedTimeEquals`), sačuva događaj (bez podataka kupca) i odmah vrati 200 → Hangfire posao zaključa porudžbinu, izračuna koliko ona treba da drži i primeni samo razliku (isti koraci 6–9) → sinhronizacija na svakih 15 minuta hvata sve što webhook propusti. Duplirani i zakasneli događaji zato ne menjaju stanje dvaput (pogl. 16, 18).

### I kako je taj kod stigao na server

Izmena → `dotnet test` i `npm test` lokalno (unit + integracioni protiv pravog Postgres-a u Testcontainers-u) → push na `dev` → GitHub Actions ponovi testove, build i lint, pa preko SSH-a pokrene deploy dev instance → provera na dev adresi → spajanje u `main` → isto za betu: build image-a u tri faze, zamena kontejnera, čekanje healthcheck-a, migracije pri startu. Noću `backup.sh` sačuva bazu i ključeve van servera (pogl. 34–40).

## Dublje

**Šta ako dva zahteva stignu istovremeno?** Drugi zahtev čeka na `FOR UPDATE` dok prvi ne završi COMMIT, pa vidi 22 i spusti na 20; nijedna prodaja se ne gubi. Zalihe to drže integracionim testom sa deset istovremenih prijema na isti artikal protiv pravog Postgres-a, a broj ručne porudžbine testom sa pet istovremenih porudžbina (svaka dobija drugačiji broj).

**Šta ako korisnik dvaput klikne?** Dugme je onemogućeno dok zahtev traje, a modal se zatvara posle uspeha. To ne pokriva ponovljen zahtev posle pucanja mreže; potpuna zaštita je idempotency key (GUID po pokušaju, jedinstven indeks na serveru), što Zalihe za ručne porudžbine još nemaju, a porudžbine iz prodavnice dobijaju prirodno, preko broja porudžbine prodavnice i `ON CONFLICT`.

**Kako se crta na tabli.** Pet kutija (React, proxy, API, baza, prodavnica) i strelice sa brojevima; pored API-ja lista pipeline-a, pored baze BEGIN / FOR UPDATE / COMMIT, a isprekidanom linijom posle COMMIT-a SignalR i Hangfire. Za 30 sekundi pokazuješ da razumeš ceo put, a ispitivač bira gde ide u dubinu.

## Lab

1. U Zalihama nađi svaki fajl iz tabele: `MovementModal.tsx`, `http.ts` (`customFetch`), `Program.cs` (redosled middleware-a), `OrdersController`, `ManualOrderService`, `OrderMovements`, `AppDbContext.LockStockLevelAsync`, `StockPushService`, `HubDataChangeNotifier`.
2. Pokreni aplikaciju, otvori DevTools → Network i zabeleži prodaju: zahtev, zaglavlja (`X-XSRF-TOKEN`, kolačić), status 201 i telo odgovora; zatim GET zahteve posle invalidacije.
3. Uključi logovanje SQL-a (`Microsoft.EntityFrameworkCore.Database.Command` na `Information`) i nađi u logu BEGIN, `FOR UPDATE`, INSERT, UPDATE sa `xmin` i COMMIT.
4. Pošalji prodaju sa količinom 0 i pročitaj ProblemDetails (kod i polje).
5. Otvori aplikaciju u dva prozora i proveri da se prodaja u jednom vidi u drugom bez osvežavanja.
6. Nacrtaj ceo tok na papiru za 2 minuta, bez gledanja u tabelu.

**Gotovo je kad:** bez beleški ispričaš svih 15 koraka, za svaki znaš zašto je tu, i umeš da odgovoriš šta se dešava pri istovremenim zahtevima i kad prodavnica ne radi.

## Pitanja sa intervjua

**P: Provedi me kroz jednu prodaju, od klika do baze i nazad.**
React forma pošalje `POST /api/orders` kroz TanStack mutaciju (generisan hook), sa antiforgery tokenom u zaglavlju i auth kolačićem. Proxy završi TLS i prosledi HTTP; pipeline odradi forwarded headers, autentifikaciju, firmu, autorizaciju, antiforgery i validaciju. Servis u transakciji zaključa red stanja (`FOR UPDATE`), upiše porudžbinu i kretanje −2, ažurira stanje i uradi COMMIT. API vrati 201, frontend invalidira upite i ekran pokaže 22; posle COMMIT-a SignalR javi ostalim ekranima, a Hangfire posle 30 s pošalje stanje prodavnici.

**P: Kako sprečiš duplu prodaju kad korisnik dvaput klikne „Prodaj”?**
Na frontendu onemogućiš dugme dok zahtev traje. Na serveru, što je pravo rešenje za ponovljene zahteve, klijent šalje idempotency key (npr. GUID po pokušaju), a server ga upisuje sa jedinstvenim indeksom: drugi zahtev sa istim ključem vraća isti rezultat umesto nove prodaje.

**P: Gde stavljaš pravilo „zaliha ne sme ispod nule” i da li ono uvek važi?**
Ako važi, sprovodi se na backendu: u domenu i kao poslednja odbrana u bazi (CHECK ili UPDATE sa uslovom `Kolicina >= @k`); frontend samo upozorava. Zalihe ga namerno nemaju za ručnu prodaju: porudžbina iz prodavnice je možda stigla trenutak ranije, a prodavac zna šta je prodao, pa je negativno stanje vidljiv signal za proveru, a ne odbijena prodaja.

**P: Zašto se prodavnici ne javlja odmah, u istom zahtevu?**
Spoljni HTTP poziv u transakciji drži zaključavanje dok prodavnica odgovara, a kad ona ne radi, prodaja bi pala iako je u bazi ispravna. Zato se posao zakazuje tek posle COMMIT-a, u pozadini, sa odlaganjem od 30 s koje skuplja više izmena; ako prodavnica ne odgovori, oznaka ostaje i šalje se sledeći put.

**P: Šta se desi kad dva zahteva menjaju isti artikal u istom trenutku?**
Prvi zaključa red stanja sa `FOR UPDATE`; drugi čeka dok prvi ne završi COMMIT, pa radi nad novim stanjem. Artikli se zaključavaju uvek istim redom (po id-ju), pa dve porudžbine sa istim artiklima ne mogu da naprave deadlock. To pokriva integracioni test sa deset istovremenih zahteva protiv pravog Postgres-a.

## Test

### 1. Kojim zahtevom se u Zalihama beleži prodaja iz prozora artikla?
- [ ] `POST /api/items/{id}/movements` sa `kind: "sale"`
- [x] `POST /api/orders` sa jednom stavkom: ručna porudžbina sa sledećim brojem (R-0001…)
- [ ] `PUT /api/items/{id}` sa novim stanjem
- [ ] WooCommerce webhook
> Ručna prodaja i porudžbina iz prodavnice idu istim putem, pa važi jedno pravilo za stanje, a porudžbina može da se otkaže i vrati robu.

### 2. Kako Zalihe sprečavaju da dva istovremena zahteva izgube jednu promenu stanja?
- [ ] Pročitaju stanje, provere ga u C#-u i upišu novo, bez zaključavanja
- [x] U transakciji zaključaju red stanja sa `SELECT ... FOR UPDATE`, pa drugi zahtev čeka COMMIT prvog
- [ ] Zaključaju celu tabelu
- [ ] Frontend šalje zahteve jedan po jedan
> Pesimističko zaključavanje reda; artikli se zaključavaju po redu id-ja, pa nema deadlock-a. Test sa deset istovremenih zahteva to proverava.

### 3. Kada se stanje šalje prodavnici?
- [ ] Unutar iste transakcije, pre COMMIT-a
- [x] Posle COMMIT-a, kao Hangfire posao sa odlaganjem od 30 s
- [ ] Tek kad korisnik osveži stranicu
- [ ] Jednom dnevno
> HTTP poziv u transakciji bi držao zaključavanje i rušio prodaju kad prodavnica ne radi. Odlaganje skuplja više izmena u jedan poziv.

### 4. Kako ekran zaliha zna da se posle prodaje osveži, i kako to vidi kolega?
- [ ] Server šalje e-mail
- [x] `onSuccess` mutacije invalidira upite; kolegi posle COMMIT-a stigne SignalR poruka, pa i on osveži upite
- [ ] Korisnik mora ručno da osveži stranicu
- [ ] Browser to radi sam
> Invalidacija ponovo učita zastarele podatke. SignalR ide tek posle COMMIT-a, pa vraćena transakcija ne javlja ništa.

### 5. Šta je najpouzdanija zaštita od duple prodaje pri ponovljenom zahtevu?
- [ ] Onemogućeno dugme na frontendu
- [x] Idempotency key koji server pamti uz jedinstven indeks
- [ ] Duži timeout
- [ ] Captcha
> Onemogućeno dugme pomaže, ali ponovni pokušaj mreže ili drugi tab ga zaobiđu. Server mora da prepozna isti zahtev.

## Izvori
- [ASP.NET Core Middleware (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/fundamentals/middleware/)
- [Prevent Cross-Site Request Forgery in ASP.NET Core (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/security/anti-request-forgery)
- [Global Query Filters (Microsoft Learn)](https://learn.microsoft.com/en-us/ef/core/querying/filters)
- [Explicit Locking: row-level locks (PostgreSQL)](https://www.postgresql.org/docs/current/explicit-locking.html)
- [Calling methods with delay (Hangfire)](https://docs.hangfire.io/en/latest/background-methods/calling-methods-with-delay.html)
- [Send messages from outside a hub (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/signalr/hubcontext)
- [Invalidations from Mutations (TanStack Query)](https://tanstack.com/query/latest/docs/framework/react/guides/invalidations-from-mutations)
- [RFC 9457: Problem Details for HTTP APIs](https://www.rfc-editor.org/rfc/rfc9457)
- [CryptographicOperations.FixedTimeEquals (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/api/system.security.cryptography.cryptographicoperations.fixedtimeequals)
=====
---
id: 43
subtitle: "priča o projektu za dva minuta, STAR odgovori, odluke i kompromisi koje braniš, pitanja koja ti postavljaš, kad ne znaš odgovor"
minutes: 40
---
# 43 Kako ispričati projekat

Na skoro svakom intervjuu za juniora ili mediora dolazi „ispričaj mi o svom projektu”. Ispitivač ne proverava da li znaš napamet sve tehnologije, nego da li razumeš šta si napravio i zašto. Dobra priča traje dva minuta, a onda ispitivač bira gde ide u dubinu: zato iza svake rečenice treba da stoji poglavlje koje znaš.

## Pojmovi

### Priča od dva minuta

Struktura: **šta je i za koga** → **stack u jednoj rečenici** → **dva najzanimljivija problema i kako si ih rešio** → **kako je isporučen** → **šta je sledeće**.

> „Sam pravim SaaS za praćenje zaliha za male webshop-ove, Lagerko. Backend je ASP.NET Core na .NET 10 sa PostgreSQL-om i EF Core-om, frontend React sa TypeScript-om, a radi u Docker-u iza reverse proxy-ja, sa betom i dev instancom.
>
> Najzanimljiviji problemi su bili tačnost stanja i integracija. Stanje se nikad ne menja direktno: svaka promena je nepromenljivo kretanje, a stanje se ažurira u istoj transakciji, uz zaključavanje reda, i to sam pokrio testom sa deset istovremenih zahteva protiv pravog Postgres-a. Porudžbine iz WooCommerce-a stižu webhook-om sa HMAC potpisom; pošto stižu duplirane i van redosleda, obrada je idempotentna: računam koliko porudžbina treba da drži i primenjujem samo razliku, a periodična sinhronizacija hvata ono što webhook propusti.
>
> Više firmi deli bazu, pa je izolacija rešena u četiri sloja, od claim-a u kolačiću do EF global query filtera i provere pri upisu, sa testovima da firma ne vidi tuđe podatke. API vraća kodove grešaka u ProblemDetails formatu, a TypeScript klijent se generiše iz OpenAPI-ja. Svaki push pokreće testove u GitHub Actions-u i automatski deploy.”

Prilagodi je svom projektu, ali zadrži oblik: konkretni problemi, konkretna rešenja, dokaz (test, broj).

### STAR za pitanja o iskustvu

„Opiši situaciju kad si...” traži priču u četiri dela: **S**ituacija (kratko), **T**ask (tvoj zadatak), **A**kcija (šta si **ti** uradio, najviše vremena), **R**ezultat (ishod, po mogućstvu merljiv, i šta si naučio).

> „WooCommerce isti događaj šalje više puta i van redosleda, pa bi obrada svakog prelaza statusa skinula robu dvaput (S). Trebalo je da stanje bude tačno bez obzira na duplikate (T). Umesto prelaza statusa računao sam ciljno stanje porudžbine i primenjivao razliku, dodao zaključavanje porudžbine i `ON CONFLICT` za istovremene događaje (A). Duplikati i događaji van redosleda više ne menjaju stanje, a to drže testovi sa pet istovremenih događaja (R).”

Pripremi 4–5 STAR priča unapred: tehnički problem, greška koju si napravio, nesuglasica oko rešenja, nešto što si naučio brzo, odluka koju bi danas doneo drugačije.

### Odluke i kompromisi koje treba znati da braniš

| Odluka | Zašto | Cena / šta bih menjao |
|---|---|---|
| Monolit (Clean Architecture slojevi) | jedan autor, jedna transakcija za stanje | skalira se samo kao celina |
| Kolačić, ne JWT u browseru | HttpOnly, jednostavnije; bearer već postoji za mobilnu aplikaciju | treba CSRF zaštita (antiforgery) |
| Zajednička baza + `TenantId` | jeftino, jedne migracije za sve | izolacija zavisi od koda, zato četiri sloja i testovi |
| Kretanja + keširano stanje | istorija i brze liste | dve stvari moraju biti usklađene: transakcija i „Provera stanja” |
| Pesimističko zaključavanje | česti sukobi na istom artiklu | zahtevi čekaju; transakcije moraju biti kratke |
| Prodaja kao ručna porudžbina | jedno pravilo za stanje sa porudžbinama iz prodavnice | stanje sme ispod nule, pa treba vidljivo upozorenje |
| Hangfire u istom procesu | trajni red u postojećoj bazi, bez novog servisa | poslovi i web dele resurse; može se izdvojiti |
| Integracioni testovi na pravoj bazi | greške su u SQL-u i transakcijama | sporiji testovi, treba Docker |
| Generisan klijent (OpenAPI) | jedan ugovor, greške pri build-u | korak više posle svake izmene API-ja |
| CI sa deploy-om, build na serveru | jednostavno za jedan server | build troši memoriju servera; sledeće: image u registry-ju i rollback na tag |

### Šta ti pitaš njih

- Kako izgleda put jedne izmene od zadatka do produkcije? Ko radi code review?
- Kako testirate? Šta pokrivaju integracioni testovi?
- Koji su najveći tehnički dugovi i kako se odlučuje kad se vraćaju?
- Kako izgleda prvih 90 dana na ovoj poziciji? Ko bi mi bio mentor?

Pitanja pokazuju da razmišljaš o radu u timu, ne samo o kodu. Bez pitanja o plati u prvom tehničkom krugu, osim ako ih ispitivač otvori.

### Kad ne znaš

Reci to i pokaži kako razmišljaš: „Ne znam napamet, ali u svom projektu sam rešio sličan problem ovako…” ili „Proverio bih u dokumentaciji, a pretpostavljam da...”. To vredi više od nagađanja, jer ispitivač vidi kako bi radio sa nepoznatim problemom.

**Crtaj.** Većina tema iz vodiča ima dijagram koji se nacrta za 30 sekundi: slojevi, pipeline, zaključavanje, webhook, keš, Docker faze, jedna prodaja kroz ceo sistem (pogl. 42).

## Dublje

**Kako se priča o kodu pisanom uz AI asistenta.** Iskreno: koji delovi su generisani, šta si proverio i kako (testovi, čitanje dokumentacije, eksperiment), i gde je asistent pogrešio a ti to uhvatio. Ispitivač proverava da li razumeš kod koji je tvoj; zato za svaku odluku iz tabele treba da umeš da objasniš razlog i alternativu bez gledanja u kod. Projekat koji ne možeš da braniš rečenicu po rečenicu gori je od manjeg projekta koji potpuno razumeš.

**Drugi projekat, druga priča.** Ako imaš više projekata, svaki treba da pokaže nešto drugo. Npr. Hunter Roadmap: čista pravila igre u projektu bez zavisnosti (53 testa), XP kao događaj umesto broja, server koji jedini ocenjuje test, paketi sadržaja kao nepouzdan ulaz kroz validator, E2E testovi u Playwright-u. Jedna rečenica šta je, jedna o najzanimljivijoj odluci.

**Česte greške u odgovoru.** „Mi smo” umesto „ja sam” (sakriva tvoj doprinos); nabrajanje tehnologija bez problema koje rešavaju; priča od deset minuta bez pauze; tvrdnja da je sve savršeno (refleksija je znak seniornosti); tehnologija u CV-ju o kojoj ne umeš da odgovoriš na prvo pitanje.

## Lab

1. Napiši svoju priču od dva minuta po strukturi iz lekcije i snimi je telefonom; preslušaj i skrati sve što ne nosi informaciju.
2. Napiši 4 STAR priče (tehnički problem, greška, nesuglasica, brzo učenje), svaku u četiri rečenice.
3. Za svaku odluku iz tabele odgovori naglas „zašto” i „šta bi menjao”, bez gledanja.
4. Neka te neko prekida pitanjima („zašto ne JWT?”, „šta ako baza padne?”) i vežbaj kratak odgovor pa povratak priči.
5. Pripremi 3 pitanja za firmu kojoj se javljaš, posle čitanja njihovog sajta i oglasa.

**Gotovo je kad:** priču ispričaš za dva minuta bez beleški, a na svako „zašto” iz tabele odgovaraš rečenicom razloga i rečenicom cene.

## Pitanja sa intervjua

**P: „Ispričaj mi o projektu na kome si radio.”**
Za oko dva minuta: problem i za koga (kontekst), šta si TI uradio (arhitektura, ključne odluke), jedna konkretna teškoća i kako si je rešio, i rezultat, sa brojem ako ga imaš. Završi time šta bi danas uradio drugačije. Pripremi da ideš u dubinu na svaku odluku.

**P: Šta je STAR metoda?**
Struktura odgovora na bihejvioralna pitanja: Situation (kontekst), Task (tvoj zadatak), Action (šta si konkretno uradio), Result (ishod i šta si naučio). Najviše vremena ide na Action, i to u prvom licu.

**P: Kako odgovaraš na „Šta bi uradio drugačije?”**
Iskreno i konkretno, uz razlog: npr. „ranije bih uveo integracione testove, jer sam bug sa transakcijama otkrio tek ručno”. To pokazuje da razmišljaš o sopstvenim odlukama, što se ceni više od tvrdnje da je sve bilo savršeno.

**P: Kako pričaš o projektu koji si pravio uz AI asistenta?**
Iskreno: šta je generisano, kako si proverio (testovi, dokumentacija, eksperiment) i gde si uhvatio grešku asistenta. Ispitivač proverava da li razumeš kod koji je tvoj, pa za svaku važnu odluku treba da znaš razlog i alternativu bez gledanja u kod.

**P: Koja pitanja postavljaš firmi na kraju intervjua?**
Pitanja o radu, ne o pogodnostima: kako izmena stiže od zadatka do produkcije i ko radi code review, kako testiraju, koji su najveći tehnički dugovi i kako se vraćaju, kako izgleda prvih 90 dana i ko je mentor. Pokazuju da razmišljaš o radu u timu.

## Test

### 1. Na šta ide najviše vremena u STAR odgovoru?
- [ ] Situation
- [ ] Task
- [x] Action
- [ ] Result
> Ispitivač želi da čuje šta si TI uradio i kako si razmišljao. Kontekst treba da bude kratak.

### 2. Koji opis doprinosa je najjači?
- [ ] „Mi smo napravili ceo sistem.”
- [x] „Ja sam uveo zaključavanje reda stanja, jer su se pri istovremenim zahtevima gubile promene; test sa deset istovremenih zahteva to sada drži.”
- [ ] „Radio sam na backendu.”
- [ ] „Koristio sam mnogo tehnologija.”
> Konkretno, prvo lice, problem, odluka i rezultat. „Mi” sakriva tvoj doprinos.

### 3. Koliko traje dobar prvi odgovor na „ispričaj o projektu”?
- [ ] 15 sekundi
- [x] Oko dva minuta, pa detalji na pitanja
- [ ] 15 minuta bez prekida
- [ ] Koliko god treba da se kaže sve
> Kratak pregled ostavlja prostor ispitivaču da bira šta ga zanima. Monolog gubi pažnju.

### 4. Kako odgovaraš na pitanje o odluci koju ne bi ponovio?
- [ ] Kažeš da nema takve odluke
- [x] Iskreno navedeš odluku, zašto je bila pogrešna i šta bi danas uradio
- [ ] Okriviš kolegu
- [ ] Promeniš temu
> Refleksija je znak seniornosti. Niko ne veruje da je projekat bez grešaka.

### 5. Šta treba da pripremiš za svaku tehnologiju koju navedeš u CV-ju?
- [ ] Ništa, dovoljno je navesti
- [x] Primer gde si je koristio i zašto baš nju
- [ ] Datum izlaska prve verzije
- [ ] Spisak svih njenih funkcija
> Svaka stavka iz CV-ja je pozivnica za pitanje. Bolje je manje stavki koje umeš da braniš.

## Izvori
- [The STAR method for behavioral interviews (MIT CAPD)](https://capd.mit.edu/resources/the-star-method-for-behavioral-interviews/)
- [Behavioral interviews (Tech Interview Handbook)](https://www.techinterviewhandbook.org/behavioral-interview/)
- [How we hire: interviewing (Google Careers)](https://careers.google.com/how-we-hire/interview/)
=====
---
id: 44
subtitle: "pristup zadatku i računica, vertikalno i horizontalno, stateless, keš i stampede, baza pod opterećenjem, CAP, redovi poruka, Zalihe na više servera"
minutes: 50
---
# 44 Sistem dizajn i skaliranje

„Kako bi napravio…” i „šta bi se desilo kad bi korisnika bilo sto puta više?” Na juniorskom intervjuu se pita ređe, na mediorskom skoro uvek. Ne traži se jedan tačan odgovor, nego da razmišljaš redom, računaš grubo i znaš cenu svake odluke.

## Pojmovi

### Kako pristupiti zadatku

1. **Pitaj za zahteve** (2–3 min). Funkcionalni: šta korisnik radi. Nefunkcionalni: koliko korisnika, koliko čitanja prema upisima, koliko sme da kasni, šta ne sme da se izgubi.
2. **Proceni brojeve** („back of the envelope”). Dan ima 86.400 s; za grubu računicu 100.000.
3. **API i model podataka:** nekoliko endpoint-a i tabela.
4. **Najprostija verzija koja radi:** klijent → aplikacija → baza.
5. **Uska grla**, pa tek onda keš, red poruka, replike. Za svaki dodatak: šta rešava i šta košta.

**Primer: Zalihe za 10.000 prodavnica.** 10.000 firmi × 200 porudžbina dnevno = 2.000.000 dnevno ≈ 23 u sekundi u proseku; vršno (Black Friday) možda 10×, oko 230/s. Svaka porudžbina je nekoliko upisa. To jedan dobro indeksiran Postgres podnosi; usko grlo pre bude broj otvorenih veza i spori pozivi ka prodavnicama nego sama baza. Naglas: „monolit sa jednom bazom je dovoljan dugo; prvo bih merio.”

### Vertikalno i horizontalno

- **Vertikalno:** jači server. Najlakše, bez izmena koda, ali ima plafon i jednu tačku otkaza.
- **Horizontalno:** više istih instanci iza load balancer-a. Traži **stateless** aplikaciju: ništa bitno ne živi u memoriji jednog procesa, jer sledeći zahtev istog korisnika može da stigne na drugu instancu.

Šta obično živi u memoriji procesa i gde ide kad instanci ima više: sesija (kolačić ili Redis), keš (Redis), brojači za rate limit (Redis ili proxy), fajlovi korisnika (objektno skladište, npr. S3), ključevi za šifrovanje kolačića (zajedničko skladište), veze za žive promene (SignalR backplane).

### Keš

| Nivo | Primer | Pazi na |
|---|---|---|
| Browser / HTTP | `Cache-Control`, `ETag` → 304; heš u imenu JS fajla (pogl. 29) | privatni odgovori ne idu u deljene keševe |
| CDN | slike i statički fajlovi blizu korisnika | invalidacija posle deploy-a |
| Aplikacija (memorija) | `IMemoryCache`: najbrže | svaka instanca ima svoj, pa se razlikuju |
| Distribuirani | Redis: zajednički za sve instance | mrežni poziv; još jedan servis |
| Klijent | TanStack Query (pogl. 25) | `staleTime` i invalidacija |

```csharp
// cache-aside: pogledaj u keš; ako nema, pročitaj iz baze i stavi u keš
public Task<CategoryDto[]?> GetCategoriesAsync(Guid tenantId) =>
    cache.GetOrCreateAsync($"categories:{tenantId}", entry =>     // ključ mora da sadrži firmu!
    {
        entry.AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(5);  // TTL: gornja granica zastarelosti
        return db.Categories.Select(c => new CategoryDto(c.Id, c.Name)).ToArrayAsync();
    });
// posle izmene: obriši ključ (invalidacija), sledeće čitanje ga ponovo napuni
cache.Remove($"categories:{tenantId}");
```

- **Invalidacija** je težak deo: kratak TTL (prihvatiš malo zastarelosti) ili brisanje ključa pri svakom upisu (moraš da nađeš sva mesta koja pišu). Ključ sadrži sve od čega rezultat zavisi (firmu, jezik, parametre).
- **Cache stampede:** ključ istekne, a stotine zahteva istovremeno odu u bazu. `IMemoryCache.GetOrCreateAsync` od toga **ne štiti**: 500 istovremenih zahteva za isti prazan ključ pokrene 500 učitavanja. **HybridCache** (`Microsoft.Extensions.Caching.Hybrid`) pusti samo jedno, a ostali čekaju njegov rezultat (isti test: 1 učitavanje), i spaja memoriju sa Redis-om. Zaštita važi unutar jedne instance: na više servera bazu u najgorem slučaju pita po jedna instanca.
- **Šta ne keširati:** stanje zaliha u Zalihama. Mora biti tačno u trenutku prodaje, a čita se brzo iz indeksirane tabele.

### Baza pod opterećenjem

| Tehnika | Šta rešava | Cena |
|---|---|---|
| Indeksi, bolji upiti | prvo i najjeftinije (pogl. 14, 47) | sporiji upisi |
| Connection pool | otvaranje veze je skupo; Npgsql ih čuva i deli | pool ima granicu; dugi upiti ga iscrpe |
| Read replika | čitanja (izveštaji) idu na kopiju | replication lag: upravo upisano se možda još ne vidi |
| Particionisanje | velika tabela podeljena po datumu (stara kretanja) | upit mora da filtrira po ključu particije |
| Sharding | firme podeljene na više baza (po `TenantId`) | upiti preko više firmi i transakcije između baza postaju teški |

**CAP:** kad se mreža između čvorova prekine (P), distribuirani sistem bira između toga da svi vide iste podatke (C) i toga da uvek odgovori (A). Banka i zalihe biraju doslednost; brojač lajkova dostupnost. Jedna Postgres baza nije distribuirana, pa je pitanje relevantno tek sa replikama.

### Redovi poruka

Posao koji ne mora da se završi dok korisnik čeka (email, slanje u prodavnicu, izveštaj) ide u red. Hangfire je red u bazi (pogl. 16). Posebni brokeri: **RabbitMQ** (red zadataka: poruka se obriše kad je obrađena), **Kafka** (dnevnik događaja koji se čuva i više potrošača ga čita svojim tempom, i ponovo), Azure Service Bus / AWS SQS u oblaku. Gotovo svi garantuju **at-least-once**: poruka može stići dvaput, pa obrada mora biti idempotentna, kao kod webhook-a. Za dug posao API vraća **202 Accepted** sa ID-jem, a klijent proverava status ili dobija obaveštenje.

### Zalihe na više servera

```
browseri + prodavnice ──▶ load balancer (TLS, sticky za SignalR)
                              │
               ┌──────────────┼──────────────┐
             App 1          App 2          App 3      (web + Hangfire)
               └──────┬───────┴──────┬───────┘
                 PostgreSQL         Redis
       (podaci, Hangfire red,   (SignalR backplane, keš,
        Data Protection ključevi)  brojači za rate limit)
```

| Deo | Danas (jedan server) | Na više servera |
|---|---|---|
| Prijava (kolačić) | šifrovan Data Protection ključevima iz volumena `/data/keys` | sve instance moraju imati iste ključeve (zajednički volumen, baza ili Redis), inače App 2 ne pročita kolačić sa App 1 i korisnik je odjavljen; isto važi za šifrovane API ključeve prodavnica |
| SignalR | sve veze u jednom procesu | izmena na App 2 ne stiže do veze na App 1 bez backplane-a (Redis pub/sub ili Azure SignalR); uz Redis backplane trebaju i sticky sessions, osim kad svi klijenti koriste samo WebSocket sa `SkipNegotiation` |
| Rate limit, throttle email-a | brojači u memoriji | svaka instanca broji za sebe (N× više); brojači u Redis ili na proxy |
| Hangfire | red u Postgres-u | radi bez izmena: serveri dele red i zaključavanja; periodični posao se izvrši jednom |
| Migracije | pri startu aplikacije | tri instance bi ih pokrenule istovremeno (EF Core 9+ zaključava, ali bolje): poseban korak isporuke |
| Slike artikala | u bazi (do 2 MB, pokriva ih backup i filter firme) | radi; za veće fajlove objektno skladište + CDN |

Odgovor na „kako bi skalirao svoj projekat?”: „Danas je jedna instanca dovoljna i jeftinija. Pre druge instance treba: zajednički Data Protection ključevi, Redis backplane za SignalR, brojači u Redis-u i migracije kao poseban korak. Hangfire već radi sa više servera.”

## Dublje

**Brojevi koje vredi znati (red veličine).** Čitanje iz memorije: nanosekunde; upit u indeksiranoj tabeli na istom serveru: oko milisekunde; poziv drugog servisa u istom data centru: milisekunde; zahtev preko kontinenta: desetine do stotinu milisekundi. Zato keš u memoriji pobeđuje Redis, a Redis pobeđuje spori upit, i zato N+1 upita preko mreže boli više nego lokalno.

**Idempotentnost u praksi.** Kod at-least-once isporuke (redovi, webhook-ovi, ponovljeni HTTP zahtevi) obrada mora da da isti rezultat kad se ponovi: jedinstven indeks na ID-ju poruke, upis „obrađeno” u istoj transakciji sa efektom, ili kao u Zalihama: izračunaj ciljno stanje i primeni samo razliku. „Exactly once” od brokera se ne očekuje; dobija se idempotentnom obradom.

**Kad ne mikroservisi.** Mikroservisi rešavaju organizacioni problem (mnogo timova, nezavisna isporuka) i skaliranje delova različitom brzinom, a donose mrežne pozive, distribuirane transakcije, posebne baze i složen deploy. Za jedan tim je modularni monolit sa jasnim granicama skoro uvek bolji prvi korak; granice se kasnije mogu izdvojiti (pogl. 1, 13).

## Lab

1. Za aplikaciju „skraćivač linkova” (100 miliona otvaranja mesečno, 1% su novi linkovi) izračunaj čitanja i upise u sekundi i veličinu baze za godinu dana.
2. Nacrtaj najprostiju verziju, pa označi prvo usko grlo i šta bi dodao.
3. Napiši konzolni program koji 500 puta istovremeno traži isti prazan ključ preko `IMemoryCache.GetOrCreateAsync`, pa preko HybridCache-a, i izbroj pozive „baze”.
4. Za svoj projekat napravi tabelu „danas / na više servera” kao za Zalihe.
5. Objasni na primeru korpe u prodavnici: šta bi bilo C, a šta A izbor pri prekidu mreže.

**Gotovo je kad:** na zadatak „dizajniraj X” krećeš od pitanja i računice, crtaš najprostiju verziju i za svaki dodatak kažeš šta rešava i šta košta.

## Pitanja sa intervjua

**P: Kako bi skalirao API koji ne stiže da obradi saobraćaj?**
Prvo meri gde je usko grlo (CPU, baza, spoljni servis). Ako je API, učini ga stateless (sesije i keš van procesa, npr. Redis) i pokreni više instanci iza load balancer-a. Ako je baza: indeksi, keširanje čitanja, read replike, a teške poslove izmesti u red (queue) i pozadinske radnike.

**P: Šta je cache-aside i koji je glavni problem keširanja?**
Aplikacija prvo pita keš; ako nema, čita iz baze i upiše u keš sa rokom (TTL). Glavni problem je invalidacija: posle izmene podataka keš mora da se obriše ili ističe, inače korisnici vide zastarele podatke. Zato se kešira ono što se retko menja ili gde je kratka zastarelost prihvatljiva.

**P: Zašto i kada uvodiš red poruka (queue)?**
Kad posao ne mora da se završi tokom zahteva (e-mail, izveštaj, obrada slike), ili da se izgladi nagli talas zahteva. API upiše poruku i odmah odgovori, a radnici obrađuju svojim tempom. Cena: obrada je asinhrona, poruke mogu stići više puta, pa treba idempotentnost.

**P: Zašto `IMemoryCache.GetOrCreateAsync` ne štiti od cache stampede-a, a HybridCache štiti?**
`IMemoryCache` ne zna da je učitavanje istog ključa već u toku, pa 500 istovremenih zahteva za prazan ključ pokrene 500 upita u bazu. HybridCache pusti jedno učitavanje, a ostali zahtevi čekaju njegov rezultat. Zaštita važi unutar jedne instance; na više servera bazu pita najviše po jedna instanca.

**P: Šta mora da se promeni u Zalihama pre druge instance aplikacije?**
Zajednički Data Protection ključevi (inače App 2 ne pročita kolačić sa App 1), Redis backplane za SignalR uz sticky sessions, brojači za rate limit u Redis-u ili na proxy-ju i migracije kao poseban korak isporuke. Hangfire već radi sa više servera, jer je red u Postgres-u.

## Test

### 1. Šta je uslov da API može da se skalira horizontalno (više instanci)?
- [ ] Da ima više jezgara
- [x] Da instance ne čuvaju stanje korisnika u svojoj memoriji (stateless)
- [ ] Da koristi gRPC
- [ ] Da baza bude na istom serveru
> Ako je sesija u memoriji jedne instance, sledeći zahtev na drugoj je ne vidi. Stanje ide u bazu ili distribuirani keš.

### 2. Šta je glavni rizik keširanja?
- [ ] Previše slobodne memorije
- [x] Zastareli podaci kad se izvor promeni a keš ne
- [ ] Sporiji odgovori
- [ ] Gubitak podataka u bazi
> Keš je kopija. Bez dobre invalidacije ili TTL-a korisnik vidi staro stanje.

### 3. Čemu služe read replike baze?
- [ ] Za backup umesto snimaka
- [x] Da prime upite za čitanje i rasterete glavnu bazu koja prima upise
- [ ] Da ubrzaju upise
- [ ] Da zamene indekse
> Upisi idu na primarnu, čitanja mogu na replike. Replike kasne malo za primarnom, pa čitanje odmah posle upisa ide na primarnu.

### 4. Korisnik zatraži izveštaj koji se pravi 2 minuta. Kako to dizajniraš?
- [ ] HTTP zahtev koji čeka 2 minuta
- [x] API upiše posao u red i vrati 202 sa ID-jem; radnik pravi izveštaj, a klijent proverava status ili dobije obaveštenje
- [ ] Povećati timeout na 10 minuta
- [ ] Praviti izveštaj u pregledaču
> Dugi poslovi ne drže HTTP vezu. 202 Accepted kaže „primljeno, radi se”.

### 5. Šta je rate limiting?
- [ ] Kompresija odgovora
- [x] Ograničenje broja zahteva po klijentu u vremenu, da jedan klijent ne obori servis
- [ ] Keširanje u CDN-u
- [ ] Sortiranje zahteva po prioritetu
> ASP.NET Core ima ugrađen RateLimiter middleware. Odgovor na prekoračenje je 429 Too Many Requests.

## Izvori
- [HybridCache library in ASP.NET Core (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/performance/caching/hybrid)
- [Cache in-memory in ASP.NET Core (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/performance/caching/memory)
- [ASP.NET Core SignalR hosting and scaling (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/signalr/scale)
- [Configure ASP.NET Core Data Protection (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/configuration/overview)
- [Rate limiting middleware in ASP.NET Core (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/performance/rate-limit)
- [Table Partitioning (PostgreSQL)](https://www.postgresql.org/docs/current/ddl-partitioning.html)
- [Hot Standby: read replike (PostgreSQL)](https://www.postgresql.org/docs/current/hot-standby.html)
- [Running multiple server instances (Hangfire)](https://docs.hangfire.io/en/latest/background-processing/running-multiple-server-instances.html)
- [Azure Architecture Center: guide (Microsoft Learn)](https://learn.microsoft.com/en-us/azure/architecture/guide/)
=====
---
id: 45
subtitle: "async zamke, memorija i GC, jednakost i kolekcije, decimal i double, EF Core zamke, novije mogućnosti C#-a"
minutes: 50
---
# 45 .NET: zamke i dublja pitanja

Pitanja kojima se proverava da li neko zna **zašto**, a ne samo kako. Većina počinje sa „šta nije u redu sa ovim kodom?”. Svaki primer ispod je pokrenut na .NET 10, a EF Core primeri protiv pravog Postgres-a.

## Pojmovi

### Async zamke

```csharp
// 1. Blokiranje asinhronog koda
var item = repo.GetAsync(id).Result;          // ili .Wait(), .GetAwaiter().GetResult()
// nit čeka i ništa ne radi; pod opterećenjem ponestane niti (thread pool starvation),
// a u WinForms/WPF i starom ASP.NET-u (Framework) ovo je i deadlock

// 2. async void
public async void Save() { ... }              // pozivalac ne može da sačeka ni da uhvati izuzetak;
                                              // izuzetak ruši proces. Samo za event handlere.
// 3. Isti DbContext iz dve operacije istovremeno
var a = db.Items.CountAsync();
var b = db.Orders.CountAsync();
await Task.WhenAll(a, b);                     // InvalidOperationException: "A second operation was started
                                              // on this context instance..." DbContext nije thread-safe.
// 4. Nezavisni pozivi jedan za drugim
var rates = await http.GetRatesAsync();       // 300 ms
var stock = await shop.GetStockAsync();       // 300 ms → ukupno 600 ms
var ratesTask = http.GetRatesAsync(); var stockTask = shop.GetStockAsync();
await Task.WhenAll(ratesTask, stockTask);     // ~300 ms (samo ako NE dele DbContext)
```

| Pojam | Kratko |
|---|---|
| `ConfigureAwait(false)` | nastavi na bilo kojoj niti, ne na originalnom kontekstu. ASP.NET Core nema `SynchronizationContext`, pa u aplikaciji ne menja ništa; koristi se u bibliotekama koje mogu završiti u UI aplikaciji. |
| `CancellationToken` | prosledi ga do kraja (EF, `HttpClient`). Kad korisnik zatvori stranicu, `HttpContext.RequestAborted` prekine i upit u bazi. |
| `ValueTask` | bez alokacije kad se rezultat često zna odmah (keš); sme da se await-uje samo jednom. |
| `IAsyncEnumerable<T>` | niz koji stiže deo po deo (`await foreach`); izvoz velikog broja redova bez učitavanja svih u memoriju. |
| `Task.Run` u kontroleru | ne ubrzava ništa: prebaci posao na drugu nit iz istog pool-a. CPU posao van zahteva ide u red poslova. |
| `lock` i `await` | `await` u `lock` bloku je greška kompajlera (CS1996). Za asinhrono međusobno isključivanje: `await sem.WaitAsync()` … `Release()` u `finally` (`SemaphoreSlim`). Od .NET 9 za obično zaključavanje postoji tip `System.Threading.Lock`. |

### Memorija i performanse

```csharp
// string je nepromenljiv: svako += pravi novi string → O(n²) za n spajanja
var csv = ""; foreach (var r in rows) csv += r + "\n";
var sb = new StringBuilder(); foreach (var r in rows) sb.AppendLine(r);   // O(n)

// IEnumerable je recept, ne rezultat: svako nabrajanje ponovo izvršava filter
IEnumerable<Item> low = items.Where(i => i.Stock < i.Min);   // ništa se još nije izvršilo
if (low.Any()) Send(low.Count(), low);     // filter radi pri svakom prolazu; nad IQueryable su to odvojeni SQL upiti
var list = low.ToList();                   // izvrši jednom

object o = 42;                             // boxing: vrednosni tip upakovan u object na heap-u
```

- **GC generacije:** novi objekti su u generaciji 0 (često i jeftino čišćenje); ko preživi ide u 1, pa u 2 (retko i skupo). Objekti od 85.000 bajtova i više idu u **Large Object Heap**. Kratkoživi mali objekti su jeftini, dugoživi veliki skupi.
- **Curenje memorije postoji i uz GC:** statička lista koja samo raste, event handler koji se nikad ne odjavi, keš bez isteka, singleton koji drži scoped servis (pogl. 9).
- **`Span<T>`:** pogled na deo niza ili stringa bez kopiranja; u parserima i bibliotekama, u poslovnom kodu retko.
- **Meri pre optimizacije:** BenchmarkDotNet za mikro merenja, `dotnet-counters` i `dotnet-trace` za živ proces.

### Jednakost, kolekcije, tipovi

```csharp
record Money(decimal Amount, string Currency);
new Money(5, "RSD") == new Money(5, "RSD")      // true: record poredi vrednosti
new Item("A") == new Item("A")                  // false: klasa poredi reference

decimal d = 0.1m + 0.2m;    // 0.3 tačno: za novac i količine
double  x = 0.1 + 0.2;      // 0.30000000000000004: binarni razlomci, za merenja i grafiku
```

| Pitanje | Odgovor |
|---|---|
| `IEnumerable`, `ICollection`, `IList`, `IReadOnlyList`? | samo nabrajanje → + `Count`/`Add`/`Remove` → + indeks. Za povratnu vrednost `IReadOnlyList`: ima `Count` i indeks, a ne može da se menja. |
| Niz ili `List`? | niz ima fiksnu dužinu; lista raste (iza je niz koji se udvostručuje). |
| `Dictionary` i `GetHashCode`? | traži po hešu, pa po `Equals`; ako promeniš polje od kog zavisi heš posle ubacivanja, element se više ne nalazi. |
| `ConcurrentDictionary`? | kad više niti piše u isti rečnik (keš u singleton-u). Običan `Dictionary` nije thread-safe. |
| `sealed`, `abstract`, `virtual`? | ne može se naslediti / mora se naslediti / sme se prepisati (`override`). |
| `==` ili `Equals` za string? | oba porede sadržaj (operator je preopterećen), ali samo kad su promenljive tipa `string`; preko `object` `==` poredi reference. Bez obzira na velika slova: `string.Equals(a, b, StringComparison.OrdinalIgnoreCase)`. |
| `is null` ili `== null`? | `is null` ne može da prevari preopterećen operator `==`. |
| struct u `List`-i? | indekser vraća kopiju, pa `lista[0].X = 5` ne prolazi (CS1612); kod niza radi, jer indeksiranje daje referencu na element. |

### EF Core zamke

```csharp
db.Items.ToList().Where(i => i.Sku == sku)            // cela tabela u memoriju, filter u C#-u
db.Items.Where(i => i.Sku == sku).ToList()            // WHERE u SQL-u

db.Orders.Include(o => o.Lines).ToListAsync()          // sve kolone, praćenje promena
db.Orders.Select(o => new OrderRow(o.Id, o.Number, o.Lines.Count)).ToListAsync()  // samo potrebno

// masovno brisanje bez učitavanja (EF 7+): zaobilazi Change Tracker i SaveChanges.
// Zalihe: noćno čišćenje webhook događaja za sve firme, pa uz IgnoreQueryFilters()
await db.WebhookEvents.IgnoreQueryFilters().Where(e => e.ReceivedAt < before).ExecuteDeleteAsync(ct);

// sirovi SQL: interpolacija u FromSql postaje PARAMETAR (@p0), nije spajanje stringa
db.Items.FromSql($"SELECT * FROM \"Items\" WHERE \"Sku\" = {sku}")
```

- **Cartesian explosion:** `Include` dve kolekcije (stavke i slike) pomnoži redove; `AsSplitQuery()` ih učita u odvojenim upitima.
- **Lazy loading** lako pravi N+1; Zalihe ga ne uključuju, sve se učitava eksplicitno.
- **Gledaj SQL:** `ToQueryString()` ili log kategorije `Microsoft.EntityFrameworkCore.Database.Command`.
- **Dugoživ `DbContext`** (singleton) gomila praćene objekte i deli se između niti: uvek scoped; za paralelne upite `IDbContextFactory`.

### Novije mogućnosti C#-a

```csharp
// primary constructor (C# 12): parametri dostupni u celoj klasi; čest oblik za DI
public class StockService(IAppDbContext db, ICurrentUser currentUser, IUserDirectory users,
    StockPushService stockPush, TimeProvider timeProvider) { ... }

// collection expressions (C# 12)
Guid[] tenants = [.. _changedTenants];
IReadOnlyList<string> except = string.IsNullOrEmpty(source) ? [] : [source];

// pattern matching sa svojstvima
if (ctx.Connection.RemoteIpAddress is { } address) ...
if (entry.State is EntityState.Added or EntityState.Modified) ...

// required (C# 11): objekat ne može da se napravi bez ovog svojstva
public required string Name { get; init; }

// C# 14 (.NET 10): field u svojstvu, bez ručnog polja
public string Name { get; set => field = value.Trim(); } = "";
// C# 14: extension members (i svojstva, ne samo metode)
static class StringExt { extension(string s) { public string Shout => s.ToUpperInvariant() + "!"; } }
```

C# 15 je izašao sa .NET 11 (10. 11. 2026.) i donosi union tipove (`union`, uz proveru da `switch` pokriva sve slučajeve). .NET 11 je STS (dve godine podrške); .NET 10 ostaje LTS izbor za produkciju, a .NET 8 i 9 su tada izašli iz podrške.

## Dublje

**Zašto `.Result` blokira bez deadlock-a u ASP.NET Core-u, a ipak je loše.** Stari ASP.NET i UI aplikacije imaju `SynchronizationContext` koji dozvoljava samo jednu nit; `await` čeka da se vrati na nju, a nju drži `.Result`: deadlock. ASP.NET Core ga nema, pa se nastavak izvrši na drugoj niti, ali nit koja čeka i dalje stoji neiskorišćena. Pod opterećenjem thread pool dodaje niti sporo, pa zahtevi čekaju na slobodnu nit: kašnjenje raste bez opterećenja CPU-a. „Async all the way.”

**Async ne ubrzava jedan zahtev.** Zahtev koji čeka bazu 50 ms traje 50 ms i sa `await`. Dobitak je u propusnosti: dok čeka, nit služi druge zahteve, pa isti server podnese mnogo više istovremenih korisnika.

**`record` nije uvek vrednost.** Record poredi svojstva preko njihovog `Equals`; ako je svojstvo `List<T>`, poredi se referenca liste, pa dva recorda sa istim elementima u različitim listama nisu jednaka. Za DTO-ove sa kolekcijama jednakost recorda zato nije duboka.

## Lab

1. Napiši metodu sa `async void` koja baca izuzetak i vidi da proces pada; promeni u `async Task` i uhvati izuzetak.
2. Na istom `DbContext`-u pokreni dva upita sa `Task.WhenAll` i pročitaj grešku; reši sa `IDbContextFactory` ili redom.
3. Napiši `IEnumerable` filter sa `Console.Write` unutar lambde i prebroj koliko puta radi za `Any`, `Count` i `ToList`.
4. Pozovi `FromSql` sa vrednošću `x'; DROP TABLE ...` i pogledaj `ToQueryString()`: vrednost je parametar.
5. Pokušaj `await` u `lock` bloku (CS1996) i prepravi sa `SemaphoreSlim`.
6. Za tri primera iz tabele „Jednakost” napiši kratak program koji pokazuje odgovor.

**Gotovo je kad:** za svaki primer „šta nije u redu” kažeš šta se tačno dešava, zašto, i kako se ispravlja.

## Pitanja sa intervjua

**P: Zašto je opasno dvaput proći isti IEnumerable?**
Ako je IEnumerable LINQ upit ili `yield` metoda, svaki prolaz ga ponovo izvršava: dva SQL upita, dva čitanja fajla, a rezultati mogu da se razlikuju. Ako ti treba više prolaza, materijalizuj jednom sa ToList().

**P: DateTime.Now ili DateTime.UtcNow?**
Za čuvanje i poređenje vremena UTC (ili DateTimeOffset), jer lokalno vreme zavisi od servera i ima letnje računanje vremena (sat se ponavlja ili preskače). Lokalno vreme samo za prikaz korisniku. Za testabilnost se koristi TimeProvider.

**P: Šta se dešava kad struct staviš u List i pokušaš da mu promeniš polje?**
Indekser vraća KOPIJU struct-a, pa `lista[0].X = 5` ne prolazi kompajliranje (CS1612), jer bi menjao privremenu kopiju. Struct-ovi treba da budu nepromenljivi (readonly struct), a izmena se radi zamenom cele vrednosti.

**P: Zašto `async void` ruši proces?**
Metoda nema `Task` koji bi nosio izuzetak, pa izuzetak posle prvog `await`-a ode direktno u kontekst niti, a bez njega postaje neobrađen izuzetak koji gasi proces. Pozivalac ne može ni da sačeka završetak. `async void` je samo za event handlere; sve ostalo vraća `Task`.

**P: Zašto `await` ne može u `lock` blok i šta se koristi umesto toga?**
`lock` pripada niti, a posle `await`-a nastavak može da radi na drugoj niti, pa bi otključavanje bilo na pogrešnoj niti; kompajler zato javlja CS1996. Za asinhrono međusobno isključivanje koristi se `SemaphoreSlim(1, 1)`: `await WaitAsync()`, pa `Release()` u `finally`.

**P: Šta je novo u C# 14 i C# 15?**
C# 14 (.NET 10, LTS): ključna reč `field` u svojstvima i extension members (svojstva i statički članovi kao proširenja). C# 15 (.NET 11, novembar 2026, STS): union tipovi, zatvorene hijerarhije, argumenti u collection expressions, labeled break/continue. Za produkciju je i dalje .NET 10 LTS.

## Test

### 1. Šta ispisuje kod?
```csharp
var akcije = new List<Action>();
for (int i = 0; i < 3; i++)
    akcije.Add(() => Console.Write(i));
foreach (var a in akcije) a();
```
- [ ] 012
- [x] 333
- [ ] 222
- [ ] Greška pri kompajliranju
> U `for` petlji sve lambde hvataju istu promenljivu i, koja je posle petlje 3. (U `foreach` od C# 5 svaka iteracija ima svoju promenljivu, pa bi bilo 012.)

### 2. Koliko SQL upita šalje ovaj kod?
```csharp
IEnumerable<Kupac> kupci = db.Kupci.Where(k => k.Aktivan);
var broj = kupci.Count();
var prvi = kupci.First();
```
- [ ] 1
- [x] 2
- [ ] 0
- [ ] 3
> Svaki prolaz izvršava upit ponovo: jedan za Count, jedan za First. ToList bi dao jedan upit (ali učitao sve redove), pa biraj prema potrebi.

### 3. Šta ispisuje kod?
```csharp
object a = "hunter";
object b = new string("hunter".ToCharArray());
Console.WriteLine(a == b);
```
- [ ] True
- [x] False
- [ ] Greška pri kompajliranju
- [ ] NullReferenceException
> Promenljive su tipa object, pa `==` poredi reference, a to su dva različita objekta. `a.Equals(b)` ili poređenje kao string bi dalo True.

### 4. Zašto se `lista[0].X = 5;` ne kompajlira kad je `lista` tipa `List<Tacka>`, a Tacka je struct?
- [ ] List ne podržava struct
- [x] Indekser vraća kopiju struct-a, pa bi izmena bila izgubljena
- [ ] Polje X je private
- [ ] Mora se koristiti `ref` pri dodavanju
> Kompajler sprečava tihu grešku. Kod niza (`niz[0].X = 5`) radi, jer indeksiranje niza daje referencu na element.

### 5. Šta je pravi izbor za vreme kada je porudžbina napravljena, ako server može biti u drugoj vremenskoj zoni?
- [ ] DateTime.Now
- [x] DateTime.UtcNow ili DateTimeOffset
- [ ] string sa lokalnim vremenom
- [ ] Broj sekundi od ponoći
> UTC je nedvosmislen i ne skače pri prelasku na letnje vreme. Pretvaranje u lokalno vreme ide tek u prikazu.

## Izvori
- [Asynchronous programming scenarios (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/csharp/asynchronous-programming/async-scenarios)
- [EF Core: Asynchronous Programming, DbContext i istovremene operacije (Microsoft Learn)](https://learn.microsoft.com/en-us/ef/core/miscellaneous/async)
- [Efficient Querying (Microsoft Learn)](https://learn.microsoft.com/en-us/ef/core/performance/efficient-querying)
- [SQL Queries: FromSql (Microsoft Learn)](https://learn.microsoft.com/en-us/ef/core/querying/sql-queries)
- [Fundamentals of garbage collection (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/standard/garbage-collection/fundamentals)
- [Lock statement errors, CS1996 (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/csharp/language-reference/compiler-messages/lock-semantics)
- [Records (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/csharp/fundamentals/types/records)
- [What's new in C# 14 (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-14)
- [What's new in C# 15 (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/csharp/whats-new/csharp-15)
=====
---
id: 46
subtitle: "šta ispisuje JavaScript: event loop, var i let, this, kopije, sitnice; debounce i Promise na tabli; React zamke: setter, stale closure, zavisnosti, key, StrictMode"
minutes: 45
---
# 46 JavaScript i React: zamke i dublja pitanja

Na frontend intervjuima je omiljen format „šta ispisuje ovaj kod?”. Pokušaj da odgovoriš pre nego što pročitaš rešenje ispod koda. Svi JavaScript primeri su pokrenuti u Node-u 24, a React primeri sa React-om 19.3 u testu (jsdom).

## Pojmovi

### Šta ispisuje? JavaScript

```js
// 1. Event loop
console.log('A')
setTimeout(() => console.log('B'), 0)
Promise.resolve().then(() => console.log('C'))
console.log('D')
```

**A D C B.** Prvo ide sav sinhroni kod. Zatim **mikrozadaci** (Promise `then`, nastavak posle `await`), i to svi, pa tek onda sledeći **makrozadatak** (`setTimeout`, događaj, render browsera). `setTimeout(…, 0)` znači „što pre, ali posle svega ovoga”.

```js
// 2. var i closure u petlji
for (var i = 0; i < 3; i++) setTimeout(() => console.log(i))
for (let j = 0; j < 3; j++) setTimeout(() => console.log(j))
```

**3 3 3, pa 0 1 2.** `var` ima jednu promenljivu za celu funkciju; kad tajmeri krenu, ona je već 3. `let` pravi novu promenljivu za svaki krug petlje.

```js
// 3. this
const shop = {
  name: 'Nit',
  regular() { return this.name },
  arrow: () => this?.name,
}
shop.regular()                  // 'Nit'
shop.arrow()                    // undefined: arrow funkcija nema svoj this, uzima ga iz okoline
const f = shop.regular; f()     // TypeError u modulu (strict mode): this je undefined
```

`this` zavisi od toga **kako** je funkcija pozvana, ne gde je napisana. Zato se metoda koja se prosleđuje kao callback veže (`bind`) ili piše kao arrow funkcija.

```js
// 4. Reference i kopije
const a = { qty: 1, tags: ['x'] }
const b = { ...a }              // plitka kopija
b.qty = 2; b.tags.push('y')
console.log(a.qty, a.tags)      // 1 ['x','y']: niz je i dalje zajednički
const c = structuredClone(a)    // duboka kopija
```

```js
// 5. Sitnice koje se pitaju
typeof null                     // 'object' (istorijska greška jezika)
0.1 + 0.2 === 0.3               // false; zato Zalihe računaju novac na serveru, u decimal-u
[10, 9, 1].sort()               // [1, 10, 9]: sortira kao stringove; treba .sort((x, y) => x - y)
[] + []                         // '' ; zato uvek === i bez oslanjanja na konverzije
'5' + 1, '5' - 1                // '51' i 4: + sa stringom spaja, - pretvara u broj
```

### Napiši na tabli

```ts
// debounce: pozovi fn tek kad prođe ms bez novih poziva (pretraga dok kucaš)
function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return (...args: A) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}
// throttle je srodan: najviše jednom na ms (skrol, promena veličine prozora)

// isti posao kao hook: vrednost koja kasni za unosom
function useDebounced<T>(value: T, ms = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms)
    return () => clearTimeout(t)              // nov unos poništi stari tajmer
  }, [value, ms])
  return debounced
}
```

Zalihe za to koriste gotov `useDebouncedValue` iz Mantine-a (pretraga artikala čeka 150 ms posle poslednjeg slova); na tabli se traži da ga napišeš sam.

```ts
await Promise.all([a(), b()])            // sve, ili prva greška (ostali i dalje rade, ali se rezultat gubi)
await Promise.allSettled([a(), b()])     // sve, svaki sa statusom fulfilled/rejected
await Promise.race([a(), timeout(5000)]) // ko prvi završi (uspeh ili greška)
await Promise.any([a(), b()])            // prvi uspeh; greška tek ako svi padnu
```

### Šta ispisuje? React

```tsx
// 1. Tri puta isti setter
const [count, setCount] = useState(0)
function addThree() {
  setCount(count + 1); setCount(count + 1); setCount(count + 1)
}
```

**1, ne 3.** `count` je u ovom renderu konstanta 0; tri puta se zakaže „postavi na 1”. Ispravno: `setCount((c) => c + 1)`, funkcija dobija najnoviju vrednost. `console.log(count)` odmah posle settera i dalje ispisuje staru vrednost: novo stanje stiže u sledećem renderu.

```tsx
// 2. Zastareo closure (stale closure)
useEffect(() => {
  const id = setInterval(() => setSeconds(seconds + 1), 1000)
  return () => clearInterval(id)
}, [])                           // seconds je zauvek 0 → ekran stane na 1
// rešenje: setSeconds((s) => s + 1)
```

```tsx
// 3. Objekat u nizu zavisnosti
const filter = { search, page }   // nov objekat u SVAKOM renderu
useEffect(() => { load(filter) }, [filter])   // efekat ide posle svakog rendera
// rešenje: zavisnosti search i page, ili useMemo za filter (React Compiler ga pamti sam)
```

```tsx
// 4. key = indeks
{rows.map((row, i) => <Row key={i} row={row} />)}
// obrišeš prvi red: React misli da je nestao POSLEDNJI, pa stanje (uneta vrednost
// u inputu, otvoren meni) ostane na pogrešnom redu. key mora da bude ID iz podataka.
```

```tsx
// 5. Zašto se efekat izvrši dvaput?
useEffect(() => {
  const conn = connect()
  return () => conn.stop()       // bez ovoga: dve veze (useLiveUpdates u Zalihama, pogl. 30)
}, [])
// U razvoju StrictMode namerno radi connect → stop → connect, da otkrije efekte bez cleanup-a.
// U produkciji se to ne dešava.
```

```tsx
// 6. && sa brojem
{items.length && <List items={items} />}   // prazan niz: na ekranu „0”
{items.length > 0 && <List items={items} />}
```

### Pojmovi koji se pitaju

| Pojam | Kratko |
|---|---|
| Error boundary | komponenta koja uhvati grešku pri renderu dece i pokaže zamenski UI umesto bele stranice. Ne hvata greške u event handler-ima ni u asinhronom kodu. React Router ima `errorElement` (ili `ErrorBoundary`) po ruti. |
| Suspense | „dok ovo nije spremno, pokaži fallback”: za lazy komponente i za podatke (biblioteke koje ga podržavaju, `use(promise)`). |
| `useTransition`, `useDeferredValue` | ažuriranje manje hitno, da kucanje ostane glatko dok se velika lista ponovo crta. |
| React 19 | Actions (async funkcija u `<form action>`), `useActionState`, `useOptimistic`, `use(promise)`, `ref` kao običan prop, `<Context value>`. React Compiler 1.0 sam dodaje memoizaciju, pa ručni `useMemo`/`useCallback` postaju ređi. |
| Server Components, Next.js | komponente koje se izvršavaju na serveru i šalju gotov rezultat; dobro za javne stranice i SEO. Zalihe su SPA iza prijave, bez SEO-a, pa su Vite i React Router jednostavniji izbor. |
| Redux, Zustand, Jotai | globalno stanje klijenta. Kad su podaci sa servera u TanStack Query-ju, a filter u URL-u, globalnog stanja ostane malo; Zalihe imaju mali Zustand store (brza pretraga, forma za utisak, pogl. 30). |
| Kontrolisan / nekontrolisan input | vrednost u stanju i `onChange` / vrednost u DOM-u, čita se ref-om (react-hook-form radi nekontrolisano zbog brzine). |
| Portal | renderuje dete na drugom mestu u DOM-u (modal na kraju `body`), a u React stablu ostaje gde jeste (context radi). |
| Hidracija | React „oživi” HTML koji je server poslao (SSR); kad se server i klijent ne slažu, upozorenje o neslaganju. |

## Dublje

**Event loop sa `await`.** `await x` je „ostatak funkcije ide kao mikrozadatak kad se x završi”. Zato `async` funkcija radi sinhrono do prvog `await`-a, a beskonačan lanac mikrozadataka može da zaledi stranicu isto kao petlja: browser crta tek kad se red mikrozadataka isprazni.

**Batching u React-u 18+.** React skuplja sve izmene stanja iz istog događaja, tajmera ili Promise-a i renderuje jednom. Zato tri settera daju jedan render, a pročitana vrednost je ona iz trenutnog rendera. Ako treba odmah izmeriti DOM posle izmene, postoji `flushSync`, ali to je retko.

**Zašto `key` nije samo upozorenje.** React po `key`-u odlučuje da li je element isti između rendera. Promena `key`-a namerno briše stanje komponente (koristan trik: `<Form key={item.id} />` resetuje formu kad se promeni artikal), a indeks kao `key` u listi koja se menja pogrešno prenosi stanje.

## Lab

1. Pokreni primere 1–5 u Node-u ili konzoli browsera i pre pokretanja zapiši svoj odgovor.
2. Napiši `debounce` i `throttle` u TypeScript-u i test sa lažnim tajmerima (`vi.useFakeTimers`).
3. Napiši komponentu sa tri poziva settera i test (RTL) koji pokazuje 1; prepravi na funkcijski oblik i pokaži 3.
4. Napravi listu sa `key={i}` i input-om u svakom redu; obriši prvi red i vidi gde je ostao unet tekst; prepravi na ID.
5. U StrictMode-u zabeleži redosled efekta i cleanup-a; ukloni cleanup i pokaži dupli `connect`.
6. Objasni naglas razliku `Promise.all`, `allSettled`, `race` i `any` na primeru tri poziva API-ja.

**Gotovo je kad:** za svaki „šta ispisuje” odgovoriš pre pokretanja i objasniš zašto, a `debounce` napišeš na tabli bez gledanja.

## Pitanja sa intervjua

**P: Zašto `{broj && <Bedz />}` ponekad prikaže „0”?**
`&&` vraća levu vrednost ako je lažna. Za broj 0 izraz je 0, a React broj 0 prikazuje kao tekst. Ispravno: `{broj > 0 && <Bedz />}` ili ternarni operator.

**P: Zašto `setInterval(() => setBroj(broj + 1), 1000)` u efektu sa `[]` ostane na 1?**
Efekat se izvršio jednom i lambda je uhvatila `broj` iz prvog iscrtavanja (0). Svake sekunde postavlja 0 + 1. Rešenje je funkcijski oblik `setBroj(b => b + 1)`, uz cleanup `clearInterval`.

**P: Zašto je `0.1 + 0.2 !== 0.3` u JS-u?**
Brojevi su binarni IEEE 754 double, a 0.1 i 0.2 nemaju tačan binarni zapis, pa je zbir 0.30000000000000004. Za novac se računa u najmanjim jedinicama (pare kao celi brojevi) ili se koristi biblioteka za decimale.

**P: Zašto ovaj kod ispisuje A D C B: `log('A'); setTimeout(() => log('B')); Promise.resolve().then(() => log('C')); log('D')`?**
Prvo se izvrši sav sinhroni kod (A, D). Zatim svi mikrozadaci, kao Promise `then` i nastavak posle `await` (C). Tek onda sledeći makrozadatak, kao tajmer ili događaj (B). `setTimeout(…, 0)` znači „posle svega ovoga”, ne „odmah”.

**P: Zašto `key={index}` u listi pravi greške?**
React po `key`-u prepoznaje isti element između rendera. Kad obrišeš prvi red, indeksi se pomere, pa React misli da je nestao poslednji, a stanje (unet tekst, otvoren meni) ostane na pogrešnom redu. `key` mora biti stabilan ID iz podataka; promena `key`-a namerno resetuje komponentu.

## Test

### 1. Šta je rezultat `0.1 + 0.2 === 0.3` u JavaScript-u?
- [ ] true
- [x] false
- [ ] undefined
- [ ] Baca grešku
> Zbir je 0.30000000000000004. Isto važi za double u C#-u; zato decimal za novac.

### 2. Šta su `"5" + 1` i `"5" - 1`?
- [ ] 6 i 4
- [x] "51" i 4
- [ ] "51" i "4"
- [ ] 6 i "51"
> `+` sa stringom spaja tekst, a `-` postoji samo za brojeve, pa pretvara "5" u broj.

### 3. Šta vraća `typeof null`?
- [ ] "null"
- [x] "object"
- [ ] "undefined"
- [ ] Baca grešku
> Poznata istorijska greška jezika koja je ostala zbog kompatibilnosti. Za proveru null koristi `x === null`.

### 4. Šta prikazuje `{stavke.length && <Lista stavke={stavke} />}` kad je niz prazan?
- [ ] Ništa
- [x] 0
- [ ] Praznu listu
- [ ] false
> length je 0, `&&` vraća 0, a React ispiše broj. Ispravno: `stavke.length > 0 && ...`.

### 5. Brojač sa `useEffect(() => { const id = setInterval(() => setBroj(broj + 1), 1000); return () => clearInterval(id); }, [])` stane na 1. Kako ga popraviti?
- [ ] Dodati `broj` u niz zavisnosti i ništa drugo
- [x] Koristiti `setBroj(b => b + 1)`
- [ ] Ukloniti cleanup
- [ ] Koristiti setTimeout umesto setInterval
> Funkcijski oblik uvek dobija najnovije stanje, pa lambda ne zavisi od uhvaćene vrednosti. Dodavanje zavisnosti bi takođe radilo, ali bi interval pravio iznova svake sekunde.

## Izvori
- [Using microtasks in JavaScript (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/HTML_DOM_API/Microtask_guide)
- [this (MDN)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/this)
- [structuredClone (MDN)](https://developer.mozilla.org/en-US/docs/Web/API/Window/structuredClone)
- [Promise.any (MDN)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Promise/any)
- [Array.prototype.sort (MDN)](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/sort)
- [Queueing a Series of State Updates (react.dev)](https://react.dev/learn/queueing-a-series-of-state-updates)
- [StrictMode (react.dev)](https://react.dev/reference/react/StrictMode)
- [Preserving and Resetting State (react.dev)](https://react.dev/learn/preserving-and-resetting-state)
- [React Compiler (react.dev)](https://react.dev/learn/react-compiler)
- [use-debounced-value (Mantine)](https://mantine.dev/hooks/use-debounced-value/)
=====
---
id: 47
subtitle: "JOIN-ovi i česta greška sa LEFT, GROUP BY i HAVING, window funkcije, zašto je upit spor, Big O i strukture, zadaci uživo i za kuću"
minutes: 50
---
# 47 SQL i zadaci na tabli

EF Core piše SQL umesto tebe, ali na intervjuu se SQL piše ručno. Posle toga obično dolazi mali programski zadatak, uživo ili kod kuće. Svi upiti ispod su pokrenuti na PostgreSQL-u 19, a zadaci na .NET 10.

## Pojmovi

### JOIN-ovi

Dve tabele iz Biblioteke: `books(id, title)` i `loans(id, book_id, member_id, returned_at)`; knjiga 1 ima dve pozajmice, knjiga 2 jednu, knjiga 3 nijednu.

| | Rezultat (book · loan) |
|---|---|
| `INNER JOIN` | 1·1, 1·2, 2·3: samo parovi koji se poklapaju |
| `LEFT JOIN` | 1·1, 1·2, 2·3, 3·NULL: svi iz leve, desna NULL ako nema para |
| `LEFT JOIN … WHERE l.id IS NULL` | 3·NULL: knjige koje nikad nisu pozajmljene |

```sql
SELECT b.title FROM books b
LEFT JOIN loans l ON l.book_id = b.id
WHERE l.id IS NULL;
-- isto, često jasnije: WHERE NOT EXISTS (SELECT 1 FROM loans l WHERE l.book_id = b.id)
```

Ostali: `RIGHT JOIN` (obrnuto od LEFT, retko se piše), `FULL OUTER JOIN` (svi iz obe), `CROSS JOIN` (svaki sa svakim). **Česta greška:** uslov za desnu tabelu u `WHERE` umesto u `ON` pretvara LEFT u INNER, jer je za redove bez para kolona NULL i `WHERE` ih izbaci. Uslov ide u `ON … AND l.member_id = 10` ako treba zadržati sve iz leve tabele.

### Grupisanje

```sql
-- koliko puta je pozajmljena svaka knjiga, samo one sa više od 5
SELECT b.title, COUNT(l.id) AS loans
FROM books b LEFT JOIN loans l ON l.book_id = b.id
WHERE b.archived = false         -- WHERE filtrira REDOVE pre grupisanja
GROUP BY b.id, b.title
HAVING COUNT(l.id) > 5            -- HAVING filtrira GRUPE posle
ORDER BY loans DESC;
```

- `COUNT(*)` broji redove; `COUNT(l.id)` ne broji NULL, pa knjiga bez pozajmica dobija **0, a ne 1**.
- Redosled izvršavanja: `FROM`/`JOIN` → `WHERE` → `GROUP BY` → `HAVING` → `SELECT` → `ORDER BY` → `LIMIT`. Zato alias iz `SELECT`-a ne radi u `WHERE`-u (`column "x" does not exist`), a radi u `ORDER BY`.
- Duplikati: `GROUP BY email HAVING COUNT(*) > 1`.
- `NULL` se poredi sa `IS NULL`; `= NULL` je uvek „nepoznato”, pa ne vraća ništa.

### Window funkcije

Kao `GROUP BY`, ali bez spajanja redova: svaki red ostaje i dobija vrednost izračunatu nad svojom „grupom” (`PARTITION BY`).

```sql
-- Zalihe: stanje artikla posle svakog kretanja (tekući zbir), kao na grafiku istorije
SELECT "OccurredAt", "Quantity",
       SUM("Quantity") OVER (PARTITION BY "ItemId" ORDER BY "OccurredAt") AS stock_after
FROM "StockMovements"
WHERE "ItemId" = @item;           -- indeks (ItemId, OccurredAt) već postoji
-- kretanja 24, −2, +10, −5 → stanje 24, 22, 32, 27

-- top 3 najprodavanija artikla PO KATEGORIJI ("top N po grupi")
SELECT * FROM (
  SELECT category, name, sold,
         ROW_NUMBER() OVER (PARTITION BY category ORDER BY sold DESC) AS rn
  FROM item_sales
) t WHERE rn <= 3;

-- drugi najveći iznos (pitaju često): DISTINCT, inače bi isti iznos dvaput bio „prvi i drugi”
SELECT DISTINCT amount FROM orders ORDER BY amount DESC OFFSET 1 LIMIT 1;
```

Za iznose 300, 300, 200, 100: `ROW_NUMBER` daje 1, 2, 3, 4; `RANK` daje 1, 1, 3, 4; `DENSE_RANK` daje 1, 1, 2, 3. `LAG`/`LEAD` čitaju prethodni ili sledeći red (razlika u odnosu na prošli mesec). **CTE** (`WITH t AS (…) SELECT …`) je imenovan podupit, čitljiviji od ugnježdenog.

### Zašto je upit spor

```sql
EXPLAIN ANALYZE
SELECT "ItemId", SUM(-"Quantity") FROM "StockMovements"
WHERE "TenantId" = @t AND "Type" = 'Sale' AND "OccurredAt" > now() - interval '30 days'
GROUP BY "ItemId";                -- "prodato u poslednjih 30 dana"
-- Seq Scan       → čita celu tabelu: nema odgovarajućeg indeksa
-- Index Scan     → koristi indeks (TenantId, Type, OccurredAt), koji u Zalihama postoji baš zbog ovog upita
-- rows=… actual  → ako se procena i stvarnost mnogo razlikuju: ANALYZE (statistika)
```

- **Složeni indeks se koristi s leva:** `(TenantId, Type, OccurredAt)` pomaže upitu po `TenantId`, ali ne upitu samo po `OccurredAt`.
- **Funkcija nad kolonom** (`WHERE lower(email) = …`) ne koristi običan indeks; treba indeks nad izrazom.
- **`LIKE '%abc'`** ne koristi B-tree indeks; za pretragu po delu teksta postoji trigram indeks (`pg_trgm`).
- **Paginacija:** `OFFSET 100000` svejedno pročita 100.000 redova. Keyset (`WHERE id > @poslednji ORDER BY id LIMIT 20`) je stalno brz, ali nema „skoči na stranu 500”.

### Složenost (Big O) i strukture

| Struktura (.NET) | Traženje | Dodavanje | Kad |
|---|---|---|---|
| niz, `List<T>` | po indeksu O(1), po vrednosti O(n) | na kraj O(1)*, u sredinu O(n) | redosled, prolaz redom |
| `Dictionary`, `HashSet` | O(1) prosečno | O(1) | „da li postoji”, brojanje, spajanje po ključu |
| `SortedDictionary` (stablo) | O(log n) | O(log n) | sortirano uz česte izmene |
| `Queue` / `Stack` | samo vrh | O(1) | FIFO (red poslova) / LIFO (zagrade, undo) |
| `PriorityQueue` | najmanji O(1) | O(log n) | „sledeći najhitniji”, top K |

\* amortizovano: ponekad se unutrašnji niz udvostruči i prepiše. Sortiranje je O(n log n), binarna pretraga sortiranog niza O(log n). Dve ugnježdene petlje nad istim nizom su O(n²), i to se najčešće popravlja rečnikom.

### Zadaci uživo

**Postupak:** (1) ponovi zadatak svojim rečima i pitaj za ivice (prazan ulaz, duplikati, negativni brojevi, veličina ulaza); (2) uradi jedan primer ručno; (3) reci naglas prvo rešenje, makar sporo, i njegovu složenost; (4) poboljšaj ga; (5) piši kod uz komentarisanje naglas; (6) prođi kroz primer i ivice. Ćutanje je najgore: i pogrešan put izgovoren naglas pokazuje kako razmišljaš.

```csharp
// 1. Two sum: indeksi dva broja čiji je zbir target. Naivno O(n²); sa rečnikom O(n).
static (int, int)? TwoSum(int[] nums, int target)
{
    var seen = new Dictionary<int, int>();         // vrednost → indeks
    for (var i = 0; i < nums.Length; i++)
    {
        if (seen.TryGetValue(target - nums[i], out var j)) return (j, i);
        seen[nums[i]] = i;
    }
    return null;
}
// [2,7,11,15], 9 → (0, 1); [3,3], 6 → (0, 1); [1,2], 7 → null

// 2. Da li su zagrade ispravno zatvorene: "([]{})" da, "([)]" ne. Stack, O(n).
static bool Balanced(string s)
{
    var pairs = new Dictionary<char, char> { [')'] = '(', [']'] = '[', ['}'] = '{' };
    var stack = new Stack<char>();
    foreach (var c in s)
    {
        if (c is '(' or '[' or '{') stack.Push(c);
        else if (pairs.TryGetValue(c, out var open) && (stack.Count == 0 || stack.Pop() != open)) return false;
    }
    return stack.Count == 0;                       // "((" → false; "" → true
}

// 3. Prvi znak koji se ne ponavlja: "lagerko" → 'l'. Dva prolaza, O(n).
static char? FirstUnique(string s)
{
    var counts = s.GroupBy(c => c).ToDictionary(g => g.Key, g => g.Count());
    foreach (var c in s) if (counts[c] == 1) return c;
    return null;
}

// 4. Stanje po artiklu iz liste kretanja (zadatak iz domena, LINQ)
static Dictionary<string, decimal> StockBySku(IEnumerable<Movement> movements) =>
    movements.GroupBy(m => m.Sku).ToDictionary(g => g.Key, g => g.Sum(m => m.Quantity));

// 5. Anagrami: "listen" i "silent". Sortiranje O(n log n) ili brojanje slova O(n).
static bool Anagram(string a, string b) =>
    a.Length == b.Length && a.Order().SequenceEqual(b.Order());

record Movement(string Sku, decimal Quantity);    // u Program.cs tip ide na kraj fajla (CS8803)
```

### Zadatak za kuću (take-home)

Obično mali API ili ekran za par dana. Ocenjuje se kao pravi posao: README sa pokretanjem u jednoj komandi, testovi za glavnu logiku, mali smisleni commit-ovi, bez zakomentarisanog koda, i odeljak „šta bih uradio sa više vremena”. Ne preteruj sa arhitekturom: tri sloja za CRUD od dve tabele izgleda kao da nisi procenio problem.

## Dublje

**Poslednji red po grupi u Postgres-u.** Osim `ROW_NUMBER` postoji `DISTINCT ON`: `SELECT DISTINCT ON (customer_id) * FROM orders ORDER BY customer_id, created_at DESC` vraća poslednju porudžbinu svakog kupca. Kraće je, ali nije standardni SQL; na intervjuu prvo napiši `ROW_NUMBER` (radi svuda), pa pomeni `DISTINCT ON` kao Postgres prečicu.

**Indeks koji pokriva upit.** Kad indeks sadrži sve kolone koje upit čita (`INCLUDE (...)` u Postgres-u), baza odgovara samo iz indeksa (Index Only Scan) bez čitanja tabele. Svaki indeks ipak usporava upise i zauzima mesto, pa se dodaju za stvarne upite iz `EXPLAIN ANALYZE`, ne „za svaki slučaj”.

**Kako da zadatak ne zaglavi.** Ako ne vidiš optimalno rešenje za par minuta, napiši naivno i reci njegovu složenost: radno rešenje sa O(n²) i jasnim objašnjenjem vredi više od nedovršenog O(n). Ispitivač često sam navede ka boljem („a da koristiš rečnik?”); slušaj nagoveštaje.

## Lab

1. Napravi tabele `books` i `loans` u Postgres-u (Docker), ubaci primer iz lekcije i pokreni sve upite iz JOIN i GROUP BY dela; pokaži razliku uslova u `ON` i u `WHERE`.
2. Na tabeli `orders` sa ponovljenim iznosima uporedi `ROW_NUMBER`, `RANK` i `DENSE_RANK`.
3. Napuni tabelu sa 200.000 redova (`generate_series`), uporedi `EXPLAIN ANALYZE` pre i posle složenog indeksa i za upit samo po drugoj koloni indeksa.
4. Napiši svih pet zadataka bez gledanja, sa testovima za ivice (prazan ulaz, nema rešenja, duplikati).
5. Uradi „top 3 po kategoriji” i „poslednja porudžbina po kupcu” na dva načina (`ROW_NUMBER` i `DISTINCT ON`).

**Gotovo je kad:** JOIN, GROUP BY i window upit pišeš na tabli bez provere, čitaš `EXPLAIN ANALYZE`, a zadatak uživo rešavaš naglas, od naivnog do boljeg rešenja.

## Zadaci na tabli

### Druga najveća plata
Vrsta: sql

**Zadatak:** Tabela `employees(id, name, salary)`. Vrati drugu najveću platu. Ako dvoje ima istu najveću platu, druga je sledeća manja. Plate 3000, 5000, 5000, 4000 daju 4000.

**Rešenje:**
```sql
SELECT DISTINCT salary FROM employees ORDER BY salary DESC OFFSET 1 LIMIT 1;

-- ili, kad se traži N-ta po redu:
SELECT salary FROM (
  SELECT salary, DENSE_RANK() OVER (ORDER BY salary DESC) AS r FROM employees
) t WHERE r = 2 LIMIT 1;
```

**Zašto:** `DISTINCT` spaja jednake plate, pa `OFFSET 1` preskače samo najveću vrednost, a ne prvi red. `DENSE_RANK` daje 1, 1, 2 za 5000, 5000, 4000, pa je drugi rang tačno sledeća manja plata; `ROW_NUMBER` bi ovde pogrešno vratio 5000 (pogl. 47).

### Kupci bez porudžbina
Vrsta: sql

**Zadatak:** Tabele `customers(id, name)` i `orders(id, customer_id, total, created_at)`. Vrati imena kupaca koji nikad nisu poručili.

**Rešenje:**
```sql
SELECT c.name
FROM customers c
WHERE NOT EXISTS (SELECT 1 FROM orders o WHERE o.customer_id = c.id);

-- isto sa LEFT JOIN:
SELECT c.name FROM customers c
LEFT JOIN orders o ON o.customer_id = c.id
WHERE o.id IS NULL;
```

**Zašto:** `NOT EXISTS` čita se kao rečenica iz zadatka i staje na prvoj porudžbini. `LEFT JOIN` čuva sve kupce, a kupac bez para ima NULL u koloni porudžbine. `NOT IN (SELECT customer_id ...)` je zamka: jedan NULL u podupitu daje prazan rezultat.

### Top 2 proizvoda po kategoriji
Vrsta: sql

**Zadatak:** Tabela `products(id, category, name, sold)`. Za svaku kategoriju vrati dva najprodavanija proizvoda. Kod jednake prodaje prednost ima manji `id`.

**Rešenje:**
```sql
SELECT category, name, sold
FROM (
  SELECT category, name, sold,
         ROW_NUMBER() OVER (PARTITION BY category ORDER BY sold DESC, id) AS rn
  FROM products
) t
WHERE rn <= 2
ORDER BY category, rn;
```

**Zašto:** Window funkcija numeriše redove unutar svake kategorije bez spajanja redova, pa spoljni upit uzima prva dva. Filter ne može u isti `SELECT` jer se `WHERE` izvršava pre window funkcija. Drugi ključ u `ORDER BY` (`id`) čini rezultat ponovljivim kad su prodaje jednake.

### Duplikati email-a
Vrsta: sql

**Zadatak:** Tabela `users(id, email)`. (1) Nađi email adrese koje se ponavljaju, bez obzira na velika i mala slova. (2) Obriši duplikate tako da ostane red sa najmanjim `id`.

**Rešenje:**
```sql
SELECT lower(email) AS email, COUNT(*)
FROM users
GROUP BY lower(email)
HAVING COUNT(*) > 1;

DELETE FROM users u
USING users d
WHERE lower(u.email) = lower(d.email) AND u.id > d.id;
```

**Zašto:** `HAVING` filtrira grupe posle grupisanja, a `lower` spaja `a@x.rs` i `A@x.rs`. Brisanje spaja tabelu samu sa sobom: red se briše ako postoji isti email sa manjim `id`, pa ostaje najstariji. Posle čišćenja jedinstveni indeks nad `lower(email)` sprečava nove duplikate.

### Tekući zbir prodaje po danu
Vrsta: sql

**Zadatak:** Tabela `orders(id, customer_id, total, created_at)`. Za svaki dan vrati promet tog dana i ukupan promet do tog dana zaključno.

**Rešenje:**
```sql
SELECT created_at,
       SUM(total) AS day_total,
       SUM(SUM(total)) OVER (ORDER BY created_at) AS running
FROM orders
GROUP BY created_at
ORDER BY created_at;
```

**Zašto:** Prvo `GROUP BY` sabere dan, pa window funkcija sabira dnevne zbirove redom po datumu. `SUM(SUM(total))` je ispravno: unutrašnji je agregat grupe, a spoljni window nad rezultatom grupisanja. Isti obrazac daje stanje artikla posle svakog kretanja u Zalihama.

### Mesečni prihod i promena
Vrsta: sql

**Zadatak:** Iz `orders(id, customer_id, total, created_at)` vrati prihod po mesecu i razliku u odnosu na prethodni mesec.

**Rešenje:**
```sql
SELECT month, revenue,
       revenue - LAG(revenue) OVER (ORDER BY month) AS change
FROM (
  SELECT date_trunc('month', created_at)::date AS month, SUM(total) AS revenue
  FROM orders
  GROUP BY 1
) m
ORDER BY month;
```

**Zašto:** `date_trunc` svodi datum na prvi dan meseca, pa se po njemu grupiše. `LAG` čita vrednost iz prethodnog reda u zadatom redosledu, pa je za prvi mesec razlika NULL. Mesec bez porudžbina se ne pojavljuje; ako treba i on, spaja se sa `generate_series` meseci.

### Palindrom
Vrsta: algoritam

**Zadatak:** Napiši `IsPalindrome(string s)` koja vraća da li se tekst čita isto unapred i unazad, gledajući samo slova i cifre, bez obzira na velika slova. „Ana voli Milovana” je palindrom, a prazan string takođe.

**Rešenje:**
```csharp
static bool IsPalindrome(string s)
{
    int i = 0, j = s.Length - 1;
    while (i < j)
    {
        if (!char.IsLetterOrDigit(s[i])) { i++; continue; }
        if (!char.IsLetterOrDigit(s[j])) { j--; continue; }
        if (char.ToLowerInvariant(s[i]) != char.ToLowerInvariant(s[j])) return false;
        i++; j--;
    }
    return true;
}
```

**Zašto:** Dva pokazivača idu jedan ka drugom i preskaču znakove koji se ne računaju, pa je složenost O(n), bez novog stringa (O(1) dodatne memorije). Rešenje sa čišćenjem i `Reverse` je kraće, ali pravi dve kopije teksta; na intervjuu reci oba i razliku.

### Grupisanje anagrama
Vrsta: algoritam

**Zadatak:** Za listu reči vrati grupe anagrama: `["listen", "silent", "enlist", "rat", "tar", "art", "x"]` daje tri grupe.

**Rešenje:**
```csharp
static List<List<string>> GroupAnagrams(IEnumerable<string> words)
{
    var groups = new Dictionary<string, List<string>>();
    foreach (var w in words)
    {
        var key = new string(w.Order().ToArray());   // "silent" → "eilnst"
        if (!groups.TryGetValue(key, out var list)) groups[key] = list = [];
        list.Add(w);
    }
    return groups.Values.ToList();
}
```

**Zašto:** Anagrami imaju ista slova, pa im je sortirana reč isti ključ u rečniku. Za n reči dužine k složenost je O(n · k log k). Poređenje svake reči sa svakom bilo bi O(n²); rečnik je uobičajena popravka ugnježdenih petlji (pogl. 47).

### Spajanje preklapajućih intervala
Vrsta: algoritam

**Zadatak:** Rezervacije su intervali `(start, end)`. Spoji one koji se preklapaju ili dodiruju: `(1,3) (2,6) (8,10) (9,9) (15,18)` daje `(1,6) (8,10) (15,18)`.

**Rešenje:**
```csharp
static List<(int Start, int End)> Merge(IEnumerable<(int Start, int End)> intervals)
{
    var result = new List<(int Start, int End)>();
    foreach (var (start, end) in intervals.OrderBy(x => x.Start))
    {
        if (result.Count > 0 && start <= result[^1].End)
            result[^1] = (result[^1].Start, Math.Max(result[^1].End, end));
        else
            result.Add((start, end));
    }
    return result;
}
```

**Zašto:** Posle sortiranja po početku dovoljno je porediti interval sa poslednjim spojenim: ako počinje pre njegovog kraja, produžava ga, inače počinje nov. `Math.Max` pokriva interval koji je ceo unutar prethodnog (`(9,9)` u `(8,10)`). Sortiranje daje O(n log n), prolaz O(n).

### Najduži podniz bez ponavljanja
Vrsta: algoritam

**Zadatak:** Vrati dužinu najdužeg uzastopnog podniza bez ponovljenih znakova: „abcabcbb” daje 3, „bbbb” 1, „pwwkew” 3, „abba” 2.

**Rešenje:**
```csharp
static int LongestUnique(string s)
{
    var last = new Dictionary<char, int>();   // znak → poslednja pozicija
    int best = 0, start = 0;
    for (var i = 0; i < s.Length; i++)
    {
        if (last.TryGetValue(s[i], out var seen) && seen >= start) start = seen + 1;
        last[s[i]] = i;
        best = Math.Max(best, i - start + 1);
    }
    return best;
}
```

**Zašto:** Klizni prozor `[start, i]` uvek sadrži različite znakove. Kad se znak ponovi unutar prozora, početak skače iza njegove prethodne pozicije. Uslov `seen >= start` je bitan: bez njega „abba” pomeri početak unazad i vrati 3. Svaki znak se obradi jednom, pa je O(n).

### Binarna pretraga
Vrsta: algoritam

**Zadatak:** U sortiranom nizu celih brojeva vrati indeks traženog broja ili -1 ako ga nema. Bez `Array.BinarySearch`.

**Rešenje:**
```csharp
static int BinarySearch(int[] a, int target)
{
    int lo = 0, hi = a.Length - 1;
    while (lo <= hi)
    {
        var mid = lo + (hi - lo) / 2;   // ne (lo + hi) / 2: zbir može da pređe int.MaxValue
        if (a[mid] == target) return mid;
        if (a[mid] < target) lo = mid + 1; else hi = mid - 1;
    }
    return -1;
}
```

**Zašto:** Svaki korak prepolovi deo niza u kome broj može biti, pa je O(log n): milion elemenata traži oko 20 poređenja. Česte greške su `lo < hi` umesto `lo <= hi` (promaši poslednji element), `hi = mid` (beskonačna petlja) i prekoračenje u `(lo + hi) / 2`. Proveri prazan niz, prvi i poslednji element i broj koji ne postoji.

### K najčešćih reči
Vrsta: algoritam

**Zadatak:** Za tekst vrati K najčešćih reči (bez obzira na velika slova). Kod jednakog broja pojavljivanja prednost ima reč koja je abecedno ranije. „a b a c b a d” za K = 2 daje `a`, `b`.

**Rešenje:**
```csharp
static List<string> TopK(string text, int k) =>
    text.Split(' ', StringSplitOptions.RemoveEmptyEntries)
        .GroupBy(w => w.ToLowerInvariant())
        .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal)
        .Take(k).Select(g => g.Key).ToList();
```

**Zašto:** Brojanje po rečima je O(n), a sortiranje m različitih reči O(m log m). Kad je m veliko, a K malo, `PriorityQueue` veličine K daje O(m log K); pomeni to kao poboljšanje. `ThenBy` čini rezultat jednoznačnim kad se broj pojavljivanja poklopi, što ispitivači često namerno ubace.

## Pitanja sa intervjua

**P: Koja je razlika između WHERE i HAVING?**
WHERE filtrira redove pre grupisanja i ne može da koristi agregatne funkcije. HAVING filtrira grupe posle GROUP BY i radi nad agregatima: „kupci sa više od 5 porudžbina” je `GROUP BY KupacId HAVING COUNT(*) > 5`.

**P: Kako nalaziš poslednju porudžbinu svakog kupca?**
Window funkcijom: `ROW_NUMBER() OVER (PARTITION BY KupacId ORDER BY Datum DESC)` u podupitu ili CTE-u, pa uzmeš redove gde je broj 1. Radi u jednom prolazu i daje ceo red, ne samo datum.

**P: Zašto `WHERE Email = NULL` ne vraća ništa?**
NULL znači „nepoznato”, a poređenje sa nepoznatim daje nepoznato (ni true ni false), pa red ne prolazi. Za proveru se koristi `IS NULL` ili `IS NOT NULL`.

**P: Koja je razlika između ROW_NUMBER, RANK i DENSE_RANK?**
Za vrednosti 300, 300, 200: `ROW_NUMBER` daje 1, 2, 3 (uvek različito, kod jednakih proizvoljan redosled), `RANK` daje 1, 1, 3 (preskače posle izjednačenja), a `DENSE_RANK` daje 1, 1, 2 (bez rupa). Za „top N po grupi” se najčešće koristi `ROW_NUMBER` sa `PARTITION BY`.

**P: Zašto je `OFFSET 100000` spor i šta je keyset paginacija?**
Baza mora da pročita i odbaci svih 100.000 redova pre traženih. Keyset paginacija pamti poslednji ključ (`WHERE id > @poslednji ORDER BY id LIMIT 20`) i preko indeksa odmah skoči na mesto, pa je jednako brza na svakoj strani. Cena: nema skoka na proizvoljnu stranu.

## Test

### 1. Kako dobiti kupce sa više od 5 porudžbina?
- [ ] `SELECT KupacId FROM Porudzbine WHERE COUNT(*) > 5 GROUP BY KupacId`
- [x] `SELECT KupacId FROM Porudzbine GROUP BY KupacId HAVING COUNT(*) > 5`
- [ ] `SELECT KupacId FROM Porudzbine ORDER BY COUNT(*) > 5`
- [ ] `SELECT DISTINCT KupacId FROM Porudzbine LIMIT 5`
> Agregat (COUNT) nad grupama ide u HAVING. WHERE se izvršava pre grupisanja.

### 2. Kolona Telefon ima 3 NULL vrednosti od 10 redova. Šta vraćaju `COUNT(*)` i `COUNT(Telefon)`?
- [ ] 10 i 10
- [x] 10 i 7
- [ ] 7 i 7
- [ ] 7 i 10
> COUNT(*) broji redove, COUNT(kolona) samo one gde kolona nije NULL.

### 3. Šta se desi sa ovim upitom?
```sql
SELECT k.Ime, p.Id
FROM Kupci k
LEFT JOIN Porudzbine p ON p.KupacId = k.Id
WHERE p.Status = 'Plaćena';
```
- [ ] Vraća sve kupce, i one bez porudžbina
- [x] Kupci bez porudžbina nestaju, jer je za njih p.Status NULL i WHERE ih izbaci (radi kao INNER JOIN)
- [ ] Baca grešku
- [ ] Vraća samo kupce bez porudžbina
> Uslov nad desnom tabelom treba staviti u ON (`... AND p.Status = 'Plaćena'`) ako želiš da zadržiš sve kupce.

### 4. Kako proveriti da kolona nema vrednost?
- [ ] `WHERE Email = NULL`
- [ ] `WHERE Email == NULL`
- [x] `WHERE Email IS NULL`
- [ ] `WHERE Email = ''`
> Poređenje sa NULL je uvek nepoznato. Prazan string i NULL su različite stvari.

### 5. Koja funkcija numeriše redove unutar svake grupe (npr. porudžbine svakog kupca po datumu)?
- [ ] GROUP BY sa COUNT
- [x] `ROW_NUMBER() OVER (PARTITION BY KupacId ORDER BY Datum DESC)`
- [ ] DISTINCT
- [ ] UNION
> Window funkcije računaju preko grupe redova bez spajanja redova u jedan, pa je lako izabrati „prvi u grupi”.

## Izvori
- [SELECT: JOIN, GROUP BY, HAVING, LIMIT/OFFSET (PostgreSQL)](https://www.postgresql.org/docs/current/sql-select.html)
- [Window Functions tutorial (PostgreSQL)](https://www.postgresql.org/docs/current/tutorial-window.html)
- [Window Functions reference (PostgreSQL)](https://www.postgresql.org/docs/current/functions-window.html)
- [Using EXPLAIN (PostgreSQL)](https://www.postgresql.org/docs/current/using-explain.html)
- [Multicolumn Indexes (PostgreSQL)](https://www.postgresql.org/docs/current/indexes-multicolumn.html)
- [Index-Only Scans and Covering Indexes (PostgreSQL)](https://www.postgresql.org/docs/current/indexes-index-only-scans.html)
- [pg_trgm (PostgreSQL)](https://www.postgresql.org/docs/current/pgtrgm.html)
- [Collections and Data Structures (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/standard/collections/)
=====
---
id: 48
subtitle: "krugovi intervjua, STAR priče iz projekta sa commit-ima, pitanje o AI alatima, rad u timu, engleski, plan pripreme za dve nedelje"
minutes: 40
---
# 48 Tok intervjua i plan pripreme

Tehničko znanje je pola posla. Druga polovina je da znaš šta te čeka u kom krugu, da imaš spremne priče iz projekta i da vežbaš naglas.

## Pojmovi

### Krugovi i šta se u njima proverava

| Krug | Šta se dešava | Kako se spremiš |
|---|---|---|
| HR razgovor (20–30 min) | motivacija, iskustvo, očekivanja, engleski | priča od dva minuta (pogl. 43), zašto baš ta firma, raspon plate koji si proverio |
| Tehnički razgovor | „objasni razliku između…”, pitanja o tvom projektu | podsetnici 19, 31, 41; dijagrami po sećanju |
| Zadatak uživo | mali algoritam ili SQL, ponekad ispravka koda sa greškom | pogl. 47; 2–3 zadatka dnevno naglas, sa tajmerom |
| Zadatak za kuću | mali API ili ekran za 2–5 dana | README, testovi, commit-ovi, „šta bih dalje” (pogl. 47) |
| Sistem dizajn (medior+) | „napravi sistem za…”, „kako bi skalirao…” | pogl. 44; tvoj projekat je gotov primer |
| Razgovor sa timom | kako radiš u timu, kako primaš kritiku, code review | priče ispod i pitanja koja ti postavljaš (pogl. 43) |

### Priče iz projekta za pitanja o iskustvu

Svaku ispričaj po STAR-u (pogl. 43), za oko minut. Pre intervjua pročitaj commit da se setiš detalja: priča je jača kad navedeš konkretan uzrok i konkretan test.

| Pitanje | Priča iz Zaliha |
|---|---|
| Najteži tehnički problem? | Porudžbine stižu duplirane i van redosleda → obrada po razlici umesto po prelazu statusa, zaključavanje porudžbine, `ON CONFLICT`. Ili: istovremene izmene stanja i test sa 10 paralelnih zahteva. |
| Greška koju si napravio i kako si je našao? | Porudžbina napravljena pre nego što je proizvod povezan, a promenjena posle, skidala je robu drugi put. Rešenje: linija skida robu samo ako je proizvod bio povezan pre porudžbine; test reprodukuje slučaj (commit `75aac84`). |
| Test koji ponekad padne? | Frontend testovi su padali kad je računar opterećen: čekali su pravu animaciju i kratke rokove. Testovi uključe „reduced motion”, rokovi su duži, a provere čekaju tačan događaj (commit `515e00a`). |
| Bezbednost zavisnosti? | Hangfire i MimeKit su vukli verzije Newtonsoft.Json i Cryptography.Pkcs sa poznatim ranjivostima; zakucane su ispravljene verzije (commit `b3d870b`). Alati: `dotnet list package --vulnerable` (od .NET 10 i `dotnet package list --vulnerable`), `npm audit`. |
| Odluka na osnovu korisnika? | Na telefonu se browser često zatvara, pa su ljudi bili odjavljivani. „Zapamti me” je podrazumevano uključeno, osim posle reseta lozinke, jer se to često radi na tuđem uređaju (commit `9893688`). |
| Kako odlučuješ da dodaš biblioteku? | Prvo: da li problem već rešava nešto što imam. Za deljeno UI stanje `useState` nije bio dovoljan, a Context bi renderovao sve potrošače; izabran je Zustand (mali, bez Provider-a, selektori), uz proveru da lock fajl dobija samo taj paket i testove (commit `b86af0c`). |
| Kompromis koji si svesno napravio? | Jedan server: rate limit, keš i SignalR u memoriji; tačno se zna šta treba za drugu instancu (pogl. 44). |
| Neslaganje sa kolegom? | Ako radiš sam, budi iskren: kako si odlučivao između dve opcije (npr. pesimističko ili optimističko zaključavanje), šta si izmerio i kako bi to izneo timu. U code review-u pitaš za razlog, ne braniš kod po svaku cenu. |

### Pitanje o AI alatima

Sve češće se pita: „da li si koristio AI?”. Commit-ovi projekta imaju potpis `Co-Authored-By`, i ko pogleda GitHub to vidi. Najgori odgovor je prikrivanje; najbolji je da pokažeš da razumeš svaki deo:

> „Da, koristio sam Claude Code kao saradnika: za predloge, prve verzije koda i pregled. Odluke su moje: specifikacija, arhitektura, pravila kao što su nepromenljiva kretanja i izolacija firmi, i šta ulazi u v1. Svaku izmenu pregledam, i zadatak nije gotov dok testovi ne prolaze. Mogu da objasnim i nacrtam svaki deo, od zaključavanja reda u Postgres-u do invalidacije keša na frontendu. Pitajte me bilo šta o kodu.”

Posle toga očekuj proveru: „objasni ovaj deo koda”, „šta bi se desilo kad bi uklonio `FOR UPDATE`?”, „zašto je ovde `IgnoreQueryFilters`?”.

### Rad u timu: pojmovi

| Pojam | Kratko |
|---|---|
| Scrum | rad u sprintovima (do mesec dana, najčešće 1–2 nedelje); Sprint Planning, Daily Scrum, Sprint Review, Sprint Retrospective. |
| Daily Scrum | 15 minuta za developere: pregled napretka ka cilju sprinta i plan za sledeći dan. Scrum Guide 2020 ne propisuje tri pitanja („juče, danas, šta me blokira”); to je samo jedan mogući format. |
| Kanban | tabla sa kolonama (za uraditi, u radu, review, gotovo) i ograničenjem koliko je istovremeno „u radu”. |
| Story points | procena složenosti u odnosu na druge zadatke, ne u satima; nije deo Scrum Guide-a, nego česta praksa. |
| Definition of Done | šta znači „gotovo”: kod, testovi, review, dokumentacija, isporučeno. U Zalihama: testovi prolaze, prevodi u oba jezika, klijent regenerisan. |
| Pull request i code review | izmena ide na granu, pa PR; neko drugi pregleda pre spajanja. Mali PR-ovi se pregledaju brže i bolje. |
| Trunk-based / Git Flow | kratke grane i česta spajanja u glavnu / duge grane `develop` i `release`. Zalihe: `dev` i `main`, svaki push se testira i isporučuje. |
| Tehnički dug | prečica koja danas štedi vreme, a kasnije košta; svesno se beleži i vraća. |

### Na engleskom

Mnoge firme u Srbiji intervjuišu na engleskom. Nauči da izgovoriš pojmove i nekoliko rečenica koje se stalno ponavljaju:

| Srpski | English |
|---|---|
| Stanje se nikad ne menja direktno; svaka promena je novo kretanje. | Stock is never edited directly; every change is a new, immutable movement. |
| Zaključam red stanja u transakciji. | I take a row lock on the stock level inside the transaction. |
| Obrada webhook-a je idempotentna. | Webhook processing is idempotent, so duplicates are harmless. |
| Firme dele bazu; izolacija je u četiri sloja. | Tenants share one database; isolation is enforced in four layers. |
| Ne znam napamet, ali ovako bih razmišljao… | I don't know that off the top of my head, but here's how I'd approach it… |
| Mogu li da nacrtam? | Can I sketch it out? |
| Koji je obim podataka? | What scale are we talking about? |

### Plan pripreme: dve nedelje

| Dan | Šta |
|---|---|
| 1–2 | .NET temelji i srednji nivo (3–12); odgovori naglas na sva pitanja sa intervjua. |
| 3–4 | .NET napredno (13–17, 45); nacrtaj po sećanju: pipeline, zaključavanje, webhook. |
| 5 | Zalihe kroz .NET (18); otvori svaki pomenuti fajl u projektu i pročitaj ga. |
| 6–7 | JavaScript i React (20–29, 46); reši sve „šta ispisuje” bez gledanja. |
| 8 | Zalihe kroz React (30); napiši `debounce` i `useDebounced` bez gledanja. |
| 9 | SQL i zadaci (47); 3 zadatka uživo sa tajmerom od 20 minuta. |
| 10 | DevOps (32–41); objasni Dockerfile i deploy kao da ih predstavljaš timu. |
| 11 | Sistem dizajn (44); „Zalihe na 10.000 prodavnica” naglas, sa crtežom. |
| 12 | Priča od dva minuta, STAR priče, pitanje o AI-ju; snimi se telefonom i preslušaj. |
| 13 | Probni intervju: neko ti postavlja nasumična pitanja iz podsetnika 19, 31 i 41. |
| 14 | Odmor; pregled rečnika (49) i pitanja koja ti postavljaš. |

**Dan pred intervju:** pročitaj oglas još jednom i podvuci tehnologije koje se poklapaju sa tvojim projektom; pogledaj sajt firme i njihov proizvod; pripremi projekat da možeš da ga pokažeš (pokrenut lokalno ili živ link, demo nalog); za online intervju proveri kameru, mikrofon i deljenje ekrana i imaj papir za crtanje; spremi 2–3 pitanja za njih.

## Dublje

**Kako se priprema za konkretnu firmu.** Iz oglasa izdvoji 5–6 tehnologija i za svaku jednu rečenicu iskustva i jedan primer iz projekta. Ako nešto nisi radio (npr. Azure Service Bus), znaj šta rešava i sa čim si radio slično (Hangfire red, pogl. 16): „nisam, ali radio sam X, a razlika je Y”. Pogledaj njihov GitHub, blog ili tehničke prezentacije: pitanje o njihovom stack-u pokazuje da si se pripremio.

**Plata i pregovaranje.** Raspon proveri unapred (oglasi sa platom, ankete, poznanici iz struke). Na pitanje o očekivanjima daj raspon u kome bi dno bilo prihvatljivo. Ponudu ne prihvataj na licu mesta: zahvali se i traži dan-dva i ponudu u pisanom obliku (bruto ili neto, beneficije, rad od kuće, probni rad).

**Posle intervjua.** Isti dan zapiši pitanja koja su te iznenadila i dopuni beleške; to je najvredniji materijal za sledeći intervju. Kratka zahvalnica mejlom je u redu, ali nije obavezna. Odbijanje nije presuda: pitaj za povratnu informaciju, ponekad je dobiješ.

## Lab

1. Napravi tabelu svojih STAR priča po uzoru na tabelu iz lekcije, sa commit-om ili testom kao dokazom za svaku.
2. Napiši svoj odgovor na pitanje o AI alatima i ispričaj ga naglas; zatim neka te neko pita „objasni ovaj fajl” za nasumičan fajl iz projekta.
3. Izgovori na engleskom pet rečenica iz tabele i dve svoje, o najzanimljivijoj odluci u projektu.
4. Napravi svoj plan za dve nedelje sa datumima i označi dane kad nešto nije urađeno.
5. Uradi probni intervju od 45 minuta (prijatelj ili snimak): 5 minuta priča, 20 tehnička pitanja, 15 zadatak, 5 tvoja pitanja.

**Gotovo je kad:** za svaki krug znaš šta se proverava, imaš bar pet STAR priča sa dokazom i bar jedan probni intervju iza sebe.

## Pitanja sa intervjua

**P: Šta odgovaraš kad ne znaš odgovor?**
Kažeš iskreno da ne znaš, pa pokažeš kako razmišljaš: šta znaš o srodnoj temi, kako bi pretpostavio odgovor i kako bi ga proverio (dokumentacija, mali eksperiment). Izmišljanje se brzo prepozna i ruši poverenje; razmišljanje naglas se ceni.

**P: Kako se ponašaš na live coding zadatku?**
Prvo ponoviš zadatak svojim rečima i pitaš za granične slučajeve. Kažeš plan pre kucanja, pa kreneš od jednostavnog rešenja koje radi i tek onda ga poboljšavaš. Razmišljaš naglas, testiraš na primeru i na kraju kažeš složenost i šta bi poboljšao.

**P: Koja pitanja postavljaš ispitivaču?**
Kako izgleda tipičan dan i proces (code review, deploy, dežurstva), kako tim donosi tehničke odluke, šta bi bio moj prvi zadatak, kako se meri uspeh u prvih 90 dana, kakav je mentorstvo i učenje. Pitanja pokazuju interes i pomažu tebi da proceniš posao.

**P: Kako odgovaraš na pitanje „da li si koristio AI alate”?**
Iskreno: da, kao saradnika za predloge, prve verzije i pregled, a odluke (specifikacija, arhitektura, pravila domena) su tvoje i svaka izmena prolazi tvoj pregled i testove. Odmah ponudi proveru: „pitajte me bilo šta o kodu”, i budi spreman da objasniš svaki fajl i šta bi se desilo kad bi nešto uklonio.

**P: Šta je Daily Scrum po Scrum Guide-u?**
Događaj od 15 minuta za developere, svaki radni dan u isto vreme, posvećen napretku ka cilju sprinta i planu za sledeći dan. Scrum Guide 2020 ne propisuje pitanja „juče, danas, šta me blokira”; tim bira format.

## Test

### 1. Ispitivač pita nešto što ne znaš. Šta je najbolje?
- [ ] Smisliti uverljiv odgovor
- [x] Reći da ne znaš, pa naglas razmisliti kako bi došao do odgovora
- [ ] Preći na drugu temu
- [ ] Ćutati dok ne postavi drugo pitanje
> Ispitivač proverava i kako razmišljaš. Iskrenost plus rasuđivanje je jači signal od pogađanja.

### 2. Šta je prvi korak na live coding zadatku?
- [ ] Odmah kucati optimalno rešenje
- [x] Ponoviti zadatak i pitati za ulaze i granične slučajeve
- [ ] Tražiti rešenje na internetu
- [ ] Pitati koliko vremena ima
> Pogrešno shvaćen zadatak je najskuplja greška. Pitanja pokazuju i zrelost.

### 3. Zašto se razmišlja naglas tokom zadatka?
- [ ] Da prođe vreme
- [x] Ispitivač vidi tok misli i može da pomogne ako zastaneš
- [ ] Zbog snimanja
- [ ] Nije preporučljivo
> I nepotpuno rešenje sa jasnim rasuđivanjem može da prođe. Tiho kucanje ne pokazuje ništa dok ne završiš.

### 4. Koje pitanje je dobro postaviti na kraju intervjua?
- [ ] „Koliko slobodnih dana imam prve nedelje?”
- [x] „Kako izgleda proces od zadatka do produkcije u vašem timu?”
- [ ] „Da li sam prošao?”
- [ ] Nijedno, pitanja ostavljaju loš utisak
> Pitanje o procesu pokazuje interes za rad i daje ti informaciju da li ti posao odgovara.

### 5. Na live coding-u si napisao rešenje koje radi, ali je O(n²). Šta dalje?
- [ ] Ništa, radi
- [x] Reći složenost, predložiti bolje rešenje (npr. HashSet za O(n)) i proveriti primerom
- [ ] Obrisati i početi ispočetka u tišini
- [ ] Reći da optimizacija nije bitna
> Prvo ispravno, pa brzo. Svest o složenosti i ideja za poboljšanje su deo očekivanog odgovora.

## Izvori
- [The Scrum Guide (2020)](https://scrumguides.org/scrum-guide.html)
- [What is Kanban (Atlassian)](https://www.atlassian.com/agile/kanban)
- [Trunk Based Development](https://trunkbaseddevelopment.com/)
- [TechnicalDebt (Martin Fowler)](https://martinfowler.com/bliki/TechnicalDebt.html)
- [dotnet package list (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-package-list)
- [npm audit (npm Docs)](https://docs.npmjs.com/cli/v11/commands/npm-audit)
- [The STAR method for behavioral interviews (MIT CAPD)](https://capd.mit.edu/resources/the-star-method-for-behavioral-interviews/)
=====
---
id: 49
subtitle: "svi važni pojmovi iz vodiča na jednom mestu, sa uputnicom na poglavlje"
minutes: 30
---
# 49 Rečnik

Kratka značenja pojmova iz celog vodiča, abecednim redom. Broj u zagradi je poglavlje sa punim objašnjenjem. Rečnik služi za brzo ponavljanje pred intervju i kao provera: pojam koji ne umeš da objasniš rečenicom i primerom vredi otvoriti u poglavlju.

## Pojmovi

### Od A do Z

| Pojam | Značenje |
|---|---|
| ACID | Atomičnost, konzistentnost, izolacija, trajnost transakcija. (14) |
| Antiforgery token | Tajna vrednost koju samo naš JS može da pošalje; štiti od CSRF-a. (15) |
| AOT / JIT | Kompilacija u mašinski kod unapred / pri izvršavanju. (3) |
| Backplane | Zajednički kanal (npr. Redis) preko kog SignalR serveri jedni drugima prosleđuju poruke. (44) |
| Big O | Kako vreme ili memorija rastu sa veličinom ulaza: O(1), O(log n), O(n), O(n²). (47) |
| Bundle | Spojeni i umanjeni JS/CSS fajlovi za browser. (29) |
| CA, sertifikat | Telo kome browser veruje; potpisuje vezu domena i javnog ključa. (33) |
| Cache stampede | Mnogo istovremenih zahteva za ključ koji je upravo istekao, pa svi odu u bazu. (44) |
| Cache-aside | Pogledaj u keš; ako nema, pročitaj iz baze i stavi u keš. (44) |
| CAP | Pri prekidu mreže distribuiran sistem bira doslednost ili dostupnost. (44) |
| Change Tracker | Deo EF-a koji pamti učitane objekte i njihove izmene. (12) |
| CI / CD | Automatski build i testovi za svaku izmenu / automatska priprema ili isporuka verzije koja je prošla. (38) |
| Claim | Tvrdnja o korisniku u cookie-ju ili tokenu (ID, firma, uloga). (15) |
| Closure | Funkcija koja pamti promenljive iz opsega nastanka. (21) |
| CLR | Runtime .NET-a: JIT, GC, izuzeci, niti. (3) |
| Container / image | Pokrenuta instanca / nepromenljiv šablon u slojevima. (35) |
| CORS | Zaglavlja kojima server dozvoljava drugom poreklu da čita odgovore. (2) |
| Cron | Zapis rasporeda (`*/15 * * * *` = svakih 15 minuta). (32) |
| CSRF | Napad gde tuđi sajt šalje zahtev sa cookie-jem žrtve. (15) |
| Data Protection | ASP.NET API za šifrovanje (cookie, tokeni, API ključevi). (15) |
| Deadlock | Kružno čekanje na zaključavanja. (14) |
| DI kontejner | Pravi objekte i ubacuje im zavisnosti; upravlja životnim vekom. (9) |
| DNS | Pretvara ime domena u IP adresu. (33) |
| DOM | Stablo objekata koje predstavlja stranicu. (20) |
| DTO | Objekat za prenos podataka preko API-ja, odvojen od entiteta. (11) |
| Entitet | Domenski objekat sa identitetom (ID). (5, 13) |
| Event loop | Mehanizam koji jednoj JS niti daje završene asinhrone poslove. (21) |
| Expand / contract | Promena šeme u dva izdanja, tako da baza radi i sa starom i sa novom verzijom aplikacije. (38) |
| Expression tree | Kod kao podatak; EF ga prevodi u SQL, Hangfire ga čuva kao posao. (6, 16) |
| Forwarded headers | `X-Forwarded-Proto` i `X-Forwarded-For` od proxy-ja; aplikacija im veruje samo od poznatog proxy-ja. (37) |
| Generik | Tip ili metoda sa tipom kao parametrom (`List`). (6) |
| Global query filter | Uslov koji EF automatski dodaje u svaki upit za entitet. (18) |
| Healthcheck | Endpoint ili komanda koja kaže da li je servis zdrav. (39) |
| HMAC | Heš poruke sa tajnim ključem; potpis webhooka. (16) |
| HMR | Zamena izmenjenog modula u browseru bez ponovnog učitavanja. (29) |
| Hook | React funkcija `use…` koja komponenti daje stanje ili efekte. (24) |
| HSTS | Zaglavlje: ovaj domen samo preko HTTPS-a. (37) |
| HybridCache | .NET keš koji spaja memoriju i distribuirani keš i pušta samo jedno učitavanje istog ključa (zaštita od stampede-a). (44) |
| Idempotentnost | Ponovljena operacija ostavlja isto stanje kao jedna. (2, 16) |
| Indeks | Sortirana struktura koja ubrzava pretragu u bazi. (14) |
| Interfejs | Ugovor bez implementacije. (5) |
| Invarijanta | Pravilo koje uvek mora da važi (stanje = zbir kretanja). (13, 18) |
| JSX | Sintaksa nalik HTML-u u JavaScriptu, za React elemente. (23) |
| Kestrel | Ugrađeni web server ASP.NET Core-a. (8) |
| Keyset paginacija | Sledeća strana po poslednjem ključu (`WHERE id > @poslednji`), umesto `OFFSET`; stalno brza. (47) |
| LINQ | Upiti nad kolekcijama i bazom u C#-u. (6) |
| Liveness / readiness | Provera da proces radi (inače restart) / da je spreman za saobraćaj (inače bez saobraćaja). (39) |
| Load balancer | Raspoređuje zahteve na više instanci aplikacije. (44) |
| Lockout | Privremeno zaključavanje naloga posle više pogrešnih lozinki. (15) |
| Middleware | Komponenta u lancu obrade svakog HTTP zahteva. (10) |
| Migracija | Opis promene šeme baze u kodu. (12) |
| Mikrozadatak | Promise/await nastavak u JS-u; izvršava se pre tajmera i događaja. (46) |
| Multi-stage build | Dockerfile sa više faza: alati za build ostaju u prvoj, konačni image ima samo runtime. (35) |
| Multi-tenancy | Jedna aplikacija za više nezavisnih firmi. (18) |
| N+1 | Jedan upit za listu i po jedan za svaki red. (12) |
| OAuth 2.0 / OIDC | Delegirani pristup tokenom / prijava preko drugog servisa (id_token). (15) |
| OpenAPI | Mašinski čitljiv opis HTTP API-ja. (11) |
| OpenTelemetry | Otvoren standard za logove, metrike i tragove, povezane trace ID-jem. (39) |
| ORM | Mapiranje objekata na tabele (EF Core). (12) |
| Outbox | Poruka za spoljni sistem upisana u istoj transakciji, poslata posle. (16) |
| PK / FK | Primarni ključ reda / strani ključ ka redu druge tabele. (12) |
| PKCE | Dokaz da kod za token menja ista aplikacija koja je počela prijavu. (15) |
| ProblemDetails | Standardni JSON format greške (RFC 9457). (11) |
| Prop drilling | Prosleđivanje props-a kroz više nivoa samo da bi stigli do dubljeg deteta. (24, 30) |
| Props / state | Ulaz komponente od roditelja / njeno sopstveno stanje. (23) |
| Rate limiting | Ograničenje broja zahteva po ključu u vremenu; višak je 429. (15, 18) |
| Read replika | Kopija baze samo za čitanje; može malo da kasni (replication lag). (44) |
| Reconciliation | Reactovo poređenje starog i novog stabla i ažuriranje DOM-a. (23) |
| Reverse proxy | Server ispred aplikacije: TLS, zaglavlja, prosleđivanje. (37) |
| RPO / RTO | Koliko podataka smeš da izgubiš / koliko dugo smeš da budeš nedostupan. (39) |
| SameSite | Atribut cookie-ja: da li ide uz zahteve sa drugih sajtova. (2, 15) |
| Scope (DI) | Opseg jednog zahteva ili posla; scoped servisi žive koliko on. (9) |
| Security stamp | Vrednost na korisniku; kad se promeni, stari cookie-ji prestaju da važe. (15) |
| Selektor (store) | Funkcija koja iz store-a bira deo stanja; određuje kad se komponenta renderuje. (30) |
| SignalR | .NET biblioteka za trajne veze server–klijent, sa grupama i ponovnim povezivanjem. (18, 25) |
| SPA | Aplikacija sa jednom HTML stranicom i ekranima koje crta JavaScript. (1) |
| SSE | Server-Sent Events: server šalje događaje jednom HTTP vezom. (25) |
| Stale closure | Funkcija iz starog rendera koja vidi staro stanje. (46) |
| Stale time | Koliko dugo TanStack Query smatra podatke svežim. (25) |
| STAR | Struktura priče o iskustvu: situacija, zadatak, akcija, rezultat. (43) |
| Stateless | Instanca ne čuva stanje između zahteva; uslov za horizontalno skaliranje. (44) |
| Task | Posao koji će se završiti; ono što se `await`-uje. (7) |
| Tenant | Firma u SaaS-u; svaki njen red ima `TenantId`. (18) |
| Testcontainers | Biblioteka koja za testove podiže prave servise u Dockeru. (17) |
| TLS | Protokol šifrovanja ispod HTTPS-a. (33) |
| TLS terminacija | Proxy dešifruje HTTPS i aplikaciji šalje običan HTTP u privatnoj mreži. (37) |
| Tree-shaking | Izbacivanje neiskorišćenog koda iz bundla. (29) |
| Unit of work | Skup izmena koje se upisuju zajedno (DbContext + SaveChanges). (13) |
| Volume | Trajni podaci van kontejnera. (35, 36) |
| Webhook | HTTP poziv kojim drugi sistem javlja da se nešto desilo. (16) |
| WebSocket | Trajna dvosmerna veza nastala iz HTTP zahteva. (25) |
| Window funkcija | SQL agregat nad grupom redova bez spajanja redova (`OVER`). (47) |
| XSS | Ubačen skript koji se izvršava u browseru drugog korisnika. (15) |
| Zustand | Mala biblioteka za deljeno stanje klijenta: store van Reacta, hook sa selektorom, bez Providera. (30) |

## Dublje

**Kako se pojam objašnjava na intervjuu.** Tri koraka: definicija u jednoj rečenici, primer iz projekta, pa kompromis ili zamka. „Idempotentnost je kad ponovljena operacija ostavlja isto stanje kao jedna. U Zalihama webhook stiže više puta, pa računam ciljno stanje porudžbine i primenjujem samo razliku. Bez toga bi duplikat skinuo robu dvaput.” Isti obrazac radi za skoro svaki pojam iz tabele.

**Parovi koji se pitaju zajedno.** Mnogi pojmovi se pitaju kao „razlika između”: props i state, image i kontejner, liveness i readiness, RPO i RTO, CI i CD, AOT i JIT, INNER i LEFT JOIN, `IEnumerable` i `IQueryable`, cookie i JWT. Za svaki par pripremi rečenicu razlike i kada biraš koji.

## Lab

1. Pokrij kolonu „Značenje” i objasni svaki pojam naglas; označi one gde zastaneš.
2. Za 10 označenih pojmova napiši objašnjenje po obrascu definicija → primer iz projekta → zamka.
3. Napravi listu 10 parova „razlika između” iz tabele i odgovori na svaki u dve rečenice.
4. Izgovori 15 pojmova na engleskom u rečenici (npr. „The outbox pattern stores the message in the same transaction…”).

**Gotovo je kad:** svaki pojam iz tabele objašnjavaš rečenicom i primerom, bez gledanja u poglavlje.

## Pitanja sa intervjua

**P: Koja je razlika između latencije i propusnosti?**
Latencija je koliko traje jedan zahtev (npr. 120 ms). Propusnost je koliko zahteva sistem obradi u jedinici vremena (npr. 500 u sekundi). Keš smanjuje latenciju, više instanci povećava propusnost; nije isto i ne poboljšavaju se istim merama.

**P: Šta je tehnički dug?**
Kompromis koji ubrzava isporuku danas, a kasnije košta dodatnim radom (nedostatak testova, prečica u dizajnu, zastarela biblioteka). Nije uvek loš ako je svestan i zapisan; problem je kad se „kamata” gomila jer se nikad ne vraća.

**P: Šta je ORM i koja je njegova mana?**
Object-Relational Mapper (EF Core) mapira tabele na klase i LINQ na SQL, pa nema ručnog pisanja SQL-a za tipične operacije. Mana: lako je napisati neefikasan upit (N+1, učitavanje previše kolona) bez da vidiš SQL, pa treba gledati generisane upite.

**P: Kako objašnjavaš tehnički pojam na intervjuu?**
Definicija u jednoj rečenici, primer iz svog projekta, pa kompromis ili zamka. Npr. idempotentnost: ponovljena operacija ostavlja isto stanje; u Zalihama webhook stiže više puta, pa se primenjuje samo razlika do ciljnog stanja; bez toga bi duplikat skinuo robu dvaput.

## Test

### 1. Šta je idempotentna operacija?
- [ ] Ona koja je uvek brza
- [x] Ona čije ponavljanje ostavlja isto stanje kao jedno izvršavanje
- [ ] Ona koja ne menja bazu
- [ ] Ona koja se izvršava samo jednom
> PUT i DELETE su idempotentni; „povećaj za 1” nije. Bitno je za retry i poruke koje stižu više puta.

### 2. Keširanje odgovora sa 300 ms na 20 ms poboljšava pre svega:
- [x] Latenciju
- [ ] Propusnost baze podataka u upisu
- [ ] Bezbednost
- [ ] Veličinu bundle-a
> Kraće vreme jednog zahteva je latencija. Usput može da poveća i propusnost jer baza ima manje posla, ali direktan efekat je na latenciju.

### 3. Šta je race condition?
- [ ] Takmičenje u brzini kodiranja
- [x] Ishod zavisi od nepredvidivog redosleda istovremenih operacija nad istim podacima
- [ ] Spor mrežni zahtev
- [ ] Greška pri kompajliranju
> Npr. dva zahteva istovremeno prodaju poslednji komad. Rešava se atomičnim operacijama, zaključavanjem ili optimističkom konkurentnošću.

### 4. Šta je DTO?
- [ ] Tabela u bazi
- [x] Objekat za prenos podataka između slojeva ili preko mreže, bez poslovne logike
- [ ] Vrsta indeksa
- [ ] Test objekat
> DTO je ugovor (npr. API odgovor), odvojen od entiteta baze, da se oba mogu menjati nezavisno.

### 5. Šta je SPA?
- [ ] Aplikacija bez backenda
- [x] Web aplikacija koja učita jednu HTML stranicu, a dalje menja prikaz JavaScript-om i podatke vuče preko API-ja
- [ ] Aplikacija koja radi samo offline
- [ ] Stranica bez CSS-a
> Single Page Application: navigacija bez ponovnog učitavanja stranice, kao ova aplikacija sa React Router-om.

## Izvori
- [Microsoft Learn: .NET dokumentacija](https://learn.microsoft.com/en-us/dotnet/)
- [MDN Web Docs: Glossary](https://developer.mozilla.org/en-US/docs/Glossary)
- [react.dev: Learn React](https://react.dev/learn)
- [PostgreSQL dokumentacija](https://www.postgresql.org/docs/current/)
