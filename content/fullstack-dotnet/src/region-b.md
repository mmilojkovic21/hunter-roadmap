=====
---
id: "B1"
region: "B"
level: "SQL SERVER"
title: "SQL Server i T-SQL"
subtitle: "razlike prema PostgreSQL-u, tipovi, OUTPUT, MERGE, TRY/CATCH, izolacija"
minutes: 60
---
# B1 SQL Server i T-SQL

U vodiču si učio PostgreSQL (pogl. 12 i 47), ali u oglasima za .NET najčešće piše **SQL Server** (ili Azure SQL, njegova verzija u oblaku). Dobra vest: SQL je isti jezik, JOIN, GROUP BY, CTE i prozorske funkcije rade isto. Razlike su u dijalektu (T-SQL, Transact-SQL), tipovima podataka i, najvažnije, u tome kako baza podrazumevano zaključava redove. Ovo poglavlje ti daje sve što treba da na intervjuu kažeš „radio sam sa Postgres-om, a razlike prema SQL Server-u su…” i da odmah budeš produktivan.

## Pojmovi

### Verzije i izdanja

| Šta | Ukratko |
|---|---|
| SQL Server 2025 (verzija 17.x) | aktuelna verzija, izašla 18. 11. 2025; radi na Windows-u i Linux-u, i u Docker-u |
| Azure SQL Database | ista baza kao usluga (PaaS), Microsoft održava server |
| Developer izdanja | besplatna za razvoj: Enterprise Developer i (novo u 2025) Standard Developer |
| Express | besplatno i za produkciju, ali do 50 GB po bazi (ranije 10 GB) |

Za učenje je najlakši Docker:

```bash
docker run -d --name mssql -e ACCEPT_EULA=Y -e 'MSSQL_SA_PASSWORD=Jaka!Lozinka2026' \
  -p 1433:1433 mcr.microsoft.com/mssql/server:2025-latest
docker exec -it mssql /opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -P 'Jaka!Lozinka2026'
```

Slika je za x64; na Mac-u sa Apple čipom radi preko emulacije (Rosetta u Docker Desktop-u), sporije, ali dovoljno za učenje. Alati: SSMS 22 (Windows), VS Code sa ekstenzijom „SQL Server (mssql)”, ili `sqlcmd` u terminalu.

### Postgres → SQL Server: rečnik

| PostgreSQL | SQL Server (T-SQL) |
|---|---|
| `LIMIT 10 OFFSET 20` | `ORDER BY … OFFSET 20 ROWS FETCH NEXT 10 ROWS ONLY`, ili `SELECT TOP (10)` |
| `GENERATED ALWAYS AS IDENTITY` / `serial` | `INT IDENTITY(1,1)` |
| `text`, `varchar` | `NVARCHAR(n)` / `NVARCHAR(MAX)` (Unicode), `VARCHAR` (8-bitni, zavisi od kolacije) |
| `boolean` | `BIT` (0/1), nema `true`/`false` literala |
| `timestamptz`, `now()` | `DATETIME2` / `DATETIMEOFFSET`, `SYSUTCDATETIME()` |
| `uuid`, `gen_random_uuid()` | `UNIQUEIDENTIFIER`, `NEWID()` / `NEWSEQUENTIALID()` |
| `"Ime"` za identifikator | `[Ime]` (ili `"Ime"` uz `QUOTED_IDENTIFIER ON`, što je podrazumevano) |
| `INSERT … RETURNING id` | `INSERT … OUTPUT inserted.Id VALUES …` |
| `INSERT … ON CONFLICT DO UPDATE` | `MERGE` (ili `UPDATE` pa `INSERT` u transakciji) |
| `COALESCE` | `COALESCE` (standard) ili `ISNULL(x, y)` (samo dva argumenta) |
| `'a' \|\| 'b'` | `CONCAT('a', 'b')`, `'a' + 'b'`; od 2025 i `'a' \|\| 'b'` |
| `jsonb` | `NVARCHAR(MAX)` + `JSON_VALUE`; od 2025 pravi tip `json` |
| šema `public` | šema `dbo` |

Pazi na `+` i NULL: `'x' + NULL` je `NULL`, a `CONCAT('x', NULL)` je `'x'`, jer `CONCAT` NULL tretira kao prazan string.

### Kolacija: velika i mala slova

Podrazumevana kolacija servera je `SQL_Latin1_General_CP1_CI_AS`: **CI** = case-insensitive, **AS** = accent-sensitive. Zato `WHERE Sifra = 'a-1'` nalazi red `'A-1'`, dok u Postgres-u ne nalazi. To utiče i na jedinstvene indekse: `'A-1'` i `'a-1'` su duplikati. Novi `REGEXP_LIKE` iz 2025, s druge strane, podrazumevano razlikuje velika i mala slova (za suprotno mu se daje zastavica `'i'`).

### Tipičan T-SQL

```sql
CREATE TABLE dbo.Proizvodi(
  Id      INT IDENTITY(1,1) CONSTRAINT PK_Proizvodi PRIMARY KEY,
  Sifra   NVARCHAR(20)  NOT NULL CONSTRAINT UQ_Proizvodi_Sifra UNIQUE,
  Naziv   NVARCHAR(200) NOT NULL,
  Cena    DECIMAL(18,2) NOT NULL,
  Aktivan BIT NOT NULL DEFAULT 1,
  Kreiran DATETIME2 NOT NULL DEFAULT SYSUTCDATETIME()
);

-- OUTPUT umesto RETURNING
INSERT INTO dbo.Proizvodi(Sifra, Naziv, Cena)
OUTPUT inserted.Id, inserted.Sifra
VALUES (N'A-1', N'Šraf', 10.5), (N'A-2', N'Matica', 3);

-- upsert: MERGE kaže šta je urađeno sa svakim redom
MERGE dbo.Proizvodi AS t
USING (VALUES (N'A-1', N'Šraf M6', 11.0), (N'B-9', N'Podloška', 1.2)) AS s(Sifra, Naziv, Cena)
  ON t.Sifra = s.Sifra
WHEN MATCHED THEN UPDATE SET Naziv = s.Naziv, Cena = s.Cena
WHEN NOT MATCHED THEN INSERT (Sifra, Naziv, Cena) VALUES (s.Sifra, s.Naziv, s.Cena)
OUTPUT $action, inserted.Sifra;          -- UPDATE A-1, INSERT B-9
```

`N'…'` znači Unicode literal; bez `N` se „Š” u `VARCHAR` kontekstu može pretvoriti u „?”.

### Greške i transakcije

```sql
BEGIN TRY
  BEGIN TRAN;
  INSERT dbo.Proizvodi(Sifra, Naziv, Cena) VALUES (N'B-9', N'duplikat', 1);
  COMMIT;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK;
  THROW;            -- prosledi grešku dalje (2627: UNIQUE KEY), umesto da je progutaš
END CATCH;
```

`SET XACT_ABORT ON` na početku procedure je dobra navika: svaka greška tada poništava celu transakciju, pa ne ostaje „pola posla” ako klijent prekine vezu.

### Najveća razlika: zaključavanje pri čitanju

U Postgres-u čitanje nikad ne čeka na pisanje (MVCC, vodič pogl. 14). SQL Server je podrazumevano drugačiji: na instaliranom serveru `READ COMMITTED` radi **zaključavanjem**, pa `SELECT` čeka dok transakcija koja menja isti red ne završi.

```sql
-- sesija 1
BEGIN TRAN; UPDATE dbo.Proizvodi SET Cena = 99 WHERE Sifra = N'A-1';  -- još bez COMMIT-a
-- sesija 2
SET LOCK_TIMEOUT 1500;
SELECT Cena FROM dbo.Proizvodi WHERE Sifra = N'A-1';   -- Msg 1222: Lock request time out period exceeded
```

Rešenje koje se koristi gotovo svuda je **RCSI** (Read Committed Snapshot Isolation): čitač dobija poslednju potvrđenu verziju reda iz verzijskog skladišta, kao u Postgres-u.

```sql
ALTER DATABASE Prodavnica SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE;
-- sada isti SELECT odmah vraća staru cenu (11.00), bez čekanja
```

U **Azure SQL Database** je RCSI podrazumevano uključen; na instaliranom SQL Server-u (i u Docker slici) nije. Ovo je čest izvor „aplikacija se zamrzne pod opterećenjem” i omiljeno pitanje na intervjuu.

## Dublje

**Šta je novo u SQL Server-u 2025 (T-SQL).** Provereno na 2025 (CU11): operator `||` za spajanje stringova, `REGEXP_LIKE` / `REGEXP_REPLACE` / `REGEXP_SUBSTR` (traže nivo kompatibilnosti 170, što je podrazumevano za novu bazu), `CURRENT_DATE`, `SUBSTRING` bez dužine, pravi tip `json` i tip `vector` za AI pretragu (dodatak AI). Uz to **optimized locking**: zaključavanje po transakciji umesto po svakom redu, pa manje blokiranja i eskalacije. Na SQL Server-u 2025 se uključuje po bazi (zahteva Accelerated Database Recovery), a u Azure SQL je uvek uključen.

**Klasterovani indeks je sama tabela.** U Postgres-u je tabela „gomila” (heap), a svaki indeks pokazuje na red. U SQL Server-u primarni ključ je podrazumevano **klasterovani indeks**: redovi tabele su fizički poređani po njemu, a ostali (neklasterovani) indeksi u listovima čuvaju vrednost klasterovanog ključa. Zato je dobar klasterovani ključ uzak, jedinstven i rastući (`INT IDENTITY`), a `NEWID()` kao klasterovani ključ pravi cepanje stranica (page splits). Ako baš treba GUID, koristi `NEWSEQUENTIALID()` kao podrazumevanu vrednost kolone. Zamka: `Guid.CreateVersion7()` (.NET 9+) je rastući u Postgres-u, ali **ne** u SQL Server-u, jer SQL Server `uniqueidentifier` poredi prvo po poslednjih 6 bajtova; pet v7 GUID-ova napravljenih redom ovde se sortira kao 4, 3, 1, 0, 2. Detalji o indeksima su u B2.

**Privremene tabele i promenljive.** `#Privremena` živi do kraja sesije i ima statistiku (optimizator zna koliko ima redova); `@tabela TABLE(...)` je promenljiva, bez punih statistika, dobra za mali broj redova. `##Globalna` vide sve sesije. Za međurezultate u izveštajima se najčešće koristi CTE (isti kao u Postgres-u) ili `#tabela`.

**Uskladištene procedure.** U .NET firmama ih ima mnogo, posebno u starijim sistemima: logika je u bazi, aplikacija zove `EXEC dbo.Procedura @param`. Prednosti: jedan odlazak do baze, prava se daju na proceduru, a ne na tabele. Mane: logika se teže testira i verzioniše, i vezana je za jednu bazu. Na intervjuu je dobar odgovor da ih koristiš za teške operacije nad mnogo podataka, a poslovnu logiku držiš u C#-u. EF Core ih zove preko `FromSql`, a Dapper sa `commandType: CommandType.StoredProcedure` (B3).

**EF Core sa SQL Server-om.** Paket `Microsoft.EntityFrameworkCore.SqlServer`, pa `UseSqlServer(cs, o => o.EnableRetryOnFailure())`. Ponovni pokušaji su važni za Azure SQL, gde kratki prekidi (transient faults) postoje po dizajnu. Ostatak (migracije, LINQ, `Include`, praćenje) je isti kao sa Npgsql-om iz vodiča (pogl. 12).

## Lab

1. Pokreni SQL Server 2025 u Docker-u (komanda iz lekcije) i poveži se preko `sqlcmd` ili VS Code ekstenzije.
2. Napravi tabelu `Proizvodi` iz lekcije, ubaci redove sa `OUTPUT inserted.Id` i uradi upsert sa `MERGE` koji vraća `$action`.
3. Proveri kolaciju: `SELECT SERVERPROPERTY('Collation')` i upit sa malim slovima koji nalazi red sa velikim.
4. Napiši `INSERT` duplikata u `TRY/CATCH` sa `ROLLBACK` i `THROW` i pročitaj broj greške.
5. U dve sesije ponovi eksperiment sa blokiranjem (`SET LOCK_TIMEOUT 1500`), pa uključi RCSI i ponovi ga.
6. Prevedi jedan upit sa `LIMIT/OFFSET` i `RETURNING` iz vodiča (pogl. 47) u T-SQL.

