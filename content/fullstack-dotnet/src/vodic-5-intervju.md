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
---
## Pitanja sa intervjua

**P: Kako bi skalirao API koji ne stiže da obradi saobraćaj?**
Prvo meri gde je usko grlo (CPU, baza, spoljni servis). Ako je API, učini ga stateless (sesije i keš van procesa, npr. Redis) i pokreni više instanci iza load balancer-a. Ako je baza: indeksi, keširanje čitanja, read replike, a teške poslove izmesti u red (queue) i pozadinske radnike.

**P: Šta je cache-aside i koji je glavni problem keširanja?**
Aplikacija prvo pita keš; ako nema, čita iz baze i upiše u keš sa rokom (TTL). Glavni problem je invalidacija: posle izmene podataka keš mora da se obriše ili ističe, inače korisnici vide zastarele podatke. Zato se kešira ono što se retko menja ili gde je kratka zastarelost prihvatljiva.

**P: Zašto i kada uvodiš red poruka (queue)?**
Kad posao ne mora da se završi tokom zahteva (e-mail, izveštaj, obrada slike), ili da se izgladi nagli talas zahteva. API upiše poruku i odmah odgovori, a radnici obrađuju svojim tempom. Cena: obrada je asinhrona, poruke mogu stići više puta, pa treba idempotentnost.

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
=====
---
id: 45
---
## Pitanja sa intervjua

**P: Zašto je opasno dvaput proći isti IEnumerable?**
Ako je IEnumerable LINQ upit ili `yield` metoda, svaki prolaz ga ponovo izvršava: dva SQL upita, dva čitanja fajla, a rezultati mogu da se razlikuju. Ako ti treba više prolaza, materijalizuj jednom sa ToList().

**P: DateTime.Now ili DateTime.UtcNow?**
Za čuvanje i poređenje vremena UTC (ili DateTimeOffset), jer lokalno vreme zavisi od servera i ima letnje računanje vremena (sat se ponavlja ili preskače). Lokalno vreme samo za prikaz korisniku. Za testabilnost se koristi TimeProvider.

**P: Šta se dešava kad struct staviš u List i pokušaš da mu promeniš polje?**
Indekser vraća KOPIJU struct-a, pa `lista[0].X = 5` ne prolazi kompajliranje (CS1612), jer bi menjao privremenu kopiju. Struct-ovi treba da budu nepromenljivi (readonly struct), a izmena se radi zamenom cele vrednosti.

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
=====
---
id: 46
---
## Pitanja sa intervjua

**P: Zašto `{broj && <Bedz />}` ponekad prikaže „0”?**
`&&` vraća levu vrednost ako je lažna. Za broj 0 izraz je 0, a React broj 0 prikazuje kao tekst. Ispravno: `{broj > 0 && <Bedz />}` ili ternarni operator.

**P: Zašto `setInterval(() => setBroj(broj + 1), 1000)` u efektu sa `[]` ostane na 1?**
Efekat se izvršio jednom i lambda je uhvatila `broj` iz prvog iscrtavanja (0). Svake sekunde postavlja 0 + 1. Rešenje je funkcijski oblik `setBroj(b => b + 1)`, uz cleanup `clearInterval`.

**P: Zašto je `0.1 + 0.2 !== 0.3` u JS-u?**
Brojevi su binarni IEEE 754 double, a 0.1 i 0.2 nemaju tačan binarni zapis, pa je zbir 0.30000000000000004. Za novac se računa u najmanjim jedinicama (pare kao celi brojevi) ili se koristi biblioteka za decimale.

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
=====
---
id: 47
---
## Pitanja sa intervjua

**P: Koja je razlika između WHERE i HAVING?**
WHERE filtrira redove pre grupisanja i ne može da koristi agregatne funkcije. HAVING filtrira grupe posle GROUP BY i radi nad agregatima: „kupci sa više od 5 porudžbina” je `GROUP BY KupacId HAVING COUNT(*) > 5`.

**P: Kako nalaziš poslednju porudžbinu svakog kupca?**
Window funkcijom: `ROW_NUMBER() OVER (PARTITION BY KupacId ORDER BY Datum DESC)` u podupitu ili CTE-u, pa uzmeš redove gde je broj 1. Radi u jednom prolazu i daje ceo red, ne samo datum.

**P: Zašto `WHERE Email = NULL` ne vraća ništa?**
NULL znači „nepoznato”, a poređenje sa nepoznatim daje nepoznato (ni true ni false), pa red ne prolazi. Za proveru se koristi `IS NULL` ili `IS NOT NULL`.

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
=====
---
id: 48
---
## Pitanja sa intervjua

**P: Šta odgovaraš kad ne znaš odgovor?**
Kažeš iskreno da ne znaš, pa pokažeš kako razmišljaš: šta znaš o srodnoj temi, kako bi pretpostavio odgovor i kako bi ga proverio (dokumentacija, mali eksperiment). Izmišljanje se brzo prepozna i ruši poverenje; razmišljanje naglas se ceni.

**P: Kako se ponašaš na live coding zadatku?**
Prvo ponoviš zadatak svojim rečima i pitaš za granične slučajeve. Kažeš plan pre kucanja, pa kreneš od jednostavnog rešenja koje radi i tek onda ga poboljšavaš. Razmišljaš naglas, testiraš na primeru i na kraju kažeš složenost i šta bi poboljšao.

**P: Koja pitanja postavljaš ispitivaču?**
Kako izgleda tipičan dan i proces (code review, deploy, dežurstva), kako tim donosi tehničke odluke, šta bi bio moj prvi zadatak, kako se meri uspeh u prvih 90 dana, kakav je mentorstvo i učenje. Pitanja pokazuju interes i pomažu tebi da proceniš posao.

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
=====
---
id: 49
---
## Pitanja sa intervjua

**P: Koja je razlika između latencije i propusnosti?**
Latencija je koliko traje jedan zahtev (npr. 120 ms). Propusnost je koliko zahteva sistem obradi u jedinici vremena (npr. 500 u sekundi). Keš smanjuje latenciju, više instanci povećava propusnost; nije isto i ne poboljšavaju se istim merama.

**P: Šta je tehnički dug?**
Kompromis koji ubrzava isporuku danas, a kasnije košta dodatnim radom (nedostatak testova, prečica u dizajnu, zastarela biblioteka). Nije uvek loš ako je svestan i zapisan; problem je kad se „kamata” gomila jer se nikad ne vraća.

**P: Šta je ORM i koja je njegova mana?**
Object-Relational Mapper (EF Core) mapira tabele na klase i LINQ na SQL, pa nema ručnog pisanja SQL-a za tipične operacije. Mana: lako je napisati neefikasan upit (N+1, učitavanje previše kolona) bez da vidiš SQL, pa treba gledati generisane upite.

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