**Gotovo je kad:** bez RCSI-ja čitač dobija grešku 1222, a sa njim odmah vraća staru vrednost, i znaš da objasniš zašto.

## Pitanja sa intervjua

**P: Radio si sa PostgreSQL-om. Koje su glavne razlike prema SQL Server-u?**
Dijalekt (`TOP`/`OFFSET FETCH` umesto `LIMIT`, `IDENTITY`, `OUTPUT` umesto `RETURNING`, `MERGE` umesto `ON CONFLICT`, `BIT`, `NVARCHAR`), podrazumevana kolacija koja ne razlikuje velika i mala slova, klasterovani indeks na primarnom ključu i, najvažnije, `READ COMMITTED` koji na instaliranom serveru zaključava pri čitanju dok se ne uključi RCSI.

**P: Šta je RCSI i zašto se uključuje?**
Read Committed Snapshot Isolation: čitanje dobija poslednju potvrđenu verziju reda umesto da čeka na zaključavanje pisca. Smanjuje blokiranje i deadlock-ove između čitanja i pisanja. Cena je verzijsko skladište (u tempdb, ili u bazi uz ADR). U Azure SQL-u je podrazumevan.

**P: NVARCHAR ili VARCHAR?**
`NVARCHAR` čuva Unicode (srpska slova, emoji) i to je bezbedan izbor za tekst korisnika. `VARCHAR` zauzima manje, ali zavisi od kodne strane kolacije (od 2019 može i UTF-8 kolacija). Važno je da tip parametra iz aplikacije odgovara tipu kolone, inače nastaje implicitna konverzija i indeks se ne koristi (B2, B3).

**P: Kad bi koristio uskladištenu proceduru?**
Za operacije nad mnogo redova koje bi inače vukle podatke u aplikaciju, za izveštaje i kad je to standard tima. Poslovna pravila radije u C#-u, gde se lakše testiraju i verzionišu.

**P: Kako radiš upsert u SQL Server-u?**
`MERGE` sa `WHEN MATCHED THEN UPDATE` i `WHEN NOT MATCHED THEN INSERT`. Pri istovremenim upisima istog ključa treba `WITH (HOLDLOCK)` na ciljnoj tabeli ili jedinstven indeks plus ponovni pokušaj, jer `MERGE` sam po sebi ne sprečava trku dva upisa.

## Test

### 1. Kako se u T-SQL-u dobija id upravo ubačenog reda u istoj naredbi?
- [ ] `RETURNING Id`
- [ ] `SELECT LAST_INSERT_ID()`
- [x] `OUTPUT inserted.Id`
- [ ] `ON CONFLICT RETURNING`
> `OUTPUT` vraća kolone iz pseudo-tabela `inserted` i `deleted`; `RETURNING` je Postgres sintaksa.

### 2. Na instaliranom SQL Server-u bez RCSI-ja, šta radi `SELECT` nad redom koji druga transakcija menja i još nije potvrdila?
- [ ] Vraća novu, nepotvrđenu vrednost
- [ ] Vraća staru vrednost iz verzijskog skladišta
- [x] Čeka da se zaključavanje oslobodi
- [ ] Odmah vraća grešku
> Podrazumevani `READ COMMITTED` radi zaključavanjem; staru verziju čitač dobija tek uz RCSI.

### 3. Šta vraća `'x' + NULL` u T-SQL-u?
- [ ] `'x'`
- [ ] Grešku
- [ ] Prazan string
- [x] `NULL`
> `+` sa NULL daje NULL; `CONCAT('x', NULL)` vraća `'x'`.

### 4. Šta znači `CI` u kolaciji `SQL_Latin1_General_CP1_CI_AS`?
- [x] Velika i mala slova se ne razlikuju pri poređenju
- [ ] Kolona je indeksirana
- [ ] Tekst se čuva kao Unicode
- [ ] Akcenti se ne razlikuju
> CI = case-insensitive; AS = accent-sensitive, pa se akcenti razlikuju.

### 5. Koji je dobar klasterovani ključ za veliku tabelu?
- [ ] `NEWID()` jer je jedinstven
- [ ] Široka kompozitna kolona sa imenom i datumom
- [x] Uzak, jedinstven i rastući, npr. `INT IDENTITY`
- [ ] `NVARCHAR(MAX)` opis
> Novi redovi idu na kraj bez cepanja stranica, a ključ se kopira u svaki neklasterovani indeks, pa treba da bude uzak.

## Izvori
- [Microsoft Learn: What's new in SQL Server 2025](https://learn.microsoft.com/en-us/sql/sql-server/what-s-new-in-sql-server-2025)
- [Microsoft Learn: Editions and components of SQL Server 2025](https://learn.microsoft.com/en-us/sql/sql-server/editions-and-components-of-sql-server-2025)
- [Microsoft Learn: OUTPUT clause](https://learn.microsoft.com/en-us/sql/t-sql/queries/output-clause-transact-sql)
- [Microsoft Learn: MERGE](https://learn.microsoft.com/en-us/sql/t-sql/statements/merge-transact-sql)
- [Microsoft Learn: SET TRANSACTION ISOLATION LEVEL](https://learn.microsoft.com/en-us/sql/t-sql/statements/set-transaction-isolation-level-transact-sql)
- [Microsoft Learn: Optimized locking](https://learn.microsoft.com/en-us/sql/relational-databases/performance/optimized-locking)
- [Docker Hub: Microsoft SQL Server](https://hub.docker.com/r/microsoft/mssql-server)
=====
---
id: "B2"
region: "B"
level: "SQL SERVER"
title: "Planovi izvršavanja i indeksi"
subtitle: "seek i scan, key lookup, INCLUDE, SARGable upiti, parameter sniffing, Query Store"
minutes: 60
---
# B2 Planovi izvršavanja i indeksi

„Upit je spor, šta radiš?” je jedno od najčešćih pitanja za .NET pozicije. Dobar odgovor ne počinje nagađanjem, nego **planom izvršavanja**: on pokazuje kako baza zaista čita podatke. Ovo poglavlje uči kako da pročitaš plan u SQL Server-u, prepoznaš tri najčešća problema (scan umesto seek-a, key lookup, implicitna konverzija) i popraviš ih indeksom ili izmenom upita. Isti principi važe i za Postgres (`EXPLAIN ANALYZE`, vodič pogl. 12).

## Pojmovi

### Kako se gleda plan

| Način | Šta daje |
|---|---|
| SSMS / VS Code: „Include Actual Execution Plan” | grafički plan sa stvarnim brojem redova |
| `SET STATISTICS IO ON` | logička čitanja (stranice od 8 KB) po tabeli: najbolja mera „koliko je posla” |
| `SET STATISTICS TIME ON` | CPU i proteklo vreme |
| `SET STATISTICS PROFILE ON` | plan u tekstu, posle izvršavanja, sa stvarnim redovima |
| Query Store | istorija planova i vremena po upitu; podrazumevano uključen za nove baze od 2022 |

Logička čitanja su bolja mera od vremena: vreme zavisi od keša i opterećenja, a broj stranica ne.

### Operatori koje moraš da prepoznaš

| Operator | Značenje |
|---|---|
| **Index Seek** | skok direktno na traženi deo indeksa: dobro za selektivne uslove |
| **Index Scan / Clustered Index Scan** | čitanje celog indeksa ili cele tabele |
| **Key Lookup** | za svaki nađeni red još jedan skok u klasterovani indeks po kolone kojih nema u indeksu |
| **Nested Loops / Hash Match / Merge Join** | tri načina spajanja; nested loops je dobar za malo redova, hash za mnogo |
| **Sort** | sortiranje u memoriji (ili u tempdb ako ne stane): često ga skida indeks u istom redosledu |

### Primer: od 815 do 3 stranice

Tabela `Porudzbine` sa 200.000 redova i indeksom na `KupacEmail` (`VARCHAR(100)`). Brojevi su izmereni na SQL Server-u 2025:

```sql
SET STATISTICS IO ON;

-- 1) Seek + Key Lookup: 27 logičkih čitanja
SELECT Id, Iznos FROM dbo.Porudzbine WHERE KupacEmail = 'kupac42@mail.rs';

-- 2) Parametar NVARCHAR nad VARCHAR kolonom: CONVERT_IMPLICIT, Index Scan, 815 čitanja
DECLARE @e NVARCHAR(100) = N'kupac42@mail.rs';
SELECT Id, Iznos FROM dbo.Porudzbine WHERE KupacEmail = @e;

-- 3) Funkcija nad kolonom: Index Scan, 791 čitanje
SELECT Id FROM dbo.Porudzbine WHERE LOWER(KupacEmail) = 'kupac42@mail.rs';

-- 4) Pokrivajući indeks: samo Index Seek, 3 čitanja
CREATE INDEX IX_Porudzbine_KupacEmail_Pokriva ON dbo.Porudzbine(KupacEmail) INCLUDE (Iznos);
SELECT Id, Iznos FROM dbo.Porudzbine WHERE KupacEmail = 'kupac42@mail.rs';
```

Zašto: u (1) indeks nađe 8 redova, ali `Iznos` nije u njemu, pa sledi 8 Key Lookup-ova. U (4) je `Iznos` dodat sa `INCLUDE` (samo u listovima indeksa), pa indeks **pokriva** upit. `Id` ne mora u `INCLUDE`: kao klasterovani ključ već je u svakom neklasterovanom indeksu.

### SARGable upiti

Upit je **SARGable** (Search ARGument able) kad uslov može da iskoristi seek. Pravilo: kolona sama na jednoj strani poređenja.

| Nije SARGable | SARGable |
|---|---|
| `WHERE YEAR(Kreirana) = 2025` | `WHERE Kreirana >= '2025-01-01' AND Kreirana < '2026-01-01'` |
| `WHERE LOWER(Email) = @e` | `WHERE Email = @e` (kolacija je već CI) |
| `WHERE Iznos * 1.2 > 100` | `WHERE Iznos > 100 / 1.2` |
| `WHERE Naziv LIKE '%šraf'` | `WHERE Naziv LIKE 'šraf%'` |
| `WHERE KupacEmail = @nvarcharParam` (VARCHAR kolona) | parametar istog tipa kao kolona |

Implicitna konverzija je najpodmuklija jer kod izgleda ispravno. .NET string je Unicode, pa ga ADO.NET, Dapper i EF bez podešavanja šalju kao `NVARCHAR`. Uz podrazumevanu SQL kolaciju, nad `VARCHAR` kolonom to znači scan (B3 pokazuje rešenje). U planu se vidi kao `CONVERT_IMPLICIT` i žuti trougao upozorenja.

## Dublje

**Kompozitni indeks i redosled kolona.** Indeks `(KupacId, Kreirana)` služi za `WHERE KupacId = @k` i za `WHERE KupacId = @k AND Kreirana >= @od`, ali ne i za samo `WHERE Kreirana >= @od`: kao telefonski imenik sortiran po prezimenu pa imenu, ne pomaže kad tražiš samo ime. Pravilo: kolone sa jednakošću prve, zatim opseg, a kolone samo za prikaz u `INCLUDE`. Indeks sa istim redosledom kao `ORDER BY` uklanja `Sort` iz plana.

**Filtrirani indeks.** `CREATE INDEX IX_Aktivne ON dbo.Porudzbine(Kreirana) WHERE Status = 0;` indeksira samo otvorene porudžbine: mali je, a ubrzava najčešći upit. Isto što je u Postgres-u parcijalni indeks.

**Indeksi nisu besplatni.** Svaki `INSERT`, `UPDATE` i `DELETE` održava sve indekse tabele, a oni troše disk i memoriju. Indeks se dodaje za konkretan spor upit (vidljiv u Query Store-u), a neiskorišćeni indeksi se nalaze u `sys.dm_db_index_usage_stats` i brišu.

**Statistike i procena redova.** Optimizator bira plan na osnovu **procenjenog** broja redova iz statistika (histogram vrednosti kolone). Kad se procena i stvaran broj u planu razlikuju 10× ili više, plan je verovatno loš: zastarele statistike (`UPDATE STATISTICS`), funkcija nad kolonom ili tabela-promenljiva.

**Parameter sniffing.** Procedura ili parametrizovan upit dobija plan pri prvom izvršavanju, za vrednost parametra iz tog poziva, i plan se zatim ponovo koristi. Ako je prvi poziv bio za kupca sa 3 porudžbine (seek i lookup), a sledeći za kupca sa 100.000, isti plan je katastrofa. Lekovi: `OPTION (RECOMPILE)` za retke teške upite, `OPTIMIZE FOR`, bolji indeks koji je dobar za oba slučaja, a SQL Server 2022+ ima i Parameter Sensitive Plan optimizaciju (više planova za isti upit, uz nivo kompatibilnosti 160+). Simptom na intervjuu: „juče je radilo brzo, danas isti upit traje 30 sekundi, a ništa nismo menjali”.

**Query Store.** Čuva tekst upita, planove i statistike izvršavanja kroz vreme. Odgovara na pitanje „koji su upiti najskuplji ove nedelje i da li im se promenio plan”, i dozvoljava da se dobar stari plan **prisilno** vrati (`sp_query_store_force_plan`). Za nove baze je uključen podrazumevano od SQL Server-a 2022.

**Deadlock.** Dve transakcije čekaju jedna drugu (A drži red 1 i traži red 2, B obrnuto). SQL Server to otkriva i jednu prekida greškom 1205 („chosen as the deadlock victim”). Lekovi: uvek isti redosled pristupa redovima (vodič pogl. 14 i 18, `FOR UPDATE` po redu id-ja), kraće transakcije, RCSI za čitanja i ponovni pokušaj za grešku 1205 u aplikaciji.

## Lab

1. Napuni tabelu `Porudzbine` sa 200.000 redova (`INSERT … SELECT TOP (200000) … FROM sys.all_objects a CROSS JOIN sys.all_objects b`).
2. Za sva četiri upita iz lekcije zabeleži logička čitanja i operatore iz plana (`SET STATISTICS IO ON` + stvarni plan).
3. Prepiši `WHERE YEAR(Kreirana) = 2025` u SARGable oblik, dodaj indeks na `Kreirana` i uporedi čitanja.
4. Napravi kompozitni indeks `(Status, Kreirana) INCLUDE (Iznos)` i proveri koji od tri upita ga koriste: po `Status`, po `Status` i `Kreirana`, samo po `Kreirana`.
5. U Query Store-u (SSMS: Query Store → Top Resource Consuming Queries) nađi svoj najskuplji upit.

**Gotovo je kad:** imaš tabelu „upit → operator → čitanja” pre i posle indeksa i za svaku promenu znaš da objasniš zašto je pomogla.

## Pitanja sa intervjua

**P: Upit je spor u produkciji. Kako ga istražuješ?**
Prvo nađem upit (Query Store, logovi sa trajanjem, Application Insights), pa gledam stvarni plan i logička čitanja: scan velike tabele, key lookup u petlji, `CONVERT_IMPLICIT`, velika razlika između procenjenih i stvarnih redova. Popravka je ciljani indeks ili SARGable uslov, i merim čitanja pre i posle. Tek onda razmišljam o kešu.

**P: Razlika između klasterovanog i neklasterovanog indeksa?**
Klasterovani indeks su sami redovi tabele, sortirani po ključu; može biti samo jedan. Neklasterovani je posebna struktura sa ključem i pokazivačem (vrednošću klasterovanog ključa); može ih biti mnogo, a `INCLUDE` dodaje kolone u listove da indeks pokrije upit.

**P: Šta je key lookup i kako ga uklanjaš?**
Posle seek-a po neklasterovanom indeksu baza za svaki red skače u klasterovani indeks po kolone kojih nema. Za mnogo redova je skupo. Uklanja se pokrivajućim indeksom (`INCLUDE` potrebnih kolona) ili tako da upit traži manje kolona.

**P: Šta je parameter sniffing?**
Plan se pravi za vrednosti parametara iz prvog poziva i ponovo koristi. Ako su vrednosti različite selektivnosti, plan dobar za jednu je loš za drugu. Rešenja: `OPTION (RECOMPILE)`, `OPTIMIZE FOR`, bolji indeks, PSP optimizacija u 2022+, a privremeno prisiljavanje dobrog plana kroz Query Store.

**P: Zašto ne staviti indeks na svaku kolonu?**
Svaki indeks usporava upise, troši disk i memoriju i povećava posao održavanja. Indeks se pravi za konkretne upite, kompozitni po redosledu uslova, a neiskorišćeni se uklanjaju.

## Test

### 1. Koja mera najbolje upoređuje dva plana istog upita?
- [ ] Vreme izvršavanja iz aplikacije
- [x] Broj logičkih čitanja (`SET STATISTICS IO`)
- [ ] Broj kolona u rezultatu
- [ ] Veličina baze
> Logička čitanja ne zavise od keša i opterećenja servera, pa su stabilna mera posla.

### 2. Upit nalazi redove preko neklasterovanog indeksa, ali traži i kolonu kojih u njemu nema. Koji operator se pojavljuje?
- [ ] Hash Match
- [ ] Sort
- [x] Key Lookup
- [ ] Table Spool
> Za svaki nađeni red baza skače u klasterovani indeks po kolone koje nedostaju; `INCLUDE` ga uklanja.

### 3. Koji uslov je SARGable?
- [ ] `WHERE YEAR(Kreirana) = 2025`
- [ ] `WHERE LOWER(Email) = 'a@b.rs'`
- [x] `WHERE Kreirana >= '2025-01-01' AND Kreirana < '2026-01-01'`
- [ ] `WHERE Naziv LIKE '%šraf'`
> Kolona je sama na jednoj strani poređenja, pa indeks može da skoči na početak opsega.

### 4. Kolona je `VARCHAR`, a aplikacija šalje parametar kao `NVARCHAR`. Šta se dešava uz podrazumevanu SQL kolaciju?
- [ ] Ništa, tipovi su isti
- [ ] Upit vraća grešku
- [x] `CONVERT_IMPLICIT` nad kolonom i scan umesto seek-a
- [ ] Parametar se skraćuje
> Konverzija se radi nad svakim redom kolone; u merenju je to 815 umesto 27 čitanja.

### 5. Isti parametrizovan upit je ponekad brz, a ponekad veoma spor, bez izmene koda. Šta je najverovatniji uzrok?
- [ ] SQL injection
- [x] Parameter sniffing: plan napravljen za netipičnu vrednost parametra
- [ ] Previše kolona u `SELECT`-u
- [ ] Kolacija servera
> Plan iz prvog poziva se ponovo koristi; za vrednost druge selektivnosti može biti vrlo loš.

## Izvori
- [Microsoft Learn: Execution plan overview](https://learn.microsoft.com/en-us/sql/relational-databases/performance/execution-plans)
- [Microsoft Learn: SQL Server index architecture and design guide](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-index-design-guide)
- [Microsoft Learn: Create indexes with included columns](https://learn.microsoft.com/en-us/sql/relational-databases/indexes/create-indexes-with-included-columns)
- [Microsoft Learn: Monitor performance by using the Query Store](https://learn.microsoft.com/en-us/sql/relational-databases/performance/monitoring-performance-by-using-the-query-store)
- [Microsoft Learn: Parameter Sensitive Plan optimization](https://learn.microsoft.com/en-us/sql/relational-databases/performance/parameter-sensitive-plan-optimization)
- [Microsoft Learn: Deadlocks guide](https://learn.microsoft.com/en-us/sql/relational-databases/sql-server-deadlocks-guide)
=====
---
id: "B3"
region: "B"
level: "SQL SERVER"
title: "ADO.NET i Dapper"
subtitle: "SqlConnection, parametri, Dapper upiti, multi-mapping, bulk, kad Dapper a kad EF Core"
minutes: 50
---
# B3 ADO.NET i Dapper

EF Core (vodič pogl. 12) je podrazumevani izbor, ali u mnogim .NET firmama postoji i **Dapper**, „mikro-ORM” koji izvršava SQL koji ti napišeš i rezultat pretvara u C# objekte. Ispod oba je **ADO.NET**: `SqlConnection`, `SqlCommand`, `SqlDataReader`. Ko razume ADO.NET, razume i šta EF i Dapper rade umesto njega. Na intervjuu se često pita „EF Core ili Dapper?” i očekuje se odgovor sa razlozima, ne navijanje.

## Pojmovi

### ADO.NET: najniži nivo

Paket `Microsoft.Data.SqlClient` je aktuelni drajver za SQL Server (stari `System.Data.SqlClient` je zastareo i ne razvija se).

```csharp
await using var conn = new SqlConnection(cs);
await conn.OpenAsync();

await using var cmd = new SqlCommand(
    "SELECT Id, Naziv, Cena FROM dbo.Proizvodi WHERE Cena > @min ORDER BY Id", conn);
cmd.Parameters.Add("@min", SqlDbType.Decimal).Value = 2m;

await using var r = await cmd.ExecuteReaderAsync();
while (await r.ReadAsync())
    Console.WriteLine($"{r.GetInt32(0)} {r.GetString(1)} {r.GetDecimal(2)}");
```

`new SqlConnection` ne otvara novu TCP vezu svaki put: drajver ima **connection pool** po connection string-u, pa `Dispose` vraća vezu u bazen. Zato se veza otvara kasno, zatvara rano i nikad ne čuva u singleton-u (vodič pogl. 9).

### Dapper: SQL tvoj, mapiranje njegovo

Dapper su proširenja nad `IDbConnection` (paket `Dapper`). Kolone se mapiraju u svojstva ili parametre konstruktora po imenu.

```csharp
record Proizvod(int Id, string Sifra, string Naziv, decimal Cena);

// upit sa parametrom (anonimni objekat)
var skupi = await conn.QueryAsync<Proizvod>(
    "SELECT Id, Sifra, Naziv, Cena FROM dbo.Proizvodi WHERE Cena > @min", new { min = 2m });

// jedna vrednost
var broj = await conn.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM dbo.Proizvodi");

// IN lista: Dapper sam pravi @ids1, @ids2...
var nazivi = await conn.QueryAsync<string>(
    "SELECT Naziv FROM dbo.Proizvodi WHERE Id IN @ids", new { ids = new[] { 1, 3 } });

// izmena; vraća broj promenjenih redova
var promenjeno = await conn.ExecuteAsync(
    "UPDATE dbo.Proizvodi SET Cena = Cena * 1.1 WHERE Aktivan = 1");
```

### Transakcija

```csharp
await using var tx = (SqlTransaction)await conn.BeginTransactionAsync();
var id = await conn.ExecuteScalarAsync<int>(
    "INSERT dbo.Proizvodi(Sifra, Naziv, Cena) OUTPUT inserted.Id VALUES (@Sifra, @Naziv, @Cena)",
    new { Sifra = "T-1", Naziv = "Test", Cena = 1m }, transaction: tx);
await conn.ExecuteAsync("INSERT dbo.Stavke(ProizvodId, Kolicina) VALUES (@id, 1)", new { id }, tx);
await tx.CommitAsync();     // bez Commit-a, Dispose radi rollback
```

Svaka naredba u transakciji mora dobiti `tx`; ako je izostaviš, SqlClient baca `InvalidOperationException` („…requires the command to have a transaction when the connection… is in a pending local transaction”).

### Više rezultata i JOIN u dva objekta

```csharp
// dva SELECT-a u jednom odlasku do baze
using var multi = await conn.QueryMultipleAsync(
    "SELECT COUNT(*) FROM dbo.Proizvodi; SELECT TOP (2) Id, Sifra, Naziv, Cena FROM dbo.Proizvodi ORDER BY Cena DESC");
var ukupno = await multi.ReadSingleAsync<int>();
var najskuplji = (await multi.ReadAsync<Proizvod>()).ToList();

// multi-mapping: kolone posle drugog "Id" idu u Proizvod
var stavke = await conn.QueryAsync<Stavka, Proizvod, Stavka>(
    "SELECT s.Id, s.Kolicina, p.Id, p.Sifra, p.Naziv, p.Cena FROM dbo.Stavke s JOIN dbo.Proizvodi p ON p.Id = s.ProizvodId",
    (s, p) => s with { Proizvod = p },
    splitOn: "Id");
```

### Parametri, ne spajanje stringova

```csharp
var unos = "x' OR '1'='1";
// LOŠE: SQL injection, vraća sve redove
await conn.ExecuteScalarAsync<int>($"SELECT COUNT(*) FROM dbo.Proizvodi WHERE Sifra = '{unos}'");
// DOBRO: vrednost putuje odvojeno od teksta upita, vraća 0
await conn.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM dbo.Proizvodi WHERE Sifra = @unos", new { unos });
```

Pazi: Dapper i ADO.NET **ne** parametrizuju interpolirani string. To radi samo EF Core sa `FromSql($"…")` (vodič pogl. 45).

## Dublje

**Zamka tipa stringa.** C# `string` Dapper šalje kao `NVARCHAR(4000)`. Nad `VARCHAR` kolonom to je implicitna konverzija i scan (B2). Izmereno na tabeli od 200.000 redova: 791 logičko čitanje sa običnim stringom, 3 sa `DbString`:

```csharp
new { e = new DbString { Value = email, IsAnsi = true, Length = 100 } }   // šalje VARCHAR(100)
```

Za celu aplikaciju: `SqlMapper.AddTypeMap(typeof(string), DbType.AnsiString)` kad su sve kolone `VARCHAR`. U EF Core-u to rešava ispravno mapiranje kolone (`.IsUnicode(false)` ili `[Unicode(false)]`), pa EF sam šalje `VARCHAR`.

**Bulk upis.** Hiljade `INSERT`-a jedan po jedan su spori zbog odlaska do baze za svaki red. `SqlBulkCopy` šalje redove u jednom toku: izmereno lokalno, 10.000 redova za 37 ms, dok petlja sa `ExecuteAsync` za 1.000 redova traje oko 790 ms. EF Core 7+ ima `ExecuteUpdate`/`ExecuteDelete` za masovne izmene bez učitavanja, a za masovni upis se i uz EF koristi `SqlBulkCopy` ili biblioteka.

**Uskladištene procedure:**

```csharp
var lista = await conn.QueryAsync<Proizvod>("dbo.ProizvodiSkupljiOd",
    new { min = 5m }, commandType: CommandType.StoredProcedure);
```

Izlazni parametri idu preko `DynamicParameters` i `ParameterDirection.Output`.

**EF Core ili Dapper?** Nije ili-ili, često se koriste zajedno.

| | EF Core | Dapper |
|---|---|---|
| Upisi sa pravilima, praćenje izmena | odlično (`SaveChanges`, transakcija, konkurentnost) | sve ručno |
| Složeni izveštaji, CTE, prozorske funkcije | moguće (`SqlQuery<T>`), LINQ ume da napravi nespretan SQL | tvoj SQL tačno onakav kakav ga napišeš |
| Migracije šeme | ugrađene | posebno (DbUp, Flyway, SQL skripte) |
| Brzina | blizu Dapper-a za upite bez praćenja (`AsNoTracking`) | minimalan sloj iznad ADO.NET-a |
| Prelazak na drugu bazu | uglavnom samo provajder | SQL se prepisuje |

Čest izbor u praksi (CQRS „light”, vodič pogl. 13): EF Core za komande (upis), Dapper ili `SqlQuery<T>` za teške upite za čitanje.

**Testovi.** Kod sa Dapper-om se testira nad pravom bazom (Testcontainers, `MsSqlBuilder`), ne mock-ovanjem `IDbConnection`-a: greška je obično u SQL-u, a mock je ne bi uhvatio. Detaljnije u B4.

## Lab

1. Napravi konzolni projekat sa paketima `Microsoft.Data.SqlClient` i `Dapper` i poveži se na SQL Server iz B1 (`TrustServerCertificate=True` samo lokalno).
2. Isti upit napiši na tri načina: ADO.NET reader, Dapper `QueryAsync<T>` i EF Core `SqlQuery<T>`.
3. Napravi upis porudžbine sa stavkama u Dapper transakciji; proveri da `Dispose` bez `Commit`-a poništava sve.
4. Pokreni napad sa `x' OR '1'='1` nad spojenim stringom i nad parametrom i uporedi rezultate.
5. Izmeri logička čitanja (`conn.InfoMessage` + `SET STATISTICS IO ON`) za string parametar i za `DbString { IsAnsi = true }` nad `VARCHAR` kolonom.
6. Ubaci 10.000 redova petljom `ExecuteAsync`, pa preko `SqlBulkCopy`, i uporedi vreme.

**Gotovo je kad:** imaš izmerena čitanja za oba tipa parametra i vreme za oba načina upisa, i možeš da objasniš razliku.

## Pitanja sa intervjua

**P: EF Core ili Dapper?**
Zavisi od posla. EF Core za upise sa pravilima, praćenjem izmena, transakcijama i migracijama; Dapper (ili `SqlQuery<T>`) za izveštaje i upite gde želim tačno određen SQL. Razlika u brzini za čitanje bez praćenja je danas mala, pa odlučuju čitljivost i kontrola, ne brzina.

**P: Šta je connection pooling i šta znači za kod?**
Drajver čuva otvorene veze po connection string-u i ponovo ih koristi. Zato je `new SqlConnection` jeftin, a vezu treba otvoriti što kasnije i zatvoriti (`await using`) što pre. Ako se veze ne vraćaju, pool se isprazni i zahtevi čekaju (podrazumevano najviše 100 veza).

**P: Kako Dapper štiti od SQL injection-a?**
Ne štiti sam po sebi: štite parametri. Kad vrednost ide kao `@param`, putuje odvojeno od teksta upita i nikad se ne izvršava kao SQL. Spajanje ili interpolacija stringa u Dapper-u je ranjivo.

**P: Zašto bi upit iz Dapper-a bio spor iako je SQL isti kao u SSMS-u?**
Najčešće zbog tipa parametra: string ide kao `NVARCHAR`, a kolona je `VARCHAR`, pa nastaje implicitna konverzija i scan. Rešenje je `DbString { IsAnsi = true }` ili mapiranje tipa. Drugi razlog može biti drugačiji plan zbog parameter sniffing-a ili drugačijih SET opcija veze.

## Test

### 1. Šta radi `Dispose` (`await using`) nad `SqlConnection`-om?
- [ ] Zatvara TCP vezu ka serveru
- [ ] Briše connection string
- [x] Vraća vezu u connection pool
- [ ] Potvrđuje otvorenu transakciju
> Fizička veza ostaje otvorena u bazenu za sledeće korišćenje.

### 2. Kako Dapper šalje listu u `WHERE Id IN @ids`?
- [ ] Spaja vrednosti u string upita
- [x] Proširuje je u više parametara (`@ids1`, `@ids2`…)
- [ ] Šalje JSON niz
- [ ] Ne podržava liste
> Svaki element postaje poseban parametar, pa nema SQL injection-a.

### 3. Koji poziv je ranjiv na SQL injection?
- [ ] `conn.QueryAsync<T>("… WHERE Sifra = @s", new { s })`
- [x] `conn.QueryAsync<T>($"… WHERE Sifra = '{s}'")`
- [ ] `db.Proizvodi.FromSql($"… WHERE Sifra = {s}")`
- [ ] `cmd.Parameters.Add("@s", SqlDbType.NVarChar).Value = s`
> Dapper ne parametrizuje interpolirani string; EF Core `FromSql` to radi.

### 4. Kako izbeći implicitnu konverziju kad Dapper šalje string ka `VARCHAR` koloni?
- [ ] `ToUpper()` pre slanja
- [ ] `OPTION (RECOMPILE)`
- [ ] Ukloniti indeks
- [x] `new DbString { Value = s, IsAnsi = true }`
> `IsAnsi` šalje `VARCHAR`, isti tip kao kolona, pa indeks radi seek.

### 5. Koji je najbrži način da se u SQL Server ubaci 100.000 redova iz .NET-a?
- [ ] Petlja sa `ExecuteAsync` za svaki red
- [ ] EF Core `Add` i `SaveChanges` posle svakog reda
- [x] `SqlBulkCopy`
- [ ] Jedan `INSERT` sa 100.000 interpoliranih vrednosti
> Bulk copy šalje redove u jednom toku, bez odlaska do baze po redu.

## Izvori
- [Microsoft Learn: Introduction to Microsoft.Data.SqlClient](https://learn.microsoft.com/en-us/sql/connect/ado-net/introduction-microsoft-data-sqlclient-namespace)
- [Microsoft Learn: SQL Server connection pooling](https://learn.microsoft.com/en-us/sql/connect/ado-net/sql-server-connection-pooling)
- [Microsoft Learn: Bulk copy operations](https://learn.microsoft.com/en-us/sql/connect/ado-net/sql/bulk-copy-operations-sql-server)
- [Dapper (GitHub)](https://github.com/DapperLib/Dapper)
- [Microsoft Learn: EF Core SQL queries](https://learn.microsoft.com/en-us/ef/core/querying/sql-queries)
- [OWASP: SQL Injection Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html)
=====
---
id: "B4"
region: "B"
level: "ARHITEKTURA I KVALITET"
title: "Testiranje backend-a dublje"
subtitle: "test dvojnici, NSubstitute, TimeProvider, TDD, Testcontainers, šta ne mock-ovati"
minutes: 60
---
# B4 Testiranje backend-a dublje

Vodič (pogl. 17) daje osnovu: piramida testova, xUnit, integracioni testovi sa `WebApplicationFactory`. Na intervjuu za medior poziciju pitanja idu dublje: koja je razlika između stub-a i mock-a, kako testiraš kod koji zavisi od vremena, šta je TDD i da li ga koristiš, šta ne treba mock-ovati. Ovo poglavlje odgovara na to kodom koji je pokrenut na .NET 10 sa xUnit v3, NSubstitute 6 i Testcontainers 4.

## Pojmovi

### Test dvojnici (test doubles)

Naziv dolazi od dublera u filmu: objekat koji u testu stoji umesto prave zavisnosti. Podela je iz knjige Gerarda Meszarosa *xUnit Test Patterns*:

| Vrsta | Šta radi | Primer |
|---|---|---|
| **Dummy** | samo popunjava parametar, nikad se ne koristi | `null!` ili prazan objekat za logger koji test ne gleda |
| **Stub** | vraća unapred zadate odgovore | „na stanju je 10 komada” |
| **Fake** | prava, ali pojednostavljena implementacija | repozitorijum nad `Dictionary`, SQLite umesto SQL Server-a |
| **Spy** | beleži pozive da bi ih test kasnije pročitao | lista poslatih mejlova |
| **Mock** | unapred zna koje pozive očekuje i proverava ih | „obaveštenje je poslato tačno jednom, ovom kupcu” |

Kratko: **stub** odgovara na pitanje „šta zavisnost vraća”, **mock** na pitanje „da li je zavisnost pozvana kako treba”. Biblioteke (NSubstitute, Moq, FakeItEasy) prave sve to jednim objektom, pa se u praksi sve zove „mock”, ali na intervjuu se razlika ceni.

### Servis koji testiramo

```csharp
public interface IStanje { Task<int> NaStanjuAsync(string sifra); Task SkiniAsync(string sifra, int kolicina); }
public interface IObavestenja { Task PosaljiAsync(string kome, string poruka); }

public sealed class PorudzbinaService(IStanje stanje, IObavestenja obavestenja, TimeProvider vreme)
{
    public async Task<Rezultat> PoruciAsync(string kupac, string sifra, int kolicina)
    {
        if (kolicina <= 0) return new(false, "Količina mora biti pozitivna");
        var ima = await stanje.NaStanjuAsync(sifra);
        if (ima < kolicina) return new(false, $"Na stanju je samo {ima}");
        await stanje.SkiniAsync(sifra, kolicina);
        var sad = vreme.GetUtcNow();
        var rok = sad.AddDays(sad.DayOfWeek == DayOfWeek.Friday ? 3 : 1);   // petkom isporuka u ponedeljak
        await obavestenja.PosaljiAsync(kupac, $"Porudžbina {sifra} x{kolicina}, isporuka do {rok:dd.MM.}");
        return new(true, Rok: rok);
    }
}
```

### NSubstitute u praksi

```csharp
private readonly IStanje _stanje = Substitute.For<IStanje>();
private readonly IObavestenja _obavestenja = Substitute.For<IObavestenja>();
private readonly FakeTimeProvider _vreme = new(new DateTimeOffset(2026, 12, 1, 10, 0, 0, TimeSpan.Zero)); // utorak

[Fact]
public async Task DovoljnoNaStanju_SkidaIObavestava()
{
    _stanje.NaStanjuAsync("A-1").Returns(10);                                   // stub
    var r = await new PorudzbinaService(_stanje, _obavestenja, _vreme).PoruciAsync("ana@x.rs", "A-1", 3);

    r.Uspeh.ShouldBeTrue();
    await _stanje.Received(1).SkiniAsync("A-1", 3);                              // mock: provera poziva
    await _obavestenja.Received(1).PosaljiAsync("ana@x.rs", Arg.Is<string>(p => p.Contains("x3")));
}

[Fact]
public async Task NemaDovoljno_NistaSeNeSkida()
{
    _stanje.NaStanjuAsync(Arg.Any<string>()).Returns(2);
    var r = await Sut().PoruciAsync("ana@x.rs", "A-1", 3);

    r.ShouldBe(new Rezultat(false, "Na stanju je samo 2"));
    await _stanje.DidNotReceive().SkiniAsync(Arg.Any<string>(), Arg.Any<int>());
}

[Fact]
public async Task GreskaIzZavisnosti_SeProsledjuje()
{
    _stanje.NaStanjuAsync("A-1").ThrowsAsync(new TimeoutException("baza"));   // using NSubstitute.ExceptionExtensions
    await Should.ThrowAsync<TimeoutException>(() => Sut().PoruciAsync("ana@x.rs", "A-1", 1));
}
```

| NSubstitute | Moq (za poređenje) |
|---|---|
| `var s = Substitute.For<IStanje>();` | `var m = new Mock<IStanje>(); m.Object` |
| `s.NaStanjuAsync("A-1").Returns(10);` | `m.Setup(x => x.NaStanjuAsync("A-1")).ReturnsAsync(10);` |
| `await s.Received(1).SkiniAsync("A-1", 3);` | `m.Verify(x => x.SkiniAsync("A-1", 3), Times.Once);` |
| `Arg.Any<int>()`, `Arg.Is<int>(x => x > 0)` | `It.IsAny<int>()`, `It.Is<int>(x => x > 0)` |

Obe biblioteke rade isto; NSubstitute ima kraću sintaksu, Moq je najrašireniji u starijim projektima. Moq je u avgustu 2023. u verziji 4.20.0 dodao SponsorLink (alat koji je čitao heš mejla iz git podešavanja pri build-u), pa ga posle kritika uklonio u 4.20.2; deo timova je tada prešao na NSubstitute ili FakeItEasy. Slično je sa bibliotekama za asertacije: FluentAssertions od verzije 8 (januar 2025) traži plaćenu licencu za komercijalnu upotrebu, pa se koriste Shouldly ili AwesomeAssertions (besplatan nastavak FluentAssertions 7). Na intervjuu je dobar znak kad znaš da i licence biblioteka utiču na izbor (isti razlog zbog kog ova aplikacija ne koristi MediatR i AutoMapper).

### Vreme u testovima: TimeProvider

`DateTime.Now` u kodu znači da test zavisi od dana kad se pokreće. Od .NET 8 postoji apstrakcija `TimeProvider`: u aplikaciji se registruje `TimeProvider.System`, a u testu `FakeTimeProvider` (paket `Microsoft.Extensions.TimeProvider.Testing`) koji pomeraš ručno:

```csharp
[Fact]
public async Task Petkom_RokJeTriDana()
{
    _stanje.NaStanjuAsync("A-1").Returns(10);
    _vreme.Advance(TimeSpan.FromDays(3));                                        // utorak → petak
    var r = await Sut().PoruciAsync("ana@x.rs", "A-1", 1);
    r.Rok.ShouldBe(new DateTimeOffset(2026, 12, 7, 10, 0, 0, TimeSpan.Zero));     // ponedeljak
}
```

`FakeTimeProvider` pomera i tajmere (`CreateTimer`) i `Task.Delay(…, timeProvider)`, pa se i pozadinski poslovi (vodič pogl. 16) testiraju bez čekanja.

## Dublje

**Šta ne mock-ovati.**
- *DbContext i IQueryable*: mock `DbSet`-a ne izvršava SQL, pa test prolazi i kad je upit pogrešan ili ga baza ne može da prevede. EF Core dokumentacija preporučuje testove nad pravom bazom (Testcontainers), a za jedinične testove repozitorijum kao granicu koju mock-uješ.
- *Tipove koje ne poseduješ* („don't mock what you don't own”): umesto mock-a `HttpClient`-a, napiši svoj interfejs (`IKursnaLista`) i njega mock-uj, a pravu implementaciju testiraj integraciono (ili sa lažnim `HttpMessageHandler`-om).
- *Vrednosne objekte i čistu logiku*: `Novac`, `Email`, pravila u domenu (kao `Hunter.Core` u ovoj aplikaciji) testiraju se direktno, bez ikakvih dvojnika.

**Zamka: samo interfejsi i virtuelni članovi.** NSubstitute (i Moq) prave podklasu u vreme izvršavanja, pa mogu da zamene samo članove interfejsa ili `virtual` metode. Za ne-virtuelnu metodu klase, `Substitute.For<Kurs>()` poziva **pravu** metodu bez upozorenja; to je provereno testom u kom „zamenjena” metoda baca izuzetak iz prave implementacije. Paket `NSubstitute.Analyzers.CSharp` prijavljuje pokušaj da se takav član podesi (`Returns`, `Received`) upozorenjem NS1000 („Member Danas can not be intercepted”) već pri kompajliranju.

**Previše mock-ova je miris dizajna.** Test sa pet mock-ova i deset `Received` provera opisuje implementaciju, ne ponašanje: svako refaktorisanje ga lomi iako se ponašanje nije promenilo. Proveravaj ishod (vraćen rezultat, stanje u fake-u), a pozive samo kad su oni sam ishod (poslat mejl, objavljen događaj). Dve škole: **klasična** (Detroit) koristi prave objekte gde god može i dvojnike samo na granicama (baza, mreža, vreme), **mockist** (London) izoluje svaku klasu. U .NET svetu danas preovlađuje klasična, uz mnogo integracionih testova.

**TDD: crveno, zeleno, refaktorisanje.** Napišeš test koji pada (crveno), najmanji kod da prođe (zeleno), pa središ kod dok testovi i dalje prolaze. Primer redosleda za `PoruciAsync`: (1) test „količina 0 je greška” → jedan `if`; (2) „nema dovoljno na stanju” → stub i poređenje; (3) „uspeh skida stanje” → `Received`; (4) „petkom rok 3 dana” → tek tada `TimeProvider`. Korist: testovi postoje od početka, a dizajn ostaje mali, jer pišeš samo ono što test traži. Iskren odgovor na intervjuu je bolji od dogme: „TDD koristim za pravila i bagove (prvo test koji reprodukuje bag), a za istraživački kod pišem testove posle.”

**xUnit v3 i Microsoft.Testing.Platform.** xUnit v3 (paket `xunit.v3`) test projekat pravi kao izvršni program (`<OutputType>Exe</OutputType>`), a `IAsyncLifetime` sada vraća `ValueTask`. Uz .NET 10 SDK, `dotnet test` za takve projekte traži novi način pokretanja u `global.json`: `{ "test": { "runner": "Microsoft.Testing.Platform" } }`, inače prijavljuje grešku „Testing with VSTest target is no longer supported”. Ovaj projekat (Hunter) još koristi xUnit v2 i VSTest, što i dalje radi.

**Integracioni test nad SQL Server-om.** Isti obrazac kao u vodiču (pogl. 17) i u ovoj aplikaciji, samo sa drugim kontejnerom:

```csharp
public sealed class SqlServerFixture : IAsyncLifetime
{
    public MsSqlContainer Db { get; } = new MsSqlBuilder("mcr.microsoft.com/mssql/server:2025-latest").Build();
    public ValueTask InitializeAsync() => new(Db.StartAsync());
    public ValueTask DisposeAsync() => Db.DisposeAsync();
}

public class RepoTests(SqlServerFixture fx) : IClassFixture<SqlServerFixture>
{
    [Fact]
    public async Task Upit_RadiNadPravomBazom()
    {
        await using var conn = new SqlConnection(fx.Db.GetConnectionString());
        // … pravi SQL, prava kolacija, pravi indeksi
    }
}
```

**Mutaciono testiranje.** Pokrivenost (coverage) kaže koje linije su izvršene, ne i da li bi test primetio grešku. Alat **Stryker.NET** (`dotnet tool install -g dotnet-stryker`) namerno menja kod (`<` u `<=`, `&&` u `||`, briše pozive) i proverava da li neki test padne. Preživeli mutant je mesto gde testovi ništa ne proveravaju. Dobar argument na intervjuu kad se pita „da li je 80% pokrivenosti dovoljno”.

## Lab

1. Napravi test projekat sa `xunit.v3`, `NSubstitute`, `Shouldly` i `Microsoft.Extensions.TimeProvider.Testing` (uz `global.json` za Microsoft.Testing.Platform).
2. Napiši `PorudzbinaService` metodom TDD: test po test, redosledom iz „Dublje”, i commit posle svakog zelenog koraka.
3. Napiši isti test „nema dovoljno” jednom sa stub-om (NSubstitute) i jednom sa fake-om (`StanjeUMemoriji` nad `Dictionary`) i uporedi čitljivost.
4. Dodaj test za petak sa `FakeTimeProvider.Advance` i proveri da nijedan test ne koristi `DateTime.Now`.
5. Napravi klasu sa ne-virtuelnom metodom, „zameni” je sa `Substitute.For<T>()` i pogledaj šta se dešava; zatim dodaj `NSubstitute.Analyzers.CSharp`, napiši `.Returns(...)` za tu metodu i pročitaj upozorenje NS1000.
6. Dodaj jedan integracioni test sa `MsSqlBuilder` iz Testcontainers-a.

**Gotovo je kad:** svi testovi prolaze sa `dotnet test`, istorija commit-ova pokazuje TDD korake, i možeš na primeru da pokažeš razliku između stub-a, fake-a i mock-a.

## Pitanja sa intervjua

**P: Koja je razlika između stub-a i mock-a?**
Stub daje unapred zadate odgovore da bi kod mogao da radi (stanje), a mock proverava da li je zavisnost pozvana kako treba (ponašanje). U NSubstitute-u `Returns` pravi stub, a `Received` ga koristi kao mock.

**P: Kako testiraš kod koji zavisi od trenutnog vremena?**
Vreme dolazi kroz `TimeProvider` iz DI-ja, a ne preko `DateTime.Now`. U testu koristim `FakeTimeProvider` i pomeram vreme sa `Advance`, uključujući tajmere i `Task.Delay`.

**P: Da li mock-uješ DbContext?**
Ne. Mock `DbSet`-a ne izvršava SQL, pa test prolazi i za upit koji u bazi pada ili vraća pogrešno. Logiku iznad baze testiram sa mock-om repozitorijuma ili fake-om, a upite integraciono nad pravom bazom u kontejneru (Testcontainers).

**P: Šta je TDD i da li ga koristiš?**
Ciklus crveno–zeleno–refaktorisanje: test pre koda, najmanji kod da prođe, pa sređivanje. Koristim ga za poslovna pravila i za bagove (prvo test koji ga reprodukuje). Za kod koji tek istražujem testove pišem posle, ali pre merge-a.

**P: Imate 90% pokrivenosti. Da li su testovi dobri?**
Ne nužno. Pokrivenost kaže da je linija izvršena, ne da je rezultat proveren. Mutaciono testiranje (Stryker.NET) pokazuje gde testovi ne bi primetili promenu koda. Bitnije je da su pokrivena pravila i granični slučajevi.

## Test

### 1. Test proverava da je mejl poslat tačno jednom. Koja vrsta dvojnika je obaveštavač u tom testu?
- [ ] Dummy
- [ ] Stub
- [x] Mock
- [ ] Fake
> Mock proverava pozive (ponašanje); stub samo vraća odgovore.

### 2. Šta je fake?
- [ ] Objekat koji baca izuzetak na svaki poziv
- [x] Prava, ali pojednostavljena implementacija, npr. repozitorijum u memoriji
- [ ] Prazan parametar koji se ne koristi
- [ ] Snimak HTTP odgovora
> Fake radi stvarno (stanje se menja), samo jednostavnije od produkcijske implementacije.

### 3. Kako se u .NET 8+ testira kod koji zavisi od trenutnog vremena?
- [ ] `Thread.Sleep` u testu
- [ ] Menja se sistemski sat
- [ ] Test se pokreće samo petkom
- [x] Kod prima `TimeProvider`, a test koristi `FakeTimeProvider`
> `FakeTimeProvider.Advance` pomera vreme, tajmere i `Task.Delay` bez čekanja.

### 4. `Substitute.For<Kurs>()`, gde je `Danas()` obična, ne-virtuelna metoda klase. Šta se dešava pri pozivu `Danas()`?
- [ ] Vraća podrazumevanu vrednost 0
- [x] Poziva se prava implementacija metode
- [ ] Kompajler prijavljuje grešku
- [ ] NSubstitute baca izuzetak pri pravljenju
> Dinamička podklasa može da presretne samo virtuelne članove; analizator to prijavljuje upozorenjem.

### 5. Zašto mock `DbSet`-a nije dobra zamena za test upita?
- [ ] Spor je
- [ ] Nije podržan u xUnit-u
- [x] Ne izvršava SQL, pa ne otkriva upit koji baza ne može da prevede ili koji vraća pogrešno
- [ ] Zahteva Docker
> LINQ nad listom u memoriji ponaša se drugačije od SQL-a (kolacija, NULL, prevod izraza).

## Izvori
- [NSubstitute: dokumentacija](https://nsubstitute.github.io/help/getting-started/)
- [Microsoft Learn: Unit testing best practices](https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-best-practices)
- [Microsoft Learn: Choosing a testing strategy (EF Core)](https://learn.microsoft.com/en-us/ef/core/testing/choosing-a-testing-strategy)
- [Microsoft Learn: TimeProvider](https://learn.microsoft.com/en-us/dotnet/standard/datetime/timeprovider-overview)
- [Microsoft Learn: Testing with dotnet test (Microsoft.Testing.Platform)](https://learn.microsoft.com/en-us/dotnet/core/testing/unit-testing-with-dotnet-test)
- [xUnit.net v3: What's new](https://xunit.net/docs/getting-started/v3/whats-new)
- [Testcontainers for .NET: MSSQL modul](https://dotnet.testcontainers.org/modules/mssql/)
- [Stryker.NET](https://stryker-mutator.io/docs/stryker-net/introduction/)
- [Martin Fowler: Mocks Aren't Stubs](https://martinfowler.com/articles/mocksArentStubs.html)
=====
---
id: "B5"
region: "B"
level: "ARHITEKTURA I KVALITET"
title: "gRPC i komunikacija između servisa"
subtitle: ".proto ugovor, unarni i strim pozivi, rokovi, greške, JSON transcoding, otpornost"
minutes: 60
---
# B5 gRPC i komunikacija između servisa

Kad aplikacija preraste jedan API, servisi počinju da pričaju međusobno. Tri glavna načina su **REST** (vodič pogl. 2 i 11), **gRPC** i **poruke** preko brokera (RabbitMQ, dodatak C). gRPC se u .NET oglasima pojavljuje uz mikroservise, a WCF projekti (B6) se najčešće sele baš na njega. Ovo poglavlje pokazuje gRPC na primeru servisa za stanje zaliha, pokrenutom na .NET 10 sa Grpc.AspNetCore 2.85, i daje okvir za pitanje „kako bi povezao dva servisa”.

## Pojmovi

### Šta je gRPC

- Ugovor se piše u **.proto** fajlu (Protocol Buffers), a iz njega se **generiše** kod za server i klijent, u C#-u, Go-u, Javi ili Python-u.
- Poruke se šalju **binarno** (protobuf): manje i brže za parsiranje od JSON-a.
- Ide preko **HTTP/2**: više poziva istovremeno na jednoj vezi i **strimovi** u oba smera.
- Klijent poziva metodu kao da je lokalna (`await klijent.VratiAsync(...)`), bez ručnog pravljenja URL-a i JSON-a.

### Ugovor

```proto
syntax = "proto3";
option csharp_namespace = "Zalihe.Grpc";
package zalihe.v1;

service StanjeService {
  rpc Vrati (StanjeZahtev) returns (StanjeOdgovor);              // unarni
  rpc PratiPromene (PratiZahtev) returns (stream Promena);        // serverski strim
}

message StanjeZahtev { string sifra = 1; }
message StanjeOdgovor { string sifra = 1; int32 kolicina = 2; string magacin = 3; }
message PratiZahtev { repeated string sifre = 1; }
message Promena { string sifra = 1; int32 nova_kolicina = 2; }
```

Brojevi polja (`= 1`, `= 2`) su ono što putuje žicom, a ne imena. Zato se broj nikad ne menja niti ponovo koristi: obrisano polje se označi sa `reserved 3;`. Novo polje sa novim brojem je kompatibilna izmena, jer stari klijenti nepoznato polje preskoče.

U `.csproj`-u servera stoji `<Protobuf Include="Protos\stanje.proto" GrpcServices="Server" />`, a kod klijenta `GrpcServices="Client"`. Paket `Grpc.Tools` generiše C# pri build-u.

### Server

```csharp
public class StanjeGrpc : StanjeService.StanjeServiceBase
{
    public override Task<StanjeOdgovor> Vrati(StanjeZahtev request, ServerCallContext context)
    {
        if (!Baza.TryGetValue(request.Sifra, out var kol))
            throw new RpcException(new Status(StatusCode.NotFound, $"Nema proizvoda {request.Sifra}"));
        return Task.FromResult(new StanjeOdgovor { Sifra = request.Sifra, Kolicina = kol, Magacin = "Beograd" });
    }

    public override async Task PratiPromene(PratiZahtev request, IServerStreamWriter<Promena> stream, ServerCallContext context)
    {
        // token se otkazuje kad klijent prekine ili istekne rok (deadline)
        while (!context.CancellationToken.IsCancellationRequested)
        {
            foreach (var s in request.Sifre)
                await stream.WriteAsync(new Promena { Sifra = s, NovaKolicina = /* … */ 0 });
            await Task.Delay(200, context.CancellationToken);
        }
    }
}

// Program.cs
builder.Services.AddGrpc();
app.MapGrpcService<StanjeGrpc>();
```

### Klijent

```csharp
// iz DI-ja, kao typed HttpClient (vodič pogl. 16): veza se deli i pravilno održava
services.AddGrpcClient<StanjeService.StanjeServiceClient>(o => o.Address = new Uri("https://stanje:5001"));

// unarni poziv sa rokom
var o = await klijent.VratiAsync(new StanjeZahtev { Sifra = "A-1" }, deadline: DateTime.UtcNow.AddSeconds(2));

// strim
using var poziv = klijent.PratiPromene(new PratiZahtev { Sifre = { "A-1" } }, deadline: DateTime.UtcNow.AddMilliseconds(700));
await foreach (var p in poziv.ResponseStream.ReadAllAsync())
    Console.WriteLine($"{p.Sifra} → {p.NovaKolicina}");
// posle 700 ms: RpcException sa StatusCode.DeadlineExceeded, a na serveru se otkazuje CancellationToken
```

### Greške: status kodovi

gRPC ne koristi HTTP status kodove za greške aplikacije, nego svoje: `OK`, `NotFound`, `InvalidArgument`, `AlreadyExists`, `PermissionDenied`, `Unauthenticated`, `DeadlineExceeded`, `Unavailable`, `Internal`… Server baca `RpcException` sa statusom, a klijent hvata isti tip i čita `e.StatusCode`. `Unavailable` i `DeadlineExceeded` su kandidati za ponovni pokušaj; `InvalidArgument` nikad.

### Četiri vrste poziva

| Vrsta | Ugovor | Primer |
|---|---|---|
| Unarni | `rpc A (Z) returns (O)` | vrati stanje proizvoda |
| Serverski strim | `returns (stream O)` | praćenje promena, veliki izveštaj u delovima |
| Klijentski strim | `rpc A (stream Z) returns (O)` | slanje mnogo očitavanja, pa jedan zbir |
| Dvosmerni strim | `(stream Z) returns (stream O)` | čet, igra, sinhronizacija u realnom vremenu |

## Dublje

**HTTP/2 i Kestrel: zamka iz prakse.** Šablon `dotnet new grpc` podešava sve endpoint-e samo na HTTP/2. Bez TLS-a HTTP/2 radi samo kao „prior knowledge” (klijent unapred zna da priča HTTP/2), pa port podešen na `Http1AndHttp2` bez TLS-a pada nazad na HTTP/1.1. Provereno: Kestrel ispisuje upozorenje „HTTP/2 is not enabled… TLS is not enabled”, a gRPC klijent dobija grešku `HTTP_1_1_REQUIRED`. Rešenja: TLS (u produkciji ga ionako imaš, vodič pogl. 37), ili posebni portovi za gRPC (`Http2`) i za REST (`Http1`). Reverse proxy ispred (Nginx, Caddy, YARP) mora da prosleđuje HTTP/2 do gRPC servisa.

**gRPC i pregledač.** Pregledač ne može da napravi „pravi” gRPC poziv: JavaScript nema pristup HTTP/2 okvirima i trailer-ima. Postoje dva rešenja:
- **gRPC-Web** (`app.UseGrpcWeb()` i `.EnableGrpcWeb()`): pregledač šalje prilagođen format, a za JavaScript klijent se generiše kod.
- **JSON transcoding** (paket `Microsoft.AspNetCore.Grpc.JsonTranscoding`): isti servis dobija i REST/JSON rute iz anotacija u `.proto` fajlu.

```proto
import "google/api/annotations.proto";
rpc Vrati (StanjeZahtev) returns (StanjeOdgovor) {
  option (google.api.http) = { get: "/v1/stanje/{sifra}" };
}
```

`builder.Services.AddGrpc().AddJsonTranscoding();` i fajlovi `google/api/http.proto` i `annotations.proto` (iz googleapis repozitorijuma) u projektu. Rezultat iz lab-a: `GET /v1/stanje/A-1` vraća `{"sifra":"A-1","kolicina":12,"magacin":"Beograd"}`, a `NotFound` postaje HTTP 404 sa telom `{"code":5,"message":"Nema proizvoda X-9"}`. Jedan servis tako služi i interne gRPC klijente i spoljne REST klijente.

**REST, gRPC ili poruke?**

| | REST/JSON | gRPC | Poruke (RabbitMQ, Service Bus) |
|---|---|---|---|
| Veza | sinhrona | sinhrona (i strimovi) | asinhrona |
| Ugovor | OpenAPI (opciono) | `.proto` (obavezan, generisan kod) | šema poruke |
| Pregledač | da | samo gRPC-Web ili transcoding | ne |
| Najbolje za | javni API, frontend | interni pozivi servis–servis, strimovi, više jezika | događaji, dugi poslovi, kad primalac sme da kasni ili ne radi |
| Kad primalac ne radi | greška odmah | greška odmah | poruka čeka u redu |

Pravilo na intervjuu: sinhrono kad pozivaocu odgovor treba **sada** (provera stanja pre porudžbine), asinhrono kad je dovoljno da se posao **desi** (pošalji mejl, ažuriraj izveštaj). Svaki sinhroni poziv između servisa je zavisnost dostupnosti: ako `Stanje` ne radi, ne radi ni `Porudžbine`.

**Otpornost poziva.**
- **Rok (deadline) uvek**, i prosleđivanje roka dalje: ako je klijent dao 2 s, servis ne sme da čeka 30 s na drugi servis.
- **Ponovni pokušaji** samo za prolazne greške (`Unavailable`), sa eksponencijalnim čekanjem i samo za idempotentne operacije (vodič pogl. 11). gRPC klijent ima ugrađenu `RetryPolicy` u `ServiceConfig`-u; za HTTP pozive se koristi `AddStandardResilienceHandler()` iz `Microsoft.Extensions.Http.Resilience` (Polly v8 ispod: retry, circuit breaker, timeout).
- **Circuit breaker**: posle niza grešaka prestaje da zove servis koji ne radi, da ga ne zatrpa i da pozivalac brzo dobije grešku.
- **Interceptori** (`Interceptor` klasa) su gRPC verzija middleware-a: logovanje, merenje, dodavanje tokena, na serveru i na klijentu.

**Verzionisanje.** Dodavanje polja i metoda je kompatibilno. Brisanje ili promena tipa polja nije: stari klijenti i dalje šalju stare brojeve. Zato `package zalihe.v1;`, a nekompatibilna izmena ide u `v2` uz period kada rade obe verzije.

## Lab

1. `dotnet new grpc -n Stanje`, zameni `greet.proto` ugovorom iz lekcije i implementiraj `Vrati` sa `NotFound` greškom.
2. Napravi konzolni klijent sa `Grpc.Net.ClientFactory`, `Google.Protobuf` i `Grpc.Tools` (`GrpcServices="Client"`) i pozovi `Vrati` za postojeću i nepostojeću šifru.
3. Implementiraj `PratiPromene` i pozovi ga sa rokom od 700 ms; proveri da klijent dobija `DeadlineExceeded`, a da server prekida petlju.
4. Dodaj JSON transcoding: anotaciju `google.api.http`, `AddJsonTranscoding()` i poseban port sa `Http1`. Pozovi `curl http://localhost:5145/v1/stanje/A-1`.
5. Podesi jedan port na `Http1AndHttp2` bez TLS-a, pozovi ga gRPC klijentom i pročitaj grešku i upozorenje Kestrel-a.
6. Dodaj novo polje u `StanjeOdgovor` samo na serveru i proveri da stari klijent i dalje radi.

**Gotovo je kad:** isti servis odgovara i gRPC klijentu i `curl`-u preko REST-a, a rok i `NotFound` stižu do klijenta kao odgovarajući `StatusCode`.

## Pitanja sa intervjua

**P: Kada gRPC, a kada REST?**
gRPC za interne pozive između servisa: strog ugovor sa generisanim kodom, binarne poruke, HTTP/2 i strimovi, više jezika. REST za javni API i pregledač, gde su važni jednostavnost, keširanje i alati. JSON transcoding dozvoljava oba nad istim servisom.

**P: Zašto je bitno da se brojevi polja u .proto fajlu ne menjaju?**
Žicom putuju brojevi, ne imena. Ako se broj promeni ili ponovo iskoristi za drugo polje, stari klijenti pogrešno čitaju podatke bez ikakve greške. Obrisana polja se označavaju sa `reserved`.

**P: Kako bi napravio da poziv jednog servisa ka drugom bude otporan?**
Rok na svakom pozivu i prosleđivanje roka dalje, ponovni pokušaj sa čekanjem samo za prolazne greške i idempotentne operacije, circuit breaker, a gde odgovor ne treba odmah, asinhrona poruka umesto sinhronog poziva.

**P: Može li React aplikacija da zove gRPC servis?**
Ne direktno, jer pregledač ne izlaže HTTP/2 okvire i trailer-e. Koristi se gRPC-Web (proxy ili `UseGrpcWeb` u ASP.NET Core-u) ili JSON transcoding, kojim isti servis dobija REST rute.

**P: Sinhrona ili asinhrona komunikacija za slanje potvrde porudžbine mejlom?**
Asinhrona: porudžbina se sačuva i objavi se događaj, a servis za mejlove ga obradi kad može. Korisnik ne čeka mejl server, a pad mejl servisa ne obara porudžbinu (uz outbox, dodatak C).

## Test

### 1. Šta putuje žicom za polje `int32 kolicina = 2;`?
- [ ] Ime polja `kolicina`
- [x] Broj polja 2 i vrednost
- [ ] JSON ključ i vrednost
- [ ] Ime tipa poruke
> Protobuf je binaran i koristi brojeve polja, pa se oni ne smeju menjati.

### 2. Klijent je dao rok od 700 ms za serverski strim. Šta se dešava kad istekne?
- [ ] Strim nastavlja dok server ne završi
- [ ] Server dobija HTTP 408
- [x] Klijent dobija `DeadlineExceeded`, a serveru se otkazuje `CancellationToken`
- [ ] Poziv se automatski ponavlja
> Rok važi za obe strane; server treba da prati `context.CancellationToken`.

### 3. Kestrel endpoint je `Http1AndHttp2` bez TLS-a. Šta se dešava sa gRPC pozivom?
- [ ] Radi normalno
- [ ] Automatski prelazi na gRPC-Web
- [x] Endpoint radi samo HTTP/1.1, pa gRPC poziv pada (`HTTP_1_1_REQUIRED`)
- [ ] Kestrel ne može da se pokrene
> Bez TLS-a nema ALPN pregovora; HTTP/2 je moguć samo na portu podešenom isključivo na `Http2`.

### 4. Kako pregledač može da koristi gRPC servis?
- [ ] Direktno, preko `fetch`-a
- [ ] Preko WebSocket-a bez izmena servisa
- [x] Preko gRPC-Web-a ili JSON transcoding-a
- [ ] Nikako
> Pregledač nema pristup HTTP/2 okvirima i trailer-ima koje gRPC koristi.

### 5. Za koju grešku ima smisla automatski ponovni pokušaj?
- [ ] `InvalidArgument`
- [ ] `PermissionDenied`
- [ ] `NotFound`
- [x] `Unavailable`
> Prolazna greška (servis se restartuje, mreža) može da uspe iz drugog pokušaja; ostale će uvek pasti isto.

## Izvori
- [Microsoft Learn: Overview for gRPC on .NET](https://learn.microsoft.com/en-us/aspnet/core/grpc/)
- [Microsoft Learn: gRPC services with ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/grpc/aspnetcore)
- [Microsoft Learn: gRPC JSON transcoding](https://learn.microsoft.com/en-us/aspnet/core/grpc/json-transcoding)
- [Microsoft Learn: gRPC-Web in ASP.NET Core](https://learn.microsoft.com/en-us/aspnet/core/grpc/grpcweb)
- [Microsoft Learn: Reliable gRPC services with deadlines and cancellation](https://learn.microsoft.com/en-us/aspnet/core/grpc/deadlines-cancellation)
- [Microsoft Learn: Transient fault handling with gRPC retries](https://learn.microsoft.com/en-us/aspnet/core/grpc/retries)
- [Microsoft Learn: Build resilient HTTP apps](https://learn.microsoft.com/en-us/dotnet/core/resilience/http-resilience)
- [Protocol Buffers: Updating a message type](https://protobuf.dev/programming-guides/proto3/#updating)
- [gRPC: Status codes](https://grpc.io/docs/guides/status-codes/)
=====
---
id: "B6"
region: "B"
level: "ARHITEKTURA I KVALITET"
title: "Sa .NET Framework-a na .NET"
subtitle: "šta se menja, šta ne postoji, postepen prelazak (strangler fig, YARP, System.Web adapteri)"
minutes: 60
---
# B6 Sa .NET Framework-a na .NET

**.NET Framework** (1.0–4.8.1) je stari .NET: radi samo na Windows-u, Microsoft ga i dalje održava, ali u njega više ne stižu nove mogućnosti. **.NET** (ranije .NET Core, danas .NET 8, 10, 11) je ono što si učio u vodiču. Mnoge firme, posebno banke, osiguranja i outsourcing, imaju velike aplikacije na Framework-u 4.x (ASP.NET MVC 5, Web API 2, WCF, Web Forms, EF6). Zato se na intervjuu često čuje: „Radio si samo sa novim .NET-om. Kako bi prebacio našu aplikaciju?” Ovo poglavlje daje mapu razlika i plan koji se može objasniti za pet minuta.

## Pojmovi

### Zašto se prelazi

- **Podrška:** .NET Framework 4.8.1 je poslednja verzija; prati životni vek Windows-a, ali nove mogućnosti ne dobija. Verzija 4.6.2 gubi podršku 12. 1. 2027, a 3.5 SP1 9. 1. 2029.
- **Linux i kontejneri:** Framework radi samo na Windows-u (IIS); .NET radi u Docker-u na Linux-u (vodič pogl. 35), što je jeftinije i jednostavnije za isporuku.
- **Brzina i mogućnosti:** Kestrel, `Span<T>`, novi GC, minimal API, nove verzije C#-a (C# 8+ zvanično radi samo na novom .NET-u).
- **Ljudi:** novi programeri uče novi .NET, a biblioteke postepeno odustaju od Framework-a.

### Šta odgovara čemu

| .NET Framework | .NET |
|---|---|
| `web.config` / `app.config`, `ConfigurationManager.AppSettings["X"]` | `appsettings.json`, promenljive okruženja, `IConfiguration`, `IOptions<T>` |
| `Global.asax` (`Application_Start`, `Application_BeginRequest`) | `Program.cs` i middleware |
| HTTP moduli i handleri (`IHttpModule`, `IHttpHandler`) | middleware (vodič pogl. 10) |
| `System.Web.HttpContext.Current` (statički) | `HttpContext` iz parametra, `IHttpContextAccessor` |
| ASP.NET MVC 5 i Web API 2 (dva odvojena okvira) | jedan ASP.NET Core: kontroleri i minimal API |
| Unity, Ninject, Autofac (DI kao dodatak) | ugrađen DI (vodič pogl. 9); Autofac i dalje radi |
| `packages.config`, stari `.csproj` sa svakim fajlom | `PackageReference` i SDK-style `.csproj` |
| Forms authentication, OWIN cookie | ASP.NET Core Identity i autentifikacija kolačićem |
| EF6 | EF6 radi i na .NET-u (6.3+), a cilj je EF Core |
| IIS (obavezan) | Kestrel, iza IIS-a, Nginx-a ili u kontejneru |

### Šta ne postoji u novom .NET-u

| Tehnologija | Zamena |
|---|---|
| **ASP.NET Web Forms** (`.aspx`, ViewState) | prepisivanje: Razor Pages, MVC ili Blazor (F3); nema automatskog prevoda |
| **WCF server** | gRPC (B5) ili REST; za postepen prelazak CoreWCF (open source, Microsoft ga podržava, verzija 1.9) |
| WCF klijent | postoji: paketi `System.ServiceModel.*` |
| Windows Workflow Foundation | CoreWF (zajednica) ili drugi workflow alati, npr. Elsa |
| .NET Remoting, AppDomain-i za izolaciju | gRPC ili REST; `AssemblyLoadContext`, posebni procesi |
| Code Access Security | granice procesa, kontejneri, prava operativnog sistema |
| `BinaryFormatter` | uklonjen u .NET 9 (baca `PlatformNotSupportedException`): System.Text.Json, MessagePack, protobuf |

WinForms i WPF **postoje** na novom .NET-u (samo na Windows-u), pa se desktop aplikacije uglavnom prebacuju lakše od web aplikacija.

## Dublje

**Plan prelaska, korak po korak.**
1. **Procena:** spisak projekata i zavisnosti (graf od biblioteka ka aplikacijama), NuGet paketi koji nemaju verziju za .NET, kod nad `System.Web`, WCF, `BinaryFormatter`, Windows API-jima (registri, COM). Pravi se lista blokatora, pre bilo kakve izmene.
2. **Testovi pre izmena:** karakterizacioni i integracioni testovi koji beleže sadašnje ponašanje (dodatak PRO, P1). Bez njih ne znaš da li je prelazak nešto pokvario.
3. **SDK-style projekti i `PackageReference`**, još uvek na `net48`: mala izmena bez promene ponašanja koja sve ostalo olakšava.
4. **Biblioteke prvo, odozdo naviše:** biblioteke bez zavisnosti ka `System.Web` dobijaju više ciljeva (`<TargetFrameworks>net48;net10.0</TargetFrameworks>`) ili `netstandard2.0`, pa ih koriste i stara i nova aplikacija. Razlike se rešavaju sa `#if NET48`.
5. **Aplikacija:** na mestu (manja aplikacija, jedan veliki korak) ili postepeno, pored stare (veća aplikacija, vidi strangler fig ispod).
6. **EF6 ostaje u prvom koraku** (EF 6.5 radi na .NET 10), a prelazak na EF Core je poseban projekat, jer se ponašanje upita i učitavanja razlikuje.
7. **Isporuka:** Kestrel iza IIS-a (ASP.NET Core Module) ili kontejner na Linux-u.

**Postepen prelazak: strangler fig.** Velika aplikacija se ne prepisuje odjednom („big bang” rewrite je najčešći razlog propalih projekata). Ispred stare aplikacije stoji nova ASP.NET Core aplikacija: rute koje su već prenete obrađuje sama, a sve ostalo prosleđuje staroj preko **YARP**-a (Microsoftov reverse proxy). Ruta po ruta prelazi u novi kod, dok stara aplikacija ne ostane prazna i ne ugasi se.

```csharp
var builder = WebApplication.CreateBuilder(args);
builder.Services.AddSystemWebAdapters();    // System.Web API nad ASP.NET Core-om
builder.Services.AddHttpForwarder();        // YARP
var app = builder.Build();
app.UseSystemWebAdapters();

app.MapGet("/api/proizvodi", () => "NOVI sistem: proizvodi");   // već preneto

// sve ostalo ide staroj aplikaciji, uvek kao poslednja ruta
app.MapForwarder("/{**catch-all}", "http://stari-sistem")
   .Add(b => ((RouteEndpointBuilder)b).Order = int.MaxValue);
app.Run();
```

Provereno lokalno: `GET /api/proizvodi` vraća „NOVI sistem”, a `GET /izvestaji/7` se prosleđuje i vraća „STARI sistem: izveštaj 7”.

**System.Web adapteri.** Paket `Microsoft.AspNetCore.SystemWebAdapters` daje deo starog `System.Web` API-ja (`HttpContext.Current`, `HttpRequest`, `HttpResponse`) nad ASP.NET Core-om. Zajednička biblioteka koja čita `HttpContext.Current.Request.Headers[...]` tako se kompajlira za `netstandard2.0` i radi i u staroj i u novoj aplikaciji bez prepisivanja; u lab-u je ista metoda u novoj aplikaciji vratila zaglavlje `Accept-Language`. Adapteri donose i **deljenje sesije i prijave** između stare i nove aplikacije (remote session, remote authentication), pa korisnik ne primeti na kojoj strani je ruta. Ovo je privremeni most: cilj je da se posle prelaska koristi pravi ASP.NET Core API.

**Alati.** .NET Upgrade Assistant je zvanično zastareo, a Microsoft upućuje na **GitHub Copilot app modernization**: agenta u Visual Studio 2026 (i 2022 od 17.14.16), VS Code-u i GitHub Copilot CLI-ju. On analizira projekte i zavisnosti, pravi plan i commit po koraku, pa se svaki korak može proveriti ili vratiti. Stariji alati su ugašeni: .NET Portability Analyzer (njegov servis više ne radi) i `try-convert` (repozitorijum arhiviran 2024). Alat ubrzava mehanički deo; odluke (šta se prepisuje, redosled, testovi) ostaju na timu.

**Zamke koje se otkriju tek u radu.**
- **Konfiguracija:** `ConfigurationManager` postoji kao paket, ali je cilj `IOptions<T>`; transformacije `web.Release.config` se zamenjuju sa `appsettings.{Environment}.json` i promenljivim okruženja.
- **Statičko stanje i `HttpContext.Current`:** kod koji iz dubine poziva statički kontekst teško se testira i ne radi u pozadinskim nitima; prelazak je prilika da se uvede DI.
- **Sinhroni I/O:** ASP.NET Core podrazumevano zabranjuje sinhrono čitanje tela zahteva (`AllowSynchronousIO = false`); stari kod koji radi `Request.InputStream.Read` mora da pređe na `async`.
- **Datum i kultura:** razlike u ICU globalizaciji na Linux-u u odnosu na NLS na Windows-u (formati datuma, poređenje stringova).
- **Windows zavisnosti:** registri, `System.Drawing` (na .NET 6+ samo Windows), COM i Crystal Reports zadržavaju aplikaciju na Windows-u čak i posle prelaska; paket `Microsoft.Windows.Compatibility` pomaže samo dok si na Windows-u.

## Lab

1. Napravi SDK-style biblioteku sa `<TargetFrameworks>net48;netstandard2.0;net10.0</TargetFrameworks>` (za `net48` na Mac-u ili Linux-u dodaj paket `Microsoft.NETFramework.ReferenceAssemblies`) i jednu metodu sa `#if NET48`. Proveri da `dotnet build` pravi sva tri DLL-a.
2. Napravi dve minimalne aplikacije: „Stari” (port 5201, dve rute) i „Novi” (port 5200) sa `AddHttpForwarder` i `MapForwarder` za sve ostalo. Prenesi jednu rutu u „Novi” i proveri sa `curl` da druga i dalje stiže iz „Starog”.
3. Dodaj `Microsoft.AspNetCore.SystemWebAdapters` u biblioteku sa metodom koja čita `HttpContext.Current` i pozovi je iz nove aplikacije.
4. U konzolnoj aplikaciji na .NET 10 pokušaj `BinaryFormatter.Serialize` i zapiši izuzetak, pa isti objekat serijalizuj sa `System.Text.Json`.
5. Uzmi jedan stari `web.config` (`appSettings`, `connectionStrings`) i prevedi ga u `appsettings.json` i klasu za `IOptions<T>`.
6. Napiši plan prelaska za izmišljenu aplikaciju (MVC 5 + WCF servis + EF6 + Web Forms admin) sa redosledom koraka i obrazloženjem.

**Gotovo je kad:** nova aplikacija služi prenetu rutu sama, a ostale prosleđuje staroj, i imaš pisani plan od 6–8 koraka koji možeš da ispričaš.

## Pitanja sa intervjua

**P: Kako bi prebacio veliku ASP.NET MVC 5 aplikaciju na .NET 10?**
Prvo procena zavisnosti i blokatora i testovi koji beleže ponašanje. Zatim SDK-style projekti, pa biblioteke na `netstandard2.0` ili više ciljeva. Aplikaciju bih prebacivao postepeno: nova ASP.NET Core aplikacija ispred stare, YARP prosleđuje sve što još nije preneto, a System.Web adapteri dele sesiju i prijavu. Ruta po ruta, sa isporukom posle svakog koraka. EF6 bih zadržao dok aplikacija ne pređe, pa EF Core kao poseban korak.

**P: Šta je strangler fig obrazac?**
Postepena zamena starog sistema: novi sistem se gradi oko starog i preuzima funkcije jednu po jednu, dok se stari ne ugasi. Svaki korak je mali i reverzibilan, a sistem sve vreme radi, umesto rizičnog prepisivanja odjednom.

**P: Imamo WCF servise. Šta s njima?**
Za klijente WCF postoji na .NET-u (`System.ServiceModel.*`). Server: za brz prelazak bez izmene ugovora CoreWCF, a dugoročno gRPC (za servis–servis) ili REST. Prelazak se radi tako da obe verzije rade paralelno dok svi klijenti ne pređu.

**P: Šta radiš sa Web Forms delom aplikacije?**
Nema automatskog prelaza, pa se prepisuje: Razor Pages ili MVC za klasične forme, Blazor ako tim želi komponente u C#-u. Prvo se izdvoji poslovna logika iz code-behind fajlova u biblioteke, jer nju možeš da preneseš i testiraš nezavisno od UI-ja.

**P: Kojim alatom bi počeo?**
GitHub Copilot app modernization u Visual Studio-u (zamenio je zastareli Upgrade Assistant) za analizu i mehaničke izmene, uz pregled svakog commit-a. Alat ne odlučuje o redosledu i rizicima: to ide iz procene zavisnosti i testova.

## Test

### 1. Šta je najbolja zamena za `ConfigurationManager.AppSettings["X"]` u ASP.NET Core-u?
- [ ] `Environment.GetEnvironmentVariable` svuda
- [ ] Statička klasa sa konstantama
- [x] `IConfiguration` i `IOptions<T>` iz `appsettings.json`
- [ ] `web.config` u korenu projekta
> Konfiguracija dolazi iz više izvora (JSON, promenljive okruženja, tajne) i ubacuje se kroz DI.

### 2. Šta se dešava pri pozivu `BinaryFormatter.Serialize` na .NET 9+?
- [ ] Radi normalno
- [ ] Prikazuje upozorenje i radi
- [x] Baca `PlatformNotSupportedException`
- [ ] Ne kompajlira se
> Implementacija je uklonjena iz bezbednosnih razloga; API postoji samo da bi kod mogao da se kompajlira.

### 3. Šta radi YARP u postepenom prelasku?
- [ ] Prevodi C# kod sa Framework-a na .NET
- [x] Prosleđuje zahteve koji još nisu preneti staroj aplikaciji
- [ ] Konvertuje `web.config` u JSON
- [ ] Pokreće .NET Framework na Linux-u
> Nova aplikacija obrađuje prenete rute, a ostalo prosleđuje, pa korisnik vidi jednu aplikaciju.

### 4. Koja tehnologija NE postoji na novom .NET-u?
- [ ] WPF
- [ ] WinForms
- [x] ASP.NET Web Forms
- [ ] WCF klijent
> WPF i WinForms rade na Windows-u, WCF klijent postoji kao paket; Web Forms se mora prepisati.

### 5. Biblioteka treba da radi i u staroj (`net48`) i u novoj (`net10.0`) aplikaciji tokom prelaska. Šta je rešenje?
- [ ] Dve kopije koda
- [x] Više ciljnih okvira (`<TargetFrameworks>`) ili `netstandard2.0`
- [ ] Prebaciti je tek posle aplikacije
- [ ] `BinaryFormatter` za deljenje
> Isti kod se gradi za oba okvira, a razlike se rešavaju sa `#if NET48`.

## Izvori
- [Microsoft Learn: Overview of porting from .NET Framework to .NET](https://learn.microsoft.com/en-us/dotnet/core/porting/)
- [Microsoft Learn: GitHub Copilot app modernization](https://learn.microsoft.com/en-us/dotnet/core/porting/github-copilot-app-modernization/overview)
- [Microsoft Learn: Incremental ASP.NET to ASP.NET Core migration](https://learn.microsoft.com/en-us/aspnet/core/migration/inc/overview)
- [Microsoft Learn: .NET Framework technologies unavailable on .NET](https://learn.microsoft.com/en-us/dotnet/core/porting/net-framework-tech-unavailable)
- [Microsoft Learn: BinaryFormatter removal in .NET 9](https://learn.microsoft.com/en-us/dotnet/core/compatibility/serialization/9.0/binaryformatter-removal)
- [.NET Framework Support Policy](https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-framework)
- [CoreWCF Support Policy](https://dotnet.microsoft.com/en-us/platform/support/policy/corewcf)
- [GitHub: dotnet/systemweb-adapters](https://github.com/dotnet/systemweb-adapters)
- [Martin Fowler: Strangler Fig Application](https://martinfowler.com/bliki/StranglerFigApplication.html)
