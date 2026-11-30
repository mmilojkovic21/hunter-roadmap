---
id: 32
subtitle: "fajl sistem, komande koje se stalno koriste, prava pristupa, procesi i signali, promenljive okruženja, bash skripta, SSH i cron"
minutes: 45
---
# 32 Linux i terminal

Gotovo svi serveri i kontejneri rade na Linuxu, a njima se upravlja iz terminala. macOS je srodan (Unix), pa većina komandi radi isto i lokalno. Na Windows-u isto važi u WSL-u.

## Pojmovi

### Fajl sistem

| Putanja | Šta je |
|---|---|
| `/` | koren svega (nema „C:” diska) |
| `/home/ana` ili `~` | lični folder korisnika |
| `/etc` | podešavanja sistema i servisa |
| `/var` | promenljivi podaci: logovi (`/var/log`), baze, keš |
| `/tmp` | privremeni fajlovi (sistem ih briše pri restartu ili posle nekog vremena) |
| `.` / `..` | trenutni / roditeljski folder |

Imena su osetljiva na velika i mala slova: `App.log` i `app.log` su dva fajla.

### Komande koje se stalno koriste

```bash
pwd; ls -la; cd /var/log              # gde sam, šta ima (i skriveno), idi
mkdir -p backup/2026; cp a b; mv a b  # napravi (sa roditeljima), kopiraj, premesti
rm -rf folder                         # obriši bez pitanja (oprezno: nema korpe)
cat fajl; less fajl; tail -f app.log  # prikaži; listaj; prati log uživo
grep -rn "ERROR" /var/log/app         # traži tekst rekurzivno, sa brojem reda
find . -name "*.dump" -mtime +30      # fajlovi starije od 30 dana
du -sh *; df -h; free -h              # veličina foldera, slobodan disk, memorija
ps aux; top; kill 1234                # procesi, opterećenje, ugasi proces
curl -i https://example.com/health    # HTTP zahtev iz terminala, sa zaglavljima
```

**Tokovi**: svaki proces ima ulaz (0, stdin), izlaz (1, stdout) i izlaz za greške (2, stderr).

```bash
cmd1 | cmd2          # izlaz prve je ulaz druge
cmd > out.txt        # izlaz u fajl (pregazi)
cmd >> out.txt       # dopiši na kraj
cmd > log.txt 2>&1   # i greške u isti fajl
```

### Prava pristupa

```
-rw-r----- 1 app app 2048 Oct 27 backup.dump
│└┬┘└┬┘└┬┘   └┬┘ └┬┘
│ │  │  │     │   └ grupa
│ │  │  │     └ vlasnik
│ │  │  └ ostali: ništa
│ │  └ grupa: čitanje
│ └ vlasnik: čitanje i pisanje
└ - fajl, d folder
```

```bash
chmod 600 backup.dump      # samo vlasnik čita i piše (r=4, w=2, x=1 → 4+2=6)
chmod 755 deploy.sh        # vlasnik sve (7), ostali čitaju i izvršavaju (5)
chown app:app /data/keys   # promeni vlasnika i grupu
sudo komanda               # izvrši kao root (administrator)
```

Princip najmanjih privilegija: aplikacija radi kao običan korisnik, ne kao root (i u kontejneru, pogl. 35), a fajlovi sa tajnama imaju prava 600.

### Procesi, signali, servisi

Proces je pokrenut program sa svojim ID-jem (PID). `kill PID` šalje **SIGTERM**: molbu da se proces uredno ugasi (zatvori veze, završi zahteve). `kill -9 PID` šalje **SIGKILL**, koji se ne može uhvatiti ni ignorisati: poslednje sredstvo. Ko zauzima port: `lsof -i :8080` ili `ss -ltnp`.

Server je proces koji ne prestaje, pa ga neko mora pokrenuti posle restarta: **systemd** (`systemctl status nginx`, `journalctl -u nginx`) ili Docker (`restart: unless-stopped`).

**Exit kod**: 0 je uspeh, sve ostalo greška. Skripte i CI odlučuju po njemu (`echo $?` pokaže kod poslednje komande).

### Promenljive okruženja

```bash
export DB_PASSWORD='...'       # postavi za ovaj shell i procese koje pokrene
echo "$DB_PASSWORD"            # čitanje
DOTNET_ENVIRONMENT=Production dotnet App.dll   # samo za jedan proces
```

Proces nasleđuje promenljive od onoga ko ga je pokrenuo. Tako se podešavanja i tajne daju aplikaciji bez fajlova u kodu; ASP.NET Core ih čita automatski, a `ConnectionStrings__Db` postaje `ConnectionStrings:Db` (pogl. 19).

### Shell skripta

```bash
#!/usr/bin/env bash
set -euo pipefail                      # prekini na grešci, na nedefinisanoj promenljivoj, na grešci u pipe-u
cd "$(dirname "$0")"                   # radi iz foldera skripte, odakle god je pozvana
stamp="$(date -u +%Y-%m-%dT%H%MZ)"     # izlaz komande u promenljivu
if [[ -n "${REMOTE:-}" ]]; then        # ako je promenljiva postavljena i nije prazna
  echo "Kopiram na $REMOTE"
fi
```

Bez `set -e` skripta nastavlja posle greške; bez `pipefail` se `false | true` smatra uspehom; bez `-u` greška u imenu promenljive postaje prazan string (`rm -rf "$DIR/"` sa praznim `DIR`). Promenljive uvek pod navodnicima: `"$fajl"`, jer ime sa razmakom inače postaje dva argumenta.

### SSH i cron

```bash
ssh-keygen -t ed25519                  # par ključeva: privatni ostaje kod tebe, javni ide na server
ssh-copy-id ana@203.0.113.10           # dodaj javni ključ u ~/.ssh/authorized_keys na serveru
ssh ana@203.0.113.10                   # prijava bez lozinke
scp backup.dump ana@203.0.113.10:/tmp/ # kopiranje preko SSH-a
crontab -e                             # zakazani poslovi
# min sat dan mesec dan-u-nedelji  komanda
  15  3   *   *     *              /opt/app/backup.sh   # svake noći u 03:15
```

Kad ključ radi, prijava lozinkom se gasi (`PasswordAuthentication no` u `sshd_config`), jer su lozinke meta automatskih napada. Cron pokreće posao sa minimalnim okruženjem (drugi `PATH`, bez tvojih promenljivih), pa skripta koristi pune putanje i piše izlaz u log.

## Dublje

**Uredno gašenje u kontejneru.** `docker stop` šalje SIGTERM procesu sa PID 1 i posle 10 s SIGKILL. ASP.NET Core na SIGTERM prestaje da prima nove zahteve i čeka da se tekući završe (`HostOptions.ShutdownTimeout`, podrazumevano 30 s). Ako je PID 1 shell skripta (`CMD ./start.sh` bez `exec`), signal ne stiže do aplikacije i ona umire nasilno posle 10 s. Zato `ENTRYPOINT ["dotnet", "App.dll"]` (exec oblik) ili `exec dotnet App.dll` u skripti.

**Gde gledati kad je server spor.** Redom: `top` ili `htop` (CPU, memorija, ko troši), `free -h` (da li se koristi swap), `df -h` (pun disk ruši baze i logove), `df -i` (ponestalo inode-a od mnogo malih fajlova), `journalctl` i `docker logs` (greške), pa metrike aplikacije i spori upiti u bazi (pogl. 39, 12). Pun disk je najčešći i najlakše se previdi.

**`rm -rf` i prazna promenljiva.** `rm -rf "$BUILD_DIR/"*` sa nepostavljenim `BUILD_DIR` postaje `rm -rf /*`. `set -u` ili `${BUILD_DIR:?nije postavljen}` prekidaju skriptu pre takve komande.

## Lab

1. Napravi folder sa tri `.log` fajla različite starosti (`touch -d '40 days ago' star.log`) i nađi one starije od 30 dana sa `find`.
2. Prebroji greške u logu: `grep -c ERROR app.log`, pa najčešće poruke: `grep ERROR app.log | sort | uniq -c | sort -rn | head`.
3. Napiši skriptu `backup.sh` sa `set -euo pipefail` koja pravi fajl sa vremenom u imenu i pravima 600; proveri `ls -l`. Dodaj `false | true` i vidi da skripta staje.
4. Pokreni `dotnet run` jedne aplikacije, nađi njen PID preko porta (`lsof -i :5000`) i ugasi je sa `kill`; u logu vidi uredno gašenje.
5. Napravi SSH ključ `ed25519` i (ako imaš server ili VM) prijavi se bez lozinke.
6. Napiši cron red za skriptu svakog dana u 03:15 i proveri ga na sajtu crontab.guru.

**Gotovo je kad:** bez traženja po internetu nalaziš fajl, tekst u logu, proces na portu i zauzet disk, a tvoja skripta staje na prvoj grešci.

## Pitanja sa intervjua

**P: Šta znače dozvole `rwxr-xr-x` (755)?**
Tri grupe po tri: vlasnik, grupa, ostali. r=4, w=2, x=1. 755 znači da vlasnik čita, piše i izvršava (7), a grupa i ostali čitaju i izvršavaju (5). Tipično za skripte i foldere; fajlovi sa tajnama dobijaju 600 (samo vlasnik).

**P: Kako nalaziš proces koji zauzima port i gasiš ga?**
`lsof -i :8080` ili `ss -ltnp | grep 8080` pokaže PID. `kill PID` šalje SIGTERM (molba da se ugasi uredno); ako ne posluša, `kill -9 PID` šalje SIGKILL koji se ne može ignorisati.

**P: Šta radi `2>&1`?**
Preusmerava standardni izlaz za greške (2) tamo gde ide standardni izlaz (1). `komanda > log.txt 2>&1` upisuje i normalan izlaz i greške u isti fajl.

**P: Kako bi našao zašto je server spor?**
top (CPU, memorija, ko troši), free -h (swap), df -h (pun disk), logovi (journalctl, docker logs, tail -f), pa metrike aplikacije i spori upiti u bazi. Pun disk je najčešći uzrok koji se previdi.

**P: Zašto SSH ključ, a ne lozinka?**
Privatni ključ ne napušta tvoj računar i ne može se pogoditi; server dobija samo javni ključ. Lozinke su meta automatskih napada, pa se posle podešavanja ključa prijava lozinkom gasi (PasswordAuthentication no).

**P: Šta radi set -euo pipefail u bash skripti?**
-e prekida skriptu na prvoj komandi koja padne, -u na upotrebi nedefinisane promenljive, a pipefail čini da pipe padne ako padne bilo koja komanda u njemu, ne samo poslednja.

## Test

### 1. Koje dozvole treba fajl `.env` sa lozinkama na serveru?
- [ ] 777
- [ ] 755
- [x] 600
- [ ] 644
> 600 znači da samo vlasnik čita i piše. 644 i 755 dozvoljavaju čitanje svima na sistemu.

### 2. Koja je razlika između `kill PID` i `kill -9 PID`?
- [ ] Nema razlike
- [x] Prvi šalje SIGTERM koji proces može uredno da obradi, drugi SIGKILL koji ga odmah ubija
- [ ] `-9` gasi 9 procesa
- [ ] Prvi radi samo za root-a
> SIGTERM daje procesu priliku da zatvori konekcije i sačuva stanje. SIGKILL je poslednje sredstvo.

### 3. Šta radi `cat app.log | grep ERROR | wc -l`?
- [ ] Briše redove sa ERROR
- [x] Broji redove u logu koji sadrže ERROR
- [ ] Ispisuje prvih 10 grešaka
- [ ] Pravi novi fajl sa greškama
> Pipe `|` šalje izlaz jedne komande na ulaz sledeće: cat ispiše fajl, grep zadrži redove sa ERROR, wc -l ih prebroji.

### 4. Kako pratiš log u realnom vremenu dok se upisuje?
- [ ] `cat app.log`
- [x] `tail -f app.log`
- [ ] `head app.log`
- [ ] `less -n app.log`
> tail -f ostaje otvoren i ispisuje nove redove kako stižu. Za Docker isto radi `docker logs -f`.

### 5. Šta znači `>` u odnosu na `>>` u komandi `echo tekst > fajl`?
- [x] `>` pregazi fajl, `>>` dopisuje na kraj
- [ ] `>>` pregazi fajl, `>` dopisuje
- [ ] Isto je
- [ ] `>` čita iz fajla
> Greškom upotrebljen `>` briše postojeći sadržaj, pa se za logove koristi `>>`.

## Izvori
- [GNU Bash Reference Manual: The Set Builtin](https://www.gnu.org/software/bash/manual/html_node/The-Set-Builtin.html)
- [chmod (Linux man-pages)](https://man7.org/linux/man-pages/man1/chmod.1.html)
- [signal(7): SIGTERM i SIGKILL](https://man7.org/linux/man-pages/man7/signal.7.html)
- [crontab(5)](https://man7.org/linux/man-pages/man5/crontab.5.html)
- [ssh-keygen (OpenBSD manual)](https://man.openbsd.org/ssh-keygen)
- [docker container stop](https://docs.docker.com/reference/cli/docker/container/stop/)
- [Generic Host: gašenje (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/extensions/generic-host)
=====
---
id: 33
subtitle: "IP i portovi, DNS zapisi i TTL, TCP i UDP, NAT i firewall, localhost u kontejneru, TLS 1.3 i sertifikati"
minutes: 45
---
# 33 Mreža

Web aplikacija je niz mrežnih poziva: browser traži ime, povezuje se na server, dogovara šifrovanje i šalje HTTP. Kad nešto „ne radi”, skoro uvek je problem u jednom od tih koraka, pa ih treba znati redom.

## Pojmovi

### Od laptopa do servera

```
laptop 192.168.1.20 ── ruter (NAT, javna IP 77.46.1.9) ── internet ── server 203.0.113.10
                                                                       firewall: otvoreni 22, 80, 443
DNS: example.com → 203.0.113.10                                        :22 SSH  :443 HTTPS
                                                                       :8080 app i :5432 baza nisu dostupni spolja
```

**IP adresa** označava računar, **port** program na njemu. **DNS** pretvara ime u IP. Ruter kod kuće (**NAT**) deli jednu javnu adresu na više uređaja. **Firewall** na serveru pušta samo portove koji treba da budu javni.

| Pojam | Značenje |
|---|---|
| IP adresa | IPv4 `203.0.113.10`, IPv6 `2001:db8::1`; privatne `10.*`, `172.16–31.*`, `192.168.*` se ne vide sa interneta |
| `localhost` / `127.0.0.1` | „ovaj računar”; u kontejneru znači sam kontejner, ne domaćina |
| port | 22 SSH, 80 HTTP, 443 HTTPS, 5432 PostgreSQL, 6379 Redis |
| TCP / UDP | pouzdana veza sa redosledom (HTTP/1.1 i 2, baze, SSH) / bez garancija, manje kašnjenja (DNS, video; HTTP/3 preko QUIC-a) |
| DNS zapisi | `A` ime → IPv4, `AAAA` → IPv6, `CNAME` ime → drugo ime, `MX` server za poštu, `TXT` provere (SPF, DKIM, potvrda domena) |
| TTL | koliko dugo se DNS odgovor kešira; zato promena DNS-a ne važi odmah |
| firewall | pravila koji portovi su otvoreni (`ufw allow 443/tcp`) |

### Na čemu aplikacija sluša

Aplikacija koja sluša na `127.0.0.1:8080` prima veze samo sa iste mašine; na `0.0.0.0:8080` sluša na svim mrežnim interfejsima. U Docker kontejneru mapiran port (`-p 8080:8080`) stiže na mrežni interfejs kontejnera, pa aplikacija mora da sluša na `0.0.0.0`. Zvanične .NET slike to već podešavaju (`ASPNETCORE_HTTP_PORTS=8080`, sluša na svim adresama).

U Docker Compose mreži servisi se zovu **po imenu**: API se na bazu povezuje sa `Host=db`, ne `localhost`. Do domaćina se iz kontejnera stiže preko `host.docker.internal` (Docker Desktop; na Linuxu uz `extra_hosts: host-gateway`).

### Alati

```bash
dig example.com A +short          # šta DNS kaže (ili nslookup)
dig example.com A                 # i TTL, i koji server je odgovorio
curl -v https://example.com       # DNS, TCP, TLS rukovanje i HTTP, korak po korak
nc -zv db.example.com 5432        # da li je port otvoren
ss -ltnp                          # na kojim portovima i adresama ovde nešto sluša
traceroute example.com            # kroz koje rutere ide put
```

### TLS 1.3 i HTTPS

1. Browser pošalje **ClientHello**: podržane šifre i svoj deo razmene ključeva (Diffie-Hellman, `key_share`).
2. Server odgovori svojim delom. Iz ta dva dela obe strane izračunaju isti **simetrični ključ**, a da on nikad ne putuje mrežom; sve dalje ide šifrovano (simetrično šifrovanje je mnogo brže od asimetričnog).
3. Server pošalje **sertifikat** (javni ključ + domen, potpisan od sertifikacionog tela, CA) i potpis rukovanja svojim privatnim ključem, čime dokazuje da je vlasnik sertifikata.
4. Browser proveri lanac potpisa do CA kome veruje, domen i rok važenja. Tek tada ide HTTP zahtev.

Rezultat: **poverljivost** (niko ne čita), **integritet** (niko ne menja), **autentičnost** (to je stvarno taj server). TLS 1.3 to radi za jedan povratni put mrežom (TLS 1.2 je trebalo dva).

**Let's Encrypt** izdaje besplatne sertifikate automatski (protokol ACME), uz dokaz da kontrolišeš domen (HTTP-01: fajl na `/.well-known/acme-challenge/`, ili DNS-01: TXT zapis). Sertifikati traju sve kraće: od 15. 3. 2026. najviše 200 dana, od 2027. 100, a od 2029. 47 dana (CA/Browser Forum); Let's Encrypt sa 90 prelazi na 64 dana (februar 2027.) i 45 dana (februar 2028.). Obnavljanje zato mora biti automatsko (Caddy, certbot, cert-manager).

## Dublje

**Šta se tačno dešava kad otvoriš sajt.** (1) Browser pita DNS resolver za ime (keš browsera, sistema, resolvera; TTL). (2) TCP rukovanje na 443 (SYN, SYN-ACK, ACK), ili QUIC preko UDP-a za HTTP/3. (3) TLS 1.3 rukovanje sa proverom sertifikata. (4) HTTP zahtev sa cookie-jem; odgovor, pa browser parsira HTML, traži CSS i JS (često iz keša, pogl. 29) i crta stranicu. Na svakom koraku može da pukne nešto drugo: DNS (`NXDOMAIN`), firewall (timeout), sertifikat (istekao, pogrešan domen), aplikacija (5xx).

**Timeout i odbijena veza nisu ista greška.** „Connection refused” znači da je računar dostupan, ali na tom portu niko ne sluša (aplikacija ne radi ili sluša na `127.0.0.1`). Timeout znači da paketi ne stižu ili odgovor ne dolazi: najčešće firewall ili pogrešna IP adresa. Ova razlika odmah sužava pretragu.

**HSTS.** Zaglavlje `Strict-Transport-Security` (u ASP.NET Core `UseHsts`) kaže browseru da domen ubuduće otvara samo preko HTTPS-a, pa napadač u istoj mreži ne može da ga vrati na HTTP pri prvom kliku na `http://` link.

## Lab

1. `dig` za svoj ili poznat domen: nađi `A`, `AAAA`, `MX` i TTL; ponovi i vidi kako TTL opada iz keša resolvera.
2. `curl -v https://letsencrypt.org` i pročitaj redom: IP, TCP, TLS verzija i šifra, sertifikat, HTTP odgovor.
3. `echo | openssl s_client -connect letsencrypt.org:443 -servername letsencrypt.org | openssl x509 -noout -dates -issuer` i izračunaj koliko dana sertifikat važi.
4. Pokreni ASP.NET Core aplikaciju u kontejneru tako da sluša na `127.0.0.1` i pokaži da mapiran port ne radi; ispravi na `0.0.0.0` (ili `ASPNETCORE_HTTP_PORTS`).
5. U `docker-compose.yml` ove aplikacije nađi kako API dolazi do baze (ime servisa) i zašto baza nema izložen port.
6. Na zatvorenom i na nepostojećem portu uporedi grešku `nc -zv`: „refused” ili timeout.

**Gotovo je kad:** umeš da ispričaš put od imena u browseru do odgovora servera, korak po korak, i za svaku tipičnu grešku znaš u kom koraku je nastala.

## Pitanja sa intervjua

**P: Koja je razlika između TCP-a i UDP-a?**
TCP uspostavlja vezu i garantuje da podaci stignu, bez gubitaka i po redu (ponovno slanje, potvrde); koriste ga HTTP, baze, SSH. UDP šalje pakete bez veze i garancija, ali brže i sa manje kašnjenja; koriste ga DNS, video pozivi, igre.

**P: Šta je razlika između `localhost` i `0.0.0.0` kad aplikacija sluša?**
Aplikacija na 127.0.0.1 (localhost) prima veze samo sa iste mašine. Na 0.0.0.0 sluša na svim mrežnim interfejsima, pa je dostupna i spolja. Zato aplikacija u Docker kontejneru mora da sluša na 0.0.0.0, inače je ne vidi ni mapirani port.

**P: Koji DNS zapisi su najčešći?**
A povezuje ime sa IPv4 adresom, AAAA sa IPv6, CNAME je alias na drugo ime, MX određuje server za poštu, TXT nosi tekst (provere domena, SPF). TTL određuje koliko dugo se odgovor kešira.

**P: Šta se dešava kad otvoriš sajt?**
DNS pretvori ime u IP, TCP veza na 443 (ili QUIC za HTTP/3), TLS 1.3 rukovanje (razmena ključeva, sertifikat, provera), HTTP zahtev, odgovor, pa browser parsira HTML, preuzme CSS i JS i nacrta stranicu.

**P: Zašto je localhost u kontejneru zamka?**
U kontejneru localhost je sam kontejner. Drugi servis u compose mreži se zove po imenu (Host=db), a domaćin preko host.docker.internal. Aplikacija u kontejneru mora da sluša na 0.0.0.0.

**P: Connection refused ili timeout?**
Refused: računar je dostupan, ali na portu niko ne sluša (aplikacija ne radi ili sluša samo na 127.0.0.1). Timeout: paketi ne stižu ili nema odgovora, najčešće firewall ili pogrešna adresa.

**P: Koliko traje TLS sertifikat danas?**
Od 15. 3. 2026. najviše 200 dana, od 2027. 100, od 2029. 47 dana (CA/Browser Forum). Let's Encrypt izdaje 90-dnevne i prelazi na 64 (2027.) pa 45 dana (2028.), pa obnavljanje mora biti automatsko.

## Test

### 1. Koji protokol garantuje da podaci stignu po redu i bez gubitka?
- [x] TCP
- [ ] UDP
- [ ] ICMP
- [ ] DNS
> TCP numeriše segmente, potvrđuje prijem i ponovo šalje izgubljene. UDP to ne radi.

### 2. API u kontejneru sluša na `127.0.0.1:8080`, port je mapiran (`-p 8080:8080`), ali spolja ne radi. Zašto?
- [ ] Docker ne podržava port 8080
- [x] Aplikacija prima veze samo iz samog kontejnera; treba da sluša na `0.0.0.0`
- [ ] Treba koristiti UDP
- [ ] Fali HTTPS
> Mapiran saobraćaj stiže na mrežni interfejs kontejnera, a ne na njegov loopback. ASP.NET Core u kontejneru zato sluša na `http://+:8080`.

### 3. Koji DNS zapis pravi alias `www.shop.rs` na `shop.rs`?
- [ ] A
- [ ] MX
- [x] CNAME
- [ ] TXT
> CNAME kaže „ovo ime je isto što i ono ime”. A zapis vodi direktno na IP adresu.

### 4. Zašto promena DNS zapisa ne važi svuda odmah?
- [ ] DNS se menja samo noću
- [x] Resolveri keširaju stare odgovore dok ne istekne TTL
- [ ] Treba restartovati server
- [ ] Pregledač ne podržava nove zapise
> Pre selidbe servera dobro je smanjiti TTL, da se promena brzo proširi.

### 5. Šta je NAT na kućnom ruteru?
- [ ] Šifrovanje saobraćaja
- [x] Više uređaja sa privatnim adresama izlazi na internet preko jedne javne IP adrese
- [ ] Brži DNS
- [ ] Zaštita od virusa
> Ruter prepisuje adrese i portove. Zato spolja ne možeš direktno do računara u kućnoj mreži bez prosleđivanja porta.

## Izvori
- [RFC 8446: TLS 1.3, pregled rukovanja](https://www.rfc-editor.org/rfc/rfc8446#section-2)
- [How HTTPS works / What happens when (MDN: How the web works)](https://developer.mozilla.org/en-US/docs/Learn_web_development/Getting_started/Web_standards/How_the_web_works)
- [Let's Encrypt: Certificate Lifetime Rationale and Plans](https://letsencrypt.org/docs/cert-lifetimes/)
- [Let's Encrypt: from 90 to 45 days](https://letsencrypt.org/2025/12/02/from-90-to-45)
- [CA/Browser Forum: Ballot SC-081v3](https://cabforum.org/2025/04/11/ballot-sc081v3-introduce-schedule-of-reducing-validity-and-data-reuse-periods/)
- [Let's Encrypt: Challenge Types](https://letsencrypt.org/docs/challenge-types/)
- [Docker: Networking in Compose](https://docs.docker.com/compose/how-tos/networking/)
- [.NET 8: podrazumevani port 8080 (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/compatibility/containers/8.0/aspnet-port)
- [Strict-Transport-Security (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security)
=====
---
id: 34
subtitle: "commit kao snimak, tri mesta izmena, grane, merge i rebase, revert i reset, konflikti, pull request, .gitignore i tajne"
minutes: 45
---
# 34 Git

Git je distribuirani sistem za verzionisanje: svaki commit je snimak celog projekta sa porukom, autorom i roditeljem, pa se istorija može čitati, porediti i vraćati. Svaki klon ima celu istoriju, pa se većina rada odvija lokalno, bez servera.

## Pojmovi

### Tri mesta i put izmene

```
radni folder ──add──▶ staging (index) ──commit──▶ lokalni repo ──push──▶ remote (GitHub)
     ▲                                                  │
     └──────────────────────── pull (fetch + merge/rebase) ◀──┘
```

```bash
git status; git diff                  # šta je izmenjeno (diff: još nije u staging-u)
git diff --staged                     # šta ide u sledeći commit
git add src/Book.cs                   # dodaj u staging (git add -p: deo po deo)
git commit -m "feat: late fee for loans"
git switch -c feature/reminders       # nova grana (stariji oblik: git checkout -b)
git log --oneline --graph             # istorija
git fetch; git pull --rebase; git push
git stash; git stash pop              # skloni izmene privremeno
git restore src/Book.cs               # odbaci izmene u fajlu (radni folder)
```

Commit se prepoznaje po hešu (`a1b2c3d`), izračunatom iz sadržaja, roditelja i metapodataka: isti commit ima isti heš na svakom klonu. **Grana** je samo pokazivač na commit koji se pomera sa svakim novim commit-om; **HEAD** pokazuje gde si sada.

### Merge i rebase

```
merge:   main ──A──B──────M        rebase:  main ──A──B
                \        /                             \
         feature C──D──┘                     feature    C'──D'   (novi heševi)
```

- **Merge** spaja grane i pravi merge commit; istorija ostaje kakva je bila.
- **Rebase** prepisuje tvoje commit-ove na vrh druge grane: istorija je linearna, ali commit-ovi dobijaju nove heševe. Zato se ne radi na granama koje su drugi već povukli.
- **Squash merge** (opcija u GitHub PR-u) spaja ceo PR u jedan commit na `main`-u.

### Poništavanje

| Komanda | Šta radi | Kad |
|---|---|---|
| `git revert abc123` | nov commit koji poništava stari | deljena grana: istorija se ne menja |
| `git reset --soft HEAD~1` | vrati granu, izmene ostaju u staging-u | popravka poslednjeg lokalnog commit-a |
| `git reset --hard HEAD~1` | vrati granu i obriši izmene | samo lokalno, pre push-a |
| `git commit --amend` | izmeni poslednji commit | samo pre push-a |
| `git reflog` | spisak gde je HEAD bio | „spasavanje” posle pogrešnog reset-a |

Revert merge commit-a traži roditelja koji ostaje: `git revert -m 1 <merge>`.

### Konflikti

Dve izmene istih linija. Git označi oba dela:

```
<<<<<<< HEAD                 ← tvoja verzija
var fee = days * 10;
=======                      ← razdvaja dve verzije
var fee = days * Rate;
>>>>>>> feature/rate         ← verzija koja stiže
```

Spoji ručno (često treba zadržati deo oba), obriši oznake, pokreni build i testove, `git add` i `git commit` (ili `git rebase --continue`).

### Rad u timu

Grana po zadatku → **pull request** sa opisom (šta, zašto, kako je testirano) → **pregled koda** → **CI** pokrene build i testove na PR-u (pogl. 38) → merge u `main` tek kad sve prođe. `main` je uvek spreman za isporuku, a zaštita grane (branch protection) zabranjuje direktan push i force push.

**Dobra poruka**: kratko šta i zašto, u imperativu. Česta konvencija je Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`), kao u ovom repou. Mali commit-ovi, jedna celina po commit-u.

### `.gitignore` i tajne

`.gitignore`: `bin/`, `obj/`, `node_modules/`, `.env`, `appsettings.*.local.json`. Važi samo za fajlove koji se još ne prate (za već praćen: `git rm --cached fajl`). **Tajna koja je jednom commitovana smatra se procurelom**: brisanje iz poslednjeg commit-a ne briše je iz istorije ni iz tuđih klonova, pa se ključ odmah menja. GitHub push protection i secret scanning odbijaju ili prijavljuju poznate formate tajni.

## Dublje

**Kako Git čuva podatke.** Četiri vrste objekata: *blob* (sadržaj fajla), *tree* (folder: imena i pokazivači na blob-ove i tree-jeve), *commit* (pokazivač na tree, roditelji, autor, poruka) i *tag*. Svaki je imenovan hešom svog sadržaja, pa nepromenjen fajl ne zauzima novo mesto, a izmena bilo čega u prošlosti menja heševe svih kasnijih commit-ova (zato rebase pravi „nove” commit-ove). Danas je heš SHA-1; Git 3.0 (najavljen, još nije izašao; poslednja verzija je 2.56) za nove repozitorijume prelazi na SHA-256 i podrazumevanu granu `main`.

**`git bisect`: koji commit je pokvario.** `git bisect start`, `git bisect bad` (sada ne radi), `git bisect good v1.4` (tada je radilo); Git binarnom pretragom predloži commit u sredini, ti kažeš good ili bad. Za 1000 commit-ova treba oko 10 koraka; `git bisect run dotnet test` to radi sam.

**`fetch` pa odluka.** `git pull` je `fetch` + `merge` (ili `rebase` uz `--rebase` ili `pull.rebase=true`). Kad nisi siguran šta stiže, prvo `git fetch` i `git log HEAD..origin/main`, pa tek onda spajanje. `git push --force-with-lease` je bezbednija verzija force push-a: odbija ako je na serveru nešto što još nisi video.

## Lab

1. U praznom folderu napravi repo, dva commit-a na `main`-u i granu sa jednim commit-om; nacrtaj istoriju sa `git log --oneline --graph --all`.
2. Uradi rebase grane na `main` i uporedi heš commit-a pre i posle.
3. Napravi konflikt (ista linija na dve grane), razreši ga i završi merge.
4. Merge-uj granu sa `--no-ff`, pa poništi taj merge sa `git revert -m 1 HEAD`; proveri sadržaj fajla.
5. Uradi `git reset --hard HEAD~1`, pa vrati izgubljeni commit preko `git reflog`.
6. Dodaj `.env` sa lažnom lozinkom, commit-uj ga, pa ga ukloni sa `git rm --cached` i `.gitignore`; pokaži da je lozinka i dalje u istoriji (`git log -p`).

**Gotovo je kad:** bez straha radiš rebase, revert i razrešavanje konflikta, znaš da vratiš „izgubljen” commit i objasniš zašto se commitovana tajna menja.

## Pitanja sa intervjua

**P: Koja je razlika između merge-a i rebase-a?**
Merge spaja grane i pravi merge commit; istorija ostaje kakva je bila, sa granama. Rebase premešta tvoje commit-ove na vrh druge grane, pa je istorija linearna, ali se commit-ovi prepisuju (novi heševi). Pravilo: ne rebase-uj grane koje su drugi već povukli.

**P: Kako poništavaš commit koji je već na deljenoj grani?**
`git revert <commit>` pravi novi commit koji poništava izmene; istorija se ne prepisuje, pa je bezbedno za deljene grane. `git reset` pomera granu unazad i menja istoriju; koristi se samo lokalno, pre push-a.

**P: Kako bi opisao dobar commit i pull request?**
Commit radi jednu logičku stvar i ima poruku koja kaže šta i zašto (npr. Conventional Commits: `fix: ...`). PR je mali, ima opis problema i rešenja, kako je testirano i šta reviewer treba da pogleda. Mali PR-ovi se brže i kvalitetnije pregledaju.

**P: fetch ili pull?**
fetch samo preuzme nove commit-ove sa remote-a i ne dira tvoju granu; pull je fetch + merge (ili rebase uz --rebase). Kad nisi siguran šta stiže: fetch, pa git log HEAD..origin/main, pa spajanje.

**P: Kako vraćaš commit izgubljen posle git reset --hard?**
git reflog pokaže gde je HEAD bio; nađeš heš i uradiš git reset --hard <heš> ili napraviš granu na njemu. Reflog je lokalan i čuva se oko 90 dana.

**P: Kako nalaziš commit koji je uveo grešku?**
git bisect: označiš jedan dobar i jedan loš commit, Git binarnom pretragom predlaže commit-ove u sredini. Za 1000 commit-ova oko 10 koraka; git bisect run <test> to radi automatski.

## Test

### 1. Kako bezbedno poništiti commit koji je već push-ovan na main?
- [ ] `git reset --hard HEAD~1` pa `git push --force`
- [x] `git revert <commit>` pa push
- [ ] Obrisati granu main
- [ ] `git checkout <commit>`
> revert dodaje novi commit i ne menja tuđu istoriju. Force push na deljenu granu briše posao drugih.

### 2. Šta je glavna razlika između merge-a i rebase-a?
- [ ] Rebase briše izmene
- [x] Rebase prepisuje commit-ove na vrh druge grane i daje linearnu istoriju, merge čuva istoriju i dodaje merge commit
- [ ] Merge radi samo lokalno
- [ ] Nema razlike
> Oba spajaju izmene. Razlika je u obliku istorije i u tome da rebase menja heševe commit-ova.

### 3. Dodao si `appsettings.Secret.json` u .gitignore, ali Git ga i dalje prati. Zašto?
- [ ] .gitignore radi samo za foldere
- [x] Fajl je već commit-ovan; .gitignore važi samo za fajlove koji se još ne prate
- [ ] Treba restartovati Git
- [ ] Ime fajla ima tačku
> Treba `git rm --cached fajl` i commit. Ako je u fajlu bila tajna, ona je već u istoriji: promeni je.

### 4. Šta radi `git cherry-pick <commit>`?
- [ ] Briše commit
- [x] Primenjuje izmene tog jednog commit-a na trenutnu granu
- [ ] Bira najbolju granu
- [ ] Spaja sve grane
> Koristi se npr. da se jedna ispravka prenese na granu izdanja bez ostalih izmena.

### 5. Šta znači „detached HEAD”?
- [ ] Repozitorijum je oštećen
- [x] Nalaziš se na konkretnom commit-u, a ne na grani, pa novi commit-ovi ne pripadaju nijednoj grani
- [ ] Glavna grana je obrisana
- [ ] Nema interneta
> Ako tu nešto commit-uješ, napravi granu (`git switch -c nova`) da se commit-ovi ne izgube.

## Izvori
- [Pro Git (knjiga, git-scm.com)](https://git-scm.com/book/en/v2)
- [Pro Git: Rebasing i opasnosti](https://git-scm.com/book/en/v2/Git-Branching-Rebasing)
- [Pro Git: Git Objects](https://git-scm.com/book/en/v2/Git-Internals-Git-Objects)
- [git revert](https://git-scm.com/docs/git-revert)
- [git reflog](https://git-scm.com/docs/git-reflog)
- [git bisect](https://git-scm.com/docs/git-bisect)
- [Git: BreakingChanges (Git 3.0)](https://git-scm.com/docs/BreakingChanges)
- [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)
- [GitHub: Push protection](https://docs.github.com/en/code-security/secret-scanning/introduction/about-push-protection)
=====
---
id: 35
subtitle: "image i kontejner, Dockerfile u dve faze, slojevi i keš, korisnik bez root prava, volumeni, osnovne komande"
minutes: 45
---
# 35 Docker

Kontejner pakuje aplikaciju zajedno sa svim što joj treba (runtime, biblioteke, podešavanja), pa radi isto na laptopu, u CI-ju i na serveru. „Kod mene radi” prestaje da bude izgovor: isti image ide u svako okruženje.

## Pojmovi

### Osnovni pojmovi

| Pojam | Šta je | Analogija |
|---|---|---|
| Image | nepromenljiv šablon u slojevima | klasa |
| Container | pokrenuta instanca image-a, izolovan proces sa svojim slojem za pisanje | objekat |
| Dockerfile | recept za pravljenje image-a | build skripta |
| Volume | trajni podaci van kontejnera | spoljni disk |
| Registry | skladište image-a (Docker Hub, GHCR, Azure Container Registry) | NuGet / npm za image-e |

Kontejner **nije virtuelna mašina**: deli kernel domaćina, a izolovan je mehanizmima Linuxa (namespaces: svoj pogled na procese, mrežu i fajlove; cgroups: ograničenje CPU-a i memorije). Zato kreće za sekundu i troši malo memorije. Na macOS-u i Windows-u Docker Desktop zato pokreće jednu malu Linux VM u kojoj rade svi kontejneri.

### Dockerfile u dve faze

```dockerfile
# Faza 1: build (SDK je velik i ne ide u produkciju)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
# Prvo samo projekat, pa restore: taj sloj se kešira dok se .csproj ne promeni
COPY Biblioteka.Api/Biblioteka.Api.csproj Biblioteka.Api/
RUN dotnet restore Biblioteka.Api/Biblioteka.Api.csproj
COPY . .
RUN dotnet publish Biblioteka.Api -c Release -o /app --no-restore

# Faza 2: runtime (mali image, samo ono što treba za pokretanje)
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
# Ne root: korisnik "app" (UID u promenljivoj APP_UID) postoji u .NET slikama od verzije 8
USER $APP_UID
EXPOSE 8080
ENTRYPOINT ["dotnet", "Biblioteka.Api.dll"]
```

**Komentar ide samo u poseban red.** `#` je komentar jedino na početku reda; u nastavku naredbe je običan argument. `COPY a.csproj dir/  # komentar` zato traži fajlove `#` i `komentar` i build pada (`"/komentar": not found`). Kod `RUN` „radi” samo zato što komentar ukloni shell.

- **Slojevi i keš:** svaka naredba pravi sloj; ako se ulaz nije promenio, sloj se uzima iz keša. Zato se prvo kopiraju fajlovi sa zavisnostima (`.csproj`, `package.json`), pa tek onda kod: izmena `.cs` fajla ne ponavlja `restore`.
- **Multi-stage build:** SDK i izvorni kod ostaju u prvoj fazi. Za malu aplikaciju: SDK image ~1,35 GB, `aspnet:10.0` ~370 MB, „chiseled” varijanta ~185 MB.
- **`.dockerignore`:** `bin/`, `obj/`, `node_modules/`, `.git`, `.env` ne idu u build kontekst (brži build i nema tajni u image-u).
- **`ENTRYPOINT` i `CMD`:** program koji se pokreće i podrazumevani argumenti (lako se zamene pri `docker run`). Uvek exec oblik (`["dotnet", "App.dll"]`), da aplikacija bude PID 1 i dobije SIGTERM (pogl. 32).
- **`EXPOSE`:** samo dokumentuje port. Dostupan sa domaćina postaje tek uz `-p` ili `ports:`. .NET image-i od verzije 8 slušaju na **8080** (`ASPNETCORE_HTTP_PORTS=8080`), ne na 80.
- **Korisnik:** `USER $APP_UID` pokreće aplikaciju kao `app` (UID 1654). Ako napadač preuzme proces, nije root u kontejneru.

### Komande

```bash
docker build -t biblioteka:1.0 .                     # napravi image
docker run -d -p 8080:8080 --name api biblioteka:1.0 # pokreni; -p domaćin:kontejner
docker ps; docker ps -a                              # koji rade; i ugašeni, sa izlaznim kodom
docker logs -f api                                   # logovi (stdout i stderr aplikacije)
docker exec -it api bash                             # uđi u kontejner (chiseled image nema shell)
docker stop api; docker rm api                       # uredno ugasi (SIGTERM), obriši
docker image ls; docker image prune                  # image-i; obriši neiskorišćene
```

### Podaci: volumeni

Sloj za pisanje pripada kontejneru i nestaje sa `docker rm`. Sve što mora da preživi (baza, upload-ovani fajlovi) ide na **volumen** (`-v pgdata:/var/lib/postgresql`) ili na spoljni servis. Zato je kontejner aplikacije „za bacanje”: novi image, novi kontejner, isti podaci.

## Dublje

**Chiseled image-i.** Microsoft objavljuje i „chiseled” varijante (`aspnet:10.0-noble-chiseled`): Ubuntu bez shell-a, menadžera paketa i alata, a podrazumevano radi kao korisnik bez root prava. Image je oko dva puta manji, a napadač nema `bash` ni `apt` ako uđe u kontejner. Cena: nema `docker exec ... bash` za dijagnostiku, a healthcheck ne može da koristi `curl` (nema ga ni u običnom .NET image-u; zato se zdravlje proverava spolja ili malim programom).

**Image bez Dockerfile-a.** .NET SDK sam pravi image: `dotnet publish -t:PublishContainer` (ime, tag i bazni image se podešavaju u `.csproj`). Za standardnu ASP.NET Core aplikaciju to je dovoljno; Dockerfile treba kad build ima dodatne korake (npr. frontend u istom image-u).

**Tag nije verzija.** `postgres:18` i `aspnet:10.0` se pomeraju sa svakom ispravkom (novi image pod istim tagom). To je dobro za bezbednosne zakrpe, ali build nije potpuno ponovljiv. Za potpunu ponovljivost se navodi digest (`image@sha256:...`), a alat (Dependabot, Renovate) ga ažurira. `latest` se ne koristi u produkciji.

**Bezbednost image-a.** Bez tajni u image-u (svaki sloj se može pročitati, i obrisan fajl ostaje u ranijem sloju; tajne idu kroz promenljive okruženja ili `--secret` pri build-u), korisnik bez root prava, što manji bazni image, redovno skeniranje ranjivosti (Docker Scout, Trivy) i ponovni build kad izađe nova zakrpa baznog image-a.

## Lab

1. Napravi `dotnet new web`, dodaj Dockerfile iz lekcije i `.dockerignore`; `docker build` i `docker run -p 8080:8080`, pa otvori `http://localhost:8080`.
2. Namerno dodaj komentar u red sa `COPY` i pročitaj grešku; vrati komentar u poseban red.
3. Izmeni `Program.cs` i ponovi build: u izlazu nađi `CACHED` kod `dotnet restore`. Zatim izmeni `.csproj` i vidi da se restore ponavlja.
4. Uporedi veličine: `docker image ls` za `sdk:10.0`, `aspnet:10.0` i svoj image; napravi i varijantu sa `aspnet:10.0-noble-chiseled`.
5. U kontejneru proveri korisnika (`docker exec api id`), pa ugasi kontejner sa `docker stop` i u `docker logs` nađi „Application is shutting down”.
6. Pokreni aplikaciju koja odmah pada (npr. pogrešan `ENTRYPOINT`) i nađi uzrok preko `docker ps -a` i `docker logs`.

**Gotovo je kad:** sam napišeš Dockerfile u dve faze, objasniš svaki red i keš slojeva, a kontejner radi kao korisnik bez root prava i uredno se gasi.

## Pitanja sa intervjua

**P: Koja je razlika između image-a i kontejnera?**
Image je nepromenljiv šablon: slojevi sa fajlovima i podešavanjima pokretanja. Kontejner je pokrenuta instanca image-a sa sopstvenim slojem za pisanje. Iz jednog image-a možeš pokrenuti više kontejnera; brisanjem kontejnera nestaje sve što je upisano u njega, osim u volumenima.

**P: Zašto je bitan redosled naredbi u Dockerfile-u?**
Svaka naredba pravi sloj, a Docker kešira slojeve dok se ulaz ne promeni. Zato se prvo kopiraju fajlovi zavisnosti (.csproj, package.json) i radi restore, pa tek onda ostatak koda. Izmena koda tada ne pokreće ponovno preuzimanje paketa.

**P: Šta je multi-stage build?**
Dockerfile sa više FROM faza: u prvoj, sa SDK-om, gradiš aplikaciju; u poslednjoj, sa malim runtime image-om, kopiraš samo rezultat. Finalni image je manji, brže se preuzima i nema alata za build (manja površina napada).

**P: Koja je razlika između Docker kontejnera i virtuelne mašine?**
Kontejner deli kernel domaćina i izolovan je mehanizmima Linuxa (namespaces, cgroups), pa kreće za sekundu i troši malo memorije. VM ima ceo svoj operativni sistem i jaču izolaciju, ali je teža i sporija. Na macOS-u i Windows-u Docker Desktop pokreće jednu Linux VM u kojoj rade kontejneri.

**P: Zašto u Dockerfile-u za .NET piše `USER $APP_UID`?**
Običan `aspnet` image podrazumevano radi kao root. .NET image-i od verzije 8 imaju korisnika `app` (UID 1654 u promenljivoj `APP_UID`), pa `USER $APP_UID` pokreće aplikaciju bez root prava: ako napadač preuzme proces, nije root u kontejneru. Chiseled image-i već podrazumevano rade kao taj korisnik.

**P: Može li komentar da stoji na kraju reda u Dockerfile-u?**
Ne. `#` je komentar samo na početku reda; u nastavku naredbe je argument. `COPY app.csproj src/  # komentar` traži fajl `komentar` i build pada. Kod `RUN` izgleda kao da radi samo zato što komentar ukloni shell.

**P: Šta su chiseled image-i i kada ih koristiti?**
Ubuntu image-i bez shell-a, menadžera paketa i alata, koji podrazumevano rade bez root prava. Oko dva puta su manji i imaju manju površinu za napad. Cena: nema `docker exec ... bash` ni `curl` za healthcheck. Dobri su za produkciju kad dijagnostika ide kroz logove i metrike.

## Test

### 1. Šta se dešava sa podacima upisanim u kontejner kad ga obrišeš (`docker rm`)?
- [ ] Ostaju u image-u
- [x] Nestaju, osim onoga što je bilo u volumenu
- [ ] Automatski se čuvaju u backup
- [ ] Prelaze u sledeći kontejner
> Sloj za pisanje pripada kontejneru. Baza zato uvek ide na volumen.

### 2. Koji redosled u Dockerfile-u bolje koristi keš?
- [ ] `COPY . .` pa `RUN dotnet restore`
- [x] `COPY *.csproj .` pa `RUN dotnet restore`, pa `COPY . .`
- [ ] Redosled ne utiče na keš
- [ ] `RUN dotnet restore` pre bilo kog COPY
> Restore se ponavlja samo kad se promeni .csproj. Izmena .cs fajla ruši keš tek od drugog COPY-ja.

### 3. Šta radi `EXPOSE 8080` u Dockerfile-u?
- [ ] Objavljuje port na računaru domaćinu
- [x] Samo dokumentuje da kontejner sluša na 8080; objavljivanje radi `-p` ili `ports:`
- [ ] Otvara port u firewall-u
- [ ] Menja port aplikacije
> EXPOSE je metapodatak. Bez `-p 8080:8080` port nije dostupan sa domaćina.

### 4. Zašto finalni image za .NET aplikaciju ne sadrži SDK?
- [ ] SDK ne radi u Linuxu
- [x] Manji je, brže se preuzima i nema alata koje napadač može da iskoristi
- [ ] SDK je plaćen
- [ ] Runtime image ne može da pokrene .dll
> SDK treba samo za build. Multi-stage build kopira objavljenu aplikaciju u aspnet image.

### 5. Kako proveriš šta radi kontejner koji se stalno ruši?
- [ ] `docker build`
- [x] `docker logs <kontejner>` (i `docker ps -a` za izlazni kod)
- [ ] `docker rmi`
- [ ] `docker push`
> Logovi pokazuju izuzetak pri startu. `docker ps -a` pokazuje i ugašene kontejnere sa izlaznim kodom.

## Izvori
- [Dockerfile reference (Docker Docs)](https://docs.docker.com/reference/dockerfile/)
- [Multi-stage builds (Docker Docs)](https://docs.docker.com/build/building/multi-stage/)
- [Containerize a .NET app (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/docker/build-container)
- [Containerize a .NET app with dotnet publish (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/containers/sdk-publish)
- [Ubuntu chiseled images (dotnet-docker)](https://github.com/dotnet/dotnet-docker/blob/main/documentation/ubuntu-chiseled.md)
- [Docker Security Cheat Sheet (OWASP)](https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html)
=====
---
id: 36
subtitle: "servisi, mreža po imenu, depends_on i healthcheck, volumeni i bind mount, .env, ports, više compose fajlova"
minutes: 40
---
# 36 Docker Compose

Compose opisuje više kontejnera koji rade zajedno (aplikacija, baza, proxy) u jednom YAML fajlu i pokreće ih jednom komandom. Ceo sistem se tako podiže isto na svakom računaru: `docker compose up`.

## Pojmovi

### Fajl

```yaml
# docker-compose.yml (ili compose.yaml)
services:
  api:
    build: .
    environment:
      ConnectionStrings__Default: Host=db;Database=lib;Username=lib;Password=${DB_PASSWORD:?}
    depends_on:
      db: { condition: service_healthy }
    restart: unless-stopped
  db:
    image: postgres:19
    environment:
      POSTGRES_USER: lib
      POSTGRES_DB: lib
      POSTGRES_PASSWORD: ${DB_PASSWORD:?}
    volumes: [db-data:/var/lib/postgresql]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U lib -d lib"]
      interval: 5s
volumes:
  db-data:
```

- **Mreža:** Compose pravi mrežu za projekat, a servisi se vide **po imenu** (ugrađen DNS): API se povezuje sa `Host=db`. `localhost` u kontejneru API-ja je sam taj kontejner.
- **Baza pravi korisnika iz promenljivih.** Postgres image pri prvom pokretanju napravi `POSTGRES_USER` i `POSTGRES_DB` (podrazumevano oba `postgres`). Bez njih connection string sa `Username=lib` pada sa „password authentication failed for user lib”. Promenljive deluju samo na **prazan** volumen: kasnija izmena lozinke ne menja postojeću bazu.
- **`depends_on`:** sam (`depends_on: [db]`) čeka samo da se kontejner baze **pokrene**. Uz `condition: service_healthy` čeka healthcheck. Aplikacija ipak treba da ponovi pokušaj (EF Core: `EnableRetryOnFailure`), jer baza može da padne i kasnije.
- **Healthcheck:** Docker periodično pokreće komandu; `pg_isready` proverava samo da server prima veze, ne lozinku ni postojanje korisnika.
- **`ports` i `expose`:** `ports: ["5433:5432"]` otvara port na domaćinu. Servisi u istoj mreži dostupni su jedni drugima na svim portovima i bez toga; `expose` je samo dokumentacija. Baza u produkciji nema `ports`. Kad treba lokalno, samo na loopback: `"127.0.0.1:5433:5432"`.
- **Volumen i bind mount:** imenovanim volumenom upravlja Docker (podaci baze). Bind mount je folder domaćina (`./Caddyfile:/etc/caddy/Caddyfile:ro`, za konfiguraciju i kod u razvoju).
- **`.env`:** Compose sam čita `.env` pored fajla i zamenjuje `${DB_PASSWORD}`. `${DB_PASSWORD:?}` obori pokretanje ako vrednost nedostaje (`required variable DB_PASSWORD is missing a value`). `.env` je u `.gitignore`; u repozitorijum ide `.env.example`.
- **Profili:** servis sa `profiles: [test]` pokreće se samo uz `--profile test`.

### Komande

```bash
docker compose up -d --build --wait   # napravi, pokreni u pozadini, čekaj da sve bude zdravo
docker compose ps                     # stanje i zdravlje servisa
docker compose logs -f api            # logovi jednog servisa
docker compose exec db psql -U lib    # komanda u servisu koji radi
docker compose down                   # ugasi i obriši kontejnere i mrežu; volumeni ostaju
docker compose down -v                # isto, ali briše i imenovane volumene (podaci baze nestaju!)
docker compose config                 # konačni fajl posle spajanja i zamene promenljivih
```

### Više fajlova za više okruženja

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d db
```

Fajlovi se spajaju redom kojim su navedeni: kasniji dopunjava ili menja raniji (skalarne vrednosti se zamenjuju, `ports` i `volumes` se spajaju). Kad treba zameniti listu, ne dopuniti je, koristi se `!override` (`ports: !override ["127.0.0.1:8099:80"]`), a `!reset` briše vrednost. Ova aplikacija tako ima osnovni fajl bez porta baze, dev dodatak sa portom 5433 i E2E dodatak sa drugim portom za web.

## Dublje

**Postgres 18+ i putanja volumena.** Od verzije 18 zvanični image čuva podatke u `/var/lib/postgresql/<verzija>/docker` (za 19: `/var/lib/postgresql/19/docker`), a volumen se montira na `/var/lib/postgresql`. Stara putanja `/var/lib/postgresql/data` na 18+ obara kontejner sa porukom o novom rasporedu. Razlog: sledeća glavna verzija može da se doda u isti volumen i nadogradi sa `pg_upgrade --link`. Promena glavne verzije baze nikad nije samo promena taga: podaci se prebacuju (`pg_dump`/`pg_restore` ili `pg_upgrade`).

**Compose ili Kubernetes.** Compose je za jedan server: jednostavan, čitljiv, dovoljan za mnogo aplikacija. Kubernetes je za mnogo servera: raspoređivanje, skaliranje, samoizlečenje, rolling deploy, ali uz mnogo više složenosti (poglavlje C6 u aplikaciji). Prvi deploy portfolio projekta skoro uvek je Compose na jednom VPS-u.

**Migracije baze pri pokretanju.** Ako više instanci API-ja krene istovremeno, sve pokušaju `Migrate()`. Za jednu instancu (kao ova aplikacija) to je u redu; za više se migracije izdvajaju u poseban korak (CI, init kontejner ili `efbundle`), pogl. 12.

## Lab

1. Napiši compose sa API-jem i Postgres-om iz lekcije; pokreni bez `.env` i pročitaj grešku, pa dodaj `.env` sa lozinkom.
2. Obriši `POSTGRES_USER` i `POSTGRES_DB` (uz `down -v`) i nađi grešku prijave u logu API-ja; vrati ih.
3. `docker compose up -d --wait`, pa `docker compose ps`: nađi stanje `healthy`.
4. Iz API kontejnera pozovi bazu po imenu `db`, pa pokušaj sa `localhost` i objasni razliku.
5. `down` pa `up`: podaci ostaju. `down -v` pa `up`: baza je prazna.
6. Napravi `docker-compose.dev.yml` koji otvara bazu na `127.0.0.1:5433` i proveri spojen rezultat sa `docker compose -f ... -f ... config`.

**Gotovo je kad:** ceo sistem podižeš jednom komandom, API čeka zdravu bazu, podaci preživljavaju restart, a lozinka nije u Git-u.

## Pitanja sa intervjua

**P: Kako se servisi u Docker Compose-u međusobno pronalaze?**
Compose pravi mrežu za projekat, a svaki servis je dostupan drugima po imenu servisa preko ugrađenog DNS-a. API se povezuje na bazu sa `Host=db`, ne sa localhost: localhost u kontejneru je sam taj kontejner.

**P: Da li `depends_on` čeka da baza bude spremna?**
Samo `depends_on: [db]` čeka da kontejner baze bude POKRENUT, ne da prima veze. Za spremnost treba healthcheck na bazi i `depends_on: db: condition: service_healthy`, a aplikacija i dalje treba da ponovi pokušaj povezivanja.

**P: Koja je razlika između imenovanog volumena i bind mount-a?**
Imenovani volumen (`pgdata:/var/lib/postgresql/data`) je prostor kojim upravlja Docker, dobar za podatke baze. Bind mount (`./packs:/packs`) mapira folder sa domaćina, dobar za konfiguraciju i kod u razvoju; vidiš i menjaš fajlove direktno.

**P: Zašto aplikacija ne može da se prijavi na Postgres iz Compose-a iako je lozinka tačna?**
Najčešće zato što baza nema tog korisnika: image pravi `POSTGRES_USER` i `POSTGRES_DB` (podrazumevano `postgres`) samo pri prvom pokretanju, na praznom volumenu. Ako su promenljive dodate ili izmenjene kasnije, postojeća baza se ne menja; treba ih podesiti od početka ili obrisati volumen (`down -v`, gube se podaci).

**P: Čemu služi `${DB_PASSWORD:?}` u compose fajlu?**
Vrednost dolazi iz okruženja ili iz `.env` fajla pored compose fajla, a `:?` obori pokretanje sa porukom ako je nema. Bez toga bi baza krenula sa praznom lozinkom ili bi greška izašla tek u aplikaciji.

**P: Kako se spajaju dva compose fajla zadata sa `-f`?**
Redom kojim su navedeni: kasniji menja skalarne vrednosti, a liste kao `ports` i `volumes` dopunjuje. Kad listu treba zameniti, koristi se `!override`, a `!reset` briše vrednost. `docker compose config` pokazuje konačan rezultat.

## Test

### 1. Kako API u Compose-u adresira bazu iz servisa `db`?
- [ ] `localhost:5432`
- [x] `db:5432`
- [ ] IP adresa domaćina
- [ ] `127.0.0.1:5432`
> Ime servisa je DNS ime u mreži projekta. localhost u API kontejneru je sam API kontejner.

### 2. Šta garantuje `depends_on: [db]` bez uslova?
- [ ] Da baza prima veze
- [x] Samo da se kontejner baze pokrene pre API-ja
- [ ] Da su migracije primenjene
- [ ] Ništa
> Za stvarnu spremnost treba healthcheck i `condition: service_healthy`, plus ponovni pokušaj u aplikaciji.

### 3. Šta radi `docker compose down -v`?
- [ ] Gasi kontejnere, podaci ostaju
- [x] Gasi i briše kontejnere, mreže i imenovane volumene, pa se podaci baze brišu
- [ ] Samo restartuje servise
- [ ] Ažurira image-e
> `-v` briše volumene. Bez njega podaci baze prežive gašenje.

### 4. Gde stavljaš lozinku baze za Compose da ne bude u Git-u?
- [ ] Direktno u docker-compose.yml
- [x] U `.env` fajl (u .gitignore) i koristiš `${POSTGRES_PASSWORD}`
- [ ] U Dockerfile
- [ ] U ime servisa
> Compose sam čita .env iz foldera projekta. U repozitorijum ide samo `.env.example` bez pravih vrednosti.

### 5. Čemu služi drugi compose fajl (npr. `docker-compose.dev.yml`) uz `-f`?
- [ ] Zamenjuje prvi fajl u potpunosti
- [x] Dopunjuje ili menja podešavanja osnovnog fajla za određeno okruženje
- [ ] Pokreće drugi projekat
- [ ] Služi samo za dokumentaciju
> Npr. osnovni fajl ne izlaže port baze, a dev dodatak ga izlaže na localhost. Fajlovi se spajaju redom kojim su navedeni.

## Izvori
- [Control startup order (Docker Docs)](https://docs.docker.com/compose/how-tos/startup-order/)
- [Merge Compose files (Docker Docs)](https://docs.docker.com/reference/compose-file/merge/)
- [Variable interpolation (Docker Docs)](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
- [docker compose up (Docker Docs)](https://docs.docker.com/reference/cli/docker/compose/up/)
- [Volumes (Docker Docs)](https://docs.docker.com/engine/storage/volumes/)
- [postgres: zvanični image (Docker Hub)](https://hub.docker.com/_/postgres)
- [PostgreSQL 19 Released! (postgresql.org)](https://www.postgresql.org/about/news/postgresql-19-released-3449/)
=====
---
id: 37
subtitle: "VPS i Compose, reverse proxy i TLS terminacija, forwarded headers, bezbednosna zaglavlja, keširanje, osnovna zaštita servera"
minutes: 45
---
# 37 Server i HTTPS

Najjednostavnija produkcija: jedan VPS (virtuelni server iznajmljen kod provajdera), Docker Compose na njemu i reverse proxy ispred aplikacije koji radi HTTPS. To je dovoljno za portfolio projekat i za mnogo pravih aplikacija.

## Pojmovi

### Raspored

```
korisnik ──HTTPS :443──▶ VPS ─ docker compose ──────────────────────────────┐
                         │ reverse proxy (Caddy/nginx): TLS, sertifikat,     │
                         │   :80 → :443, kompresija, zaglavlja               │
                         │        │ HTTP u privatnoj Docker mreži            │
                         │        ▼                                          │
                         │ app :8080 (nije dostupna spolja) ── baza (volume) │
                         └───────────────────────────────────────────────────┘
```

### Reverse proxy

Server ispred aplikacije koji prima zahteve i prosleđuje ih (Caddy, nginx, Traefik, YARP u .NET-u). Radi **TLS terminaciju** (dešifruje HTTPS, aplikaciji šalje HTTP u privatnoj mreži), dobija i obnavlja sertifikate, kompresuje, dodaje bezbednosna zaglavlja i može da raspoređuje saobraćaj na više instanci (load balancing). Forward proxy je obrnuto: stoji ispred klijenata (firmin izlaz na internet).

```
# Caddyfile: ceo HTTPS u tri reda
biblioteka.example.com {
	reverse_proxy api:8080
}
```

Caddy sam dobije sertifikat (Let's Encrypt ili ZeroSSL), obnavlja ga i preusmerava HTTP na HTTPS, čim DNS domena pokazuje na server i portovi 80 i 443 su otvoreni. Sa nginx-om isto radi certbot. Let's Encrypt sertifikat danas traje 90 dana, od februara 2027. 64, a od februara 2028. 45 dana (pogl. 33), pa obnavljanje mora biti automatsko.

### Forwarded headers

Iza proxy-ja aplikacija vidi `http` i IP adresu proxy-ja. Proxy zato šalje `X-Forwarded-Proto` i `X-Forwarded-For`, a aplikacija ih čita, pa zna da je originalni zahtev bio HTTPS (cookie dobija `Secure`, redirect i linkovi su `https`, log ima pravu IP adresu klijenta).

```csharp
using Microsoft.AspNetCore.HttpOverrides;

builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // Veruj samo mreži u kojoj je proxy (Docker mreža iz compose fajla)
    o.KnownIPNetworks.Add(System.Net.IPNetwork.Parse("172.30.0.0/16"));
});
var app = builder.Build();
app.UseForwardedHeaders();   // pre ostalih middleware-a
```

Dve zamke, obe tihe (bez greške i bez upozorenja u logu):
- **Samo `app.UseForwardedHeaders()` ne radi ništa:** podrazumevano je `ForwardedHeaders.None`.
- **Proxy u drugom kontejneru se ne smatra pouzdanim:** podrazumevano se veruje samo loopback adresi (`127.0.0.1`), a proxy u Docker-u ima adresu u mreži kontejnera. Zaglavlja se tada ignorišu i šema ostaje `http`. Rešenje je `KnownProxies` (tačna adresa) ili `KnownIPNetworks` (opseg; u .NET 10 zamenjuje zastareli `KnownNetworks`).

Zaglavljima se sme verovati samo kad je proxy jedini put do aplikacije. `ASPNETCORE_FORWARDEDHEADERS_ENABLED=true` uključuje middleware i veruje **svakom** pošiljaocu: zgodno u oblaku, ali bezbedno samo kad aplikaciji niko osim proxy-ja ne može da pristupi.

### Bezbednosna zaglavlja

| Zaglavlje | Šta radi |
|---|---|
| `Strict-Transport-Security` (HSTS) | browser N sekundi ide samo na HTTPS za ovaj domen (`UseHsts`; ne šalje se za `localhost`) |
| `Content-Security-Policy` | odakle smeju skripte, stilovi i slike (jaka zaštita od XSS); `frame-ancestors 'none'` zabranjuje tuđi iframe |
| `X-Frame-Options: DENY` | starije zaglavlje protiv clickjacking-a; ostaje radi starijih browsera |
| `X-Content-Type-Options: nosniff` | browser ne pogađa tip fajla |

### Keširanje statičkih fajlova

Fajlovi sa hešom u imenu (`/assets/index-C0ffee42.js`) dobijaju `Cache-Control: max-age=31536000, immutable`; `index.html` se ne kešira (`no-cache`), da bi korisnik uvek dobio pokazivače na najnovije fajlove (pogl. 29).

### Novi server, pre aplikacije

- SSH samo ključem, bez lozinke i bez prijave kao root (`PasswordAuthentication no`, `PermitRootLogin no`), pogl. 32.
- Firewall pušta samo 22, 80 i 443 (`ufw allow 22/tcp` ...); port baze nikad.
- Automatska bezbednosna ažuriranja (`unattended-upgrades`).
- Aplikacija kao korisnik bez root prava, tajne u `.env` sa pravima 600, ne u Git-u.
- Backup baze van servera, uz **probu vraćanja**: backup koji nikad nije vraćen ne zna se da li radi.

## Dublje

**Docker zaobilazi `ufw`.** Port objavljen sa `ports: ["5432:5432"]` Docker otvara sopstvenim iptables pravilima, mimo `ufw`-a, pa je baza dostupna sa interneta iako `ufw status` kaže da je port zatvoren. Zato servisi koji ne treba da budu javni nemaju `ports` uopšte (dovoljna je Docker mreža), a kad port treba samo na serveru, objavljuje se na loopback: `"127.0.0.1:5433:5432"`. Na nivou provajdera (cloud firewall) dodaje se druga linija odbrane.

**HSTS i preload.** HSTS važi tek posle prve HTTPS posete; prvi zahtev na `http://` još može da presretne napadač. Lista „HSTS preload” ugrađena u browsere to rešava, ali je teško vratiti domen sa nje, pa se dodaje tek kad su sve poddomene sigurno na HTTPS-u. `max-age` se uvodi postepeno (dan, nedelja, pa godina).

**Zero-downtime deploy na jednom serveru.** `docker compose up -d` zameni kontejner, pa postoji kratak prekid. Bez prekida: dve instance iza proxy-ja i zamena jedne po jedne (proxy šalje saobraćaj samo zdravoj, uz health endpoint), ili blue-green sa dva compose projekta i prebacivanjem u proxy-ju. Za portfolio je kratak prekid prihvatljiv; važno je znati zašto nastaje.

## Lab

1. U compose dodaj Caddy ispred API-ja, sa `tls internal` za `localhost` (lokalni sertifikat), i otvori `https://localhost` (`curl -k`).
2. Napravi endpoint koji vraća `Request.Scheme` i `RemoteIpAddress`. Pokaži tri slučaja: bez middleware-a, samo `UseForwardedHeaders()` i sa `KnownIPNetworks` za mrežu proxy-ja. Samo poslednji daje `https` i tvoju IP adresu.
3. Dodaj bezbednosna zaglavlja u proxy (`header` u Caddyfile-u) i proveri ih sa `curl -I`.
4. Na fajlu iz `assets/` proveri `Cache-Control` (`immutable`), a na `index.html` da se ne kešira.
5. Ako imaš VPS: domen, Caddy, SSH samo ključem, `ufw` sa 22/80/443, pa proveri spolja da port baze nije dostupan (`nc -zv`).

**Gotovo je kad:** aplikacija radi na HTTPS-u iza proxy-ja, zna da je zahtev bio HTTPS i ko je klijent, a spolja su otvoreni samo 22, 80 i 443.

## Pitanja sa intervjua

**P: Kako radi HTTPS ukratko?**
Server ima sertifikat koji je potpisao sertifikacioni autoritet (CA) kome pregledač veruje. U TLS rukovanju pregledač proveri sertifikat i ime domena, pa se strane dogovore o ključu sesije. Ostatak saobraćaja je šifrovan simetrično, pa niko između ne vidi ni ne menja sadržaj.

**P: Šta je Let's Encrypt i kako se obnavlja sertifikat?**
Besplatan CA koji izdaje sertifikate na 90 dana (od februara 2027. 64, od februara 2028. 45 dana), uz automatsku proveru da kontrolišeš domen (ACME protokol). Caddy i certbot sertifikate traže i obnavljaju sami; bez automatizacije sertifikat istekne i sajt prestane da radi.

**P: Šta podesiš na novom serveru pre nego što pustiš aplikaciju?**
SSH samo ključem (bez lozinke i root prijave), firewall koji pušta samo 22, 80 i 443, automatska bezbednosna ažuriranja, korisnik bez root prava za aplikaciju, HTTPS sa preusmerenjem sa HTTP-a, i backup koji si probao da vratiš.

**P: Aplikacija iza nginx-a u Docker-u i dalje vidi `http` iako je dodat `UseForwardedHeaders()`. Zašto?**
Dva razloga, oba bez greške u logu. Prvo, podrazumevano je `ForwardedHeaders.None`, pa treba uključiti `XForwardedFor | XForwardedProto`. Drugo, veruje se samo loopback proxy-ju, a proxy u drugom kontejneru ima adresu u Docker mreži; treba je dodati u `KnownProxies` ili `KnownIPNetworks` (.NET 10).

**P: Zašto port baze može biti dostupan sa interneta iako ga `ufw` blokira?**
Docker objavljene portove (`ports:`) otvara sopstvenim iptables pravilima, mimo `ufw`-a. Zato baza u produkciji nema `ports`, a kad port treba samo lokalno, objavljuje se na `127.0.0.1:5433:5432`.

**P: Šta je TLS terminacija i šta aplikacija posle nje mora da zna?**
Proxy dešifruje HTTPS i aplikaciji prosleđuje običan HTTP u privatnoj mreži. Aplikacija zato preko forwarded headers saznaje originalnu šemu i IP adresu klijenta, inače pravi pogrešne redirect-e, cookie bez `Secure` i loguje adresu proxy-ja.

## Test

### 1. Koliko traje Let's Encrypt sertifikat?
- [ ] 10 godina
- [ ] 1 godinu
- [x] 90 dana, uz automatsku obnovu
- [ ] Dok se ne restartuje server
> Kratko trajanje tera automatizaciju; Let's Encrypt ga dalje skraćuje (64 dana od februara 2027, 45 od februara 2028). Caddy i certbot obnavljaju sertifikat pre isteka.

### 2. Koje portove firewall tipično pušta na web serveru?
- [ ] Sve
- [x] 22 (SSH), 80 (HTTP) i 443 (HTTPS)
- [ ] Samo 5432
- [ ] Nijedan
> Port baze nikad ne treba izložiti internetu. HTTP (80) ostaje zbog preusmerenja i ACME provere.

### 3. Šta radi HSTS zaglavlje?
- [ ] Ubrzava stranicu
- [x] Kaže pregledaču da sajt ubuduće otvara samo preko HTTPS-a
- [ ] Šifruje bazu
- [ ] Blokira robote
> Posle prve HTTPS posete pregledač sam menja http:// u https://, pa napadač ne može da „spusti” vezu na HTTP.

### 4. Kako je najbezbednije prijavljivanje na server preko SSH-a?
- [ ] Root sa lozinkom
- [x] Korisnik sa SSH ključem, prijava lozinkom isključena
- [ ] Lozinka od 6 cifara
- [ ] Bez prijave, otvoren port
> Ključ se ne može pogoditi grubom silom kao lozinka. Root prijava se isključuje, a sudo se koristi po potrebi.

### 5. Gde se najčešće završava HTTPS kad je aplikacija iza reverse proxy-ja?
- [ ] U bazi
- [x] Na reverse proxy-ju (nginx, Caddy), a do aplikacije ide HTTP unutar privatne mreže
- [ ] U pregledaču
- [ ] U DNS-u
> To je TLS terminacija. Aplikacija tada treba forwarded headers middleware sa uključenim `XForwardedProto` i proxy-jem u `KnownProxies`/`KnownIPNetworks`, da zna da je originalni zahtev bio HTTPS.

## Izvori
- [Configure ASP.NET Core to work with proxy servers and load balancers (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer)
- [ForwardedHeadersOptions (Microsoft Learn)](https://learn.microsoft.com/dotnet/api/microsoft.aspnetcore.builder.forwardedheadersoptions)
- [Automatic HTTPS (Caddy)](https://caddyserver.com/docs/automatic-https)
- [Packet filtering and firewalls: Docker and ufw (Docker Docs)](https://docs.docker.com/engine/network/packet-filtering-firewalls/)
- [Strict-Transport-Security (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Strict-Transport-Security)
- [CSP: frame-ancestors (MDN)](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)
- [Decreasing Certificate Lifetimes to 45 Days (Let's Encrypt)](https://letsencrypt.org/2025/12/02/from-90-to-45)
=====
---
id: 38
subtitle: "pipeline od push-a do servera, GitHub Actions workflow, image sa tagom commit-a, tajne i prava, strategije isporuke, migracije bez zastoja, rollback"
minutes: 45
---
# 38 CI/CD i isporuka

**CI** (Continuous Integration): svaka izmena se automatski build-uje i testira, pa se greška vidi za nekoliko minuta, a `main` ostaje zelen. **CD**: verzija koja prođe automatski se priprema za isporuku (Continuous Delivery, puštanje je jedan klik) ili se i isporučuje (Continuous Deployment, bez čoveka).

## Pojmovi

### Pipeline

```
push / PR ──▶ build + testovi ──▶ lint, tipovi ──▶ docker build ──▶ push u registry ──▶ deploy
              dotnet test           tsc, eslint      tag = commit     GHCR              server povuče image
              npm test
```

Ako bilo koji korak padne, ništa posle njega se ne izvršava. **Image se pravi jednom** i isti ide u test i u produkciju; okruženja se razlikuju samo po konfiguraciji (promenljive okruženja, tajne), pogl. 19.

### GitHub Actions workflow

```yaml
# .github/workflows/ci.yml
name: ci
on:
  push:
    branches: [main]
  pull_request:

permissions:
  contents: read                      # najmanja prava; posao koji objavljuje image traži više

concurrency:                          # novi push na istu granu otkazuje stari run
  group: ci-${{ github.ref }}
  cancel-in-progress: true

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-dotnet@v6
        with:
          dotnet-version: '10.0.x'
      # Testcontainers radi i ovde: runner ima Docker
      - run: dotnet test
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
          cache-dependency-path: web/package-lock.json
      - run: npm ci && npm test && npm run build
        working-directory: web

  image:
    needs: test                       # tek kad testovi prođu
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    permissions:
      contents: read
      packages: write                 # push u GHCR sa GITHUB_TOKEN-om
    steps:
      - uses: actions/checkout@v7
      - uses: docker/login-action@v4
        with:
          registry: ghcr.io
          username: ${{ github.actor }}
          password: ${{ secrets.GITHUB_TOKEN }}
      - uses: docker/build-push-action@v7
        with:
          push: true
          tags: ghcr.io/${{ github.repository }}:${{ github.sha }}
```

- **`on`:** kad se pokreće (push na `main`, svaki pull request). **`jobs`** rade paralelno, osim kad `needs` zadaje redosled; **`steps`** u jednom poslu idu redom na istoj mašini (runner).
- **`uses`** poziva gotovu akciju (verzija posle `@`), **`run`** izvršava komandu u shell-u.
- **`npm ci`** instalira tačno ono što piše u `package-lock.json` (i pada ako lock fajl ne odgovara `package.json`-u); `npm install` u CI-ju može da promeni verzije.
- **`GITHUB_TOKEN`** pravi GitHub za svaki run i ističe na kraju. Početna prava zavise od podešavanja repoa ili organizacije, a `permissions` u workflow-u ih sužava: ceo workflow dobija samo `contents: read`, a posao koji objavljuje image i `packages: write`.
- **Tajne** (`secrets.DEPLOY_SSH_KEY`) su šifrovane i maskirane u logovima; nikad u YAML-u. Tajne iz **environment-a** (`environment: production`) dobija samo posao koji ga navodi, uz opciono ručno odobrenje.

### Strategije isporuke

| Strategija | Kako | Zastoj / rizik |
|---|---|---|
| Recreate | ugasi staru, pokreni novu | nekoliko sekundi zastoja |
| Rolling | instance se menjaju jedna po jedna | bez zastoja; treba više instanci |
| Blue-green | nova verzija paralelno, pa se prebaci saobraćaj | bez zastoja, trenutan povratak; duplo resursa tokom prelaza |
| Canary | nova verzija prvo za mali procenat korisnika | najmanji rizik; treba dobro merenje grešaka |

### Migracije baze i isporuka bez zastoja

Kad stara i nova verzija rade istovremeno (rolling, blue-green), šema mora da odgovara obema. Zato **expand / contract** (parallel change):

1. **Expand:** dodaj novu kolonu (nullable ili sa podrazumevanom vrednošću); nova verzija piše u obe, stara i dalje radi.
2. **Migracija podataka:** prepiši stare redove.
3. **Contract:** u sledećem izdanju, kad stara verzija više ne radi, obriši staru kolonu.

Preimenovanje kolone u jednom koraku ruši staru verziju koja još radi. Pre rizične migracije: backup.

### Rollback

Pokreni **prethodni tag** image-a. Zato se image označava hešom commit-a ili verzijom, ne samo `latest`: tačno se zna šta radi u produkciji, a povratak je jedna komanda. Rollback koda ne vraća bazu: migracije zato moraju biti unazad kompatibilne (expand/contract).

**Infrastructure as Code:** Dockerfile, compose fajlovi i Terraform su u Git-u, pa je infrastruktura ponovljiva i prolazi pregled koda kao i kod (poglavlja C u aplikaciji).

## Dublje

**Ime image-a mora malim slovima.** `ghcr.io/${{ github.repository }}` puca kad vlasnik ili repo imaju veliko slovo (`MojaFirma/App`), jer reference Docker image-a smeju da imaju samo mala slova. `docker/metadata-action` pravi ispravno ime i tagove (`sha`, verzija iz Git taga, `latest` za podrazumevanu granu).

**Akcije kao zavisnosti.** `actions/checkout@v7` je pokazivač koji autor može da pomeri; za strožu bezbednost akcija se zaključava na pun heš commit-a (`@<sha>  # v7.0.1`), a Dependabot je ažurira. Isto važi za tuđe akcije koje dobijaju tajne: one izvršavaju kod u tvom pipeline-u (supply chain, OWASP 2025 A03).

**Brz i pouzdan CI.** Keš paketa (`cache: npm`, NuGet keš), paralelni poslovi, `concurrency` da stari run-ovi ne troše vreme, i stabilni testovi: test koji ponekad padne („flaky”) uči tim da ignoriše crveno, pa se popravlja ili izbacuje odmah. Branch protection traži zelen CI pre merge-a (pogl. 34).

**Migracije u pipeline-u.** Umesto `Migrate()` pri startu svake instance, migracije mogu biti poseban korak pre deploy-a: `dotnet ef migrations script --idempotent` (SQL koji se pregleda) ili `dotnet ef migrations bundle` (izvršni fajl). Tako se migracija izvrši jednom, a greška zaustavi deploy pre nego što nova verzija primi saobraćaj.

## Lab

1. U svom repou napravi `.github/workflows/ci.yml` sa poslom `test` iz lekcije i otvori pull request: vidi proveru na PR-u.
2. Namerno pokvari jedan test i potvrdi da je PR crven; uključi branch protection koji traži zelen CI.
3. Dodaj posao `image` koji na `main`-u objavljuje image u GHCR sa tagom commit-a; nađi ga pod Packages.
4. Proveri workflow alatom `actionlint` (lokalno ili `docker run rhysd/actionlint`).
5. Na papiru napiši expand/contract plan za preimenovanje kolone `Name` u `Title` kroz dva izdanja.
6. Lokalno pokreni prethodni tag image-a (`docker run ghcr.io/...:<stari sha>`) i opiši rollback u jednoj rečenici.

**Gotovo je kad:** svaki PR prolazi build i testove automatski, `main` proizvodi image sa tagom commit-a, a znaš kako bi vratio prethodnu verziju bez gubitka podataka.

## Pitanja sa intervjua

**P: Koja je razlika između CI i CD?**
CI (Continuous Integration): svaki push automatski se build-uje i testira, pa se greške vide odmah, a main je uvek zelen. CD (Continuous Delivery/Deployment): prošao build se automatski pakuje i isporučuje na okruženje; kod Delivery puštanje u produkciju je jedan klik, kod Deployment ide samo.

**P: Kako vraćaš loše izdanje (rollback)?**
Ako je svako izdanje image sa tagom verzije ili commit heša, rollback je ponovno pokretanje prethodnog image-a. Migracije baze treba pisati unazad kompatibilno (prvo dodaj kolonu, kasnije ukloni staru), da stara verzija koda radi i sa novom šemom.

**P: Gde CI čuva tajne (lozinke, ključeve)?**
U tajnama CI sistema (GitHub Actions secrets, environment secrets), koje se ubacuju kao promenljive okruženja i maskiraju u logovima. Nikad u YAML fajlu ili repozitorijumu.

**P: Zašto se šema baze menja kroz expand/contract, a ne jednim korakom?**
Tokom isporuke stara i nova verzija rade istovremeno, pa šema mora da odgovara obema. Prvo se doda nova kolona (expand) i nova verzija piše u obe, zatim se prepišu podaci, a stara kolona se briše tek u sledećem izdanju (contract). Preimenovanje u jednom koraku ruši staru verziju koja još radi, a i rollback koda tada ne radi.

**P: Zašto `npm ci`, a ne `npm install` u CI-ju?**
`npm ci` instalira tačno verzije iz `package-lock.json` i pada ako lock fajl ne odgovara `package.json`-u. `npm install` može da promeni verzije i lock fajl, pa build u CI-ju više nije ono što si testirao lokalno.

**P: Koja prava treba da ima `GITHUB_TOKEN` u workflow-u?**
Najmanje što treba: `permissions: contents: read` za ceo workflow, a dodatna prava samo poslu kome trebaju (npr. `packages: write` za push image-a u GHCR). Token ističe na kraju run-a, a tajne za deploy idu u environment sa ograničenim pristupom.

## Test

### 1. Šta je cilj Continuous Integration-a?
- [ ] Ručno testiranje pre izdanja
- [x] Svaka izmena se automatski build-uje i testira, pa se problemi otkriju odmah
- [ ] Puštanje u produkciju jednom mesečno
- [ ] Pisanje dokumentacije
> Što ranije pukne, to je jeftinije popraviti. Zato CI radi na svakom push-u i pull request-u.

### 2. Zašto se Docker image označava commit hešom ili verzijom, a ne samo `latest`?
- [ ] latest je zabranjen
- [x] Tačno se zna šta radi u produkciji, a rollback je pokretanje prethodnog taga
- [ ] Zbog veličine image-a
- [ ] Tako je brži build
> latest se menja ispod tebe. Nepromenljiv tag daje ponovljivost i lak povratak.

### 3. Gde držiš lozinku za deploy u GitHub Actions-u?
- [ ] U workflow YAML fajlu
- [x] U repository/environment secrets, a u workflow-u je čitaš kao `${{ secrets.IME }}`
- [ ] U README-ju
- [ ] U imenu grane
> Secrets su šifrovani i maskirani u logovima. Sve u YAML-u je vidljivo svima sa pristupom repozitorijumu.

### 4. Šta je blue-green deployment?
- [ ] Dve teme interfejsa
- [x] Nova verzija se podigne pored stare, pa se saobraćaj prebaci kad je spremna; povratak je prebacivanje nazad
- [ ] Deploy samo vikendom
- [ ] Testiranje u dva pregledača
> Nema prekida rada, a rollback je trenutan. Cena je duplo resursa tokom prelaza.

### 5. Kojim redom ide tipičan pipeline?
- [ ] Deploy, test, build
- [x] Restore i build, testovi, pakovanje (image), deploy
- [ ] Test, deploy, build
- [ ] Samo deploy
> Svaki korak se oslanja na prethodni. Ako testovi padnu, nema pakovanja ni deploy-a.

## Izvori
- [Workflow syntax for GitHub Actions (GitHub Docs)](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax)
- [Building and testing .NET (GitHub Docs)](https://docs.github.com/en/actions/tutorials/build-and-test-code/net)
- [Automatic token authentication (GitHub Docs)](https://docs.github.com/en/actions/how-tos/security-for-github-actions/security-guides/automatic-token-authentication)
- [Managing environments for deployment (GitHub Docs)](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [Working with the Container registry (GitHub Docs)](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-container-registry)
- [GitHub Actions with Docker (Docker Docs)](https://docs.docker.com/build/ci/github-actions/)
- [docker/metadata-action (GitHub)](https://github.com/docker/metadata-action)
- [ParallelChange (Martin Fowler)](https://martinfowler.com/bliki/ParallelChange.html)
- [BlueGreenDeployment (Martin Fowler)](https://martinfowler.com/bliki/BlueGreenDeployment.html)
- [Applying migrations (Microsoft Learn)](https://learn.microsoft.com/en-us/ef/core/managing-schemas/migrations/applying)
=====
---
id: 39
subtitle: "logovi, metrike i tragovi, OpenTelemetry, health check (live i ready), alarmi po simptomima, backup i RPO/RTO, Twelve-Factor"
minutes: 45
---
# 39 Rad u produkciji

Aplikacija u produkciji radi bez tebe za tastaturom. Kad nešto pukne, jedini svedoci su logovi, metrike i tragovi, a jedini spas je backup koji si probao da vratiš. Ovo poglavlje je o tome da problem vidiš pre korisnika i da ga posle možeš da objasniš.

## Pojmovi

### Observability: logovi, metrike, tragovi

| | Šta je | Alati |
|---|---|---|
| Logovi | događaji sa kontekstom (strukturisani) | Seq, Loki, Elastic, Application Insights |
| Metrike | brojevi kroz vreme (zahtevi/s, greške, latencija, CPU) | Prometheus + Grafana |
| Tragovi (traces) | put jednog zahteva kroz servise, sa trajanjem svakog dela | OpenTelemetry, Jaeger, Tempo |
| Alarmi | obavest kad nešto nije u redu | uptime monitor, Grafana alerts |

**Strukturisani log** čuva vrednosti kao polja, ne samo kao tekst:

```csharp
log.LogInformation("Prodaja {OrderId} za {Amount} RSD", order.Id, order.Total);
// JSON izlaz: "Message":"Prodaja 42 za 1250 RSD", "State":{"OrderId":42,"Amount":1250,...}
// i u scope-u "TraceId":"e6332ef0...", pa se svi logovi jednog zahteva nađu zajedno
```

Šablon sa imenovanim mestima (ne `$"..."` interpolacija) omogućava filtriranje po `OrderId`. U logove ne idu lozinke, tokeni ni lični podaci.

**OpenTelemetry** je otvoren standard za sve tri vrste signala. ASP.NET Core već meri zahteve; OpenTelemetry ih skuplja i šalje (OTLP) u alat po izboru:

```csharp
// paketi: OpenTelemetry.Extensions.Hosting, OpenTelemetry.Instrumentation.AspNetCore,
// OpenTelemetry.Exporter.OpenTelemetryProtocol; adresa iz OTEL_EXPORTER_OTLP_ENDPOINT
builder.Services.AddOpenTelemetry()
    .WithTracing(t => t.AddAspNetCoreInstrumentation().AddOtlpExporter())
    .WithMetrics(m => m.AddAspNetCoreInstrumentation().AddOtlpExporter());
```

### Health check

```csharp
builder.Services.AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<DatabaseHealthCheck>("db", tags: ["ready"]);   // otvori vezu, "select 1"

app.MapHealthChecks("/health/live",  new() { Predicate = c => c.Tags.Contains("live") });
app.MapHealthChecks("/health/ready", new() { Predicate = c => c.Tags.Contains("ready") });
```

Odgovor je `Healthy` (200) ili `Unhealthy` (503). Koriste ga Docker (healthcheck), load balancer, Kubernetes i uptime monitor.

| Provera | Pitanje | Kad padne |
|---|---|---|
| liveness | da li proces radi? | restart |
| readiness | da li može da prima saobraćaj (baza dostupna, start završen)? | bez saobraćaja dok se ne vrati, bez restarta |
| startup (Kubernetes) | da li je spor start završen? | liveness i readiness čekaju |

Kad baza padne, ready vraća 503, a live i dalje 200. Da je baza u liveness proveri, pad baze bi restartovao sve instance, a restart ne popravlja bazu.

### Alarmi

Alarmira se **simptom koji oseća korisnik** (mnogo 5xx odgovora, p95 latencija iznad praga, sajt ne odgovara spolja), ne svaki uzrok (CPU 80%). Svaki alarm treba da traži reakciju čoveka; previše alarma i ljudi ih ignorišu. Google SRE meri četiri „zlatna signala”: latencija, saobraćaj, greške, zasićenost.

### Backup

- Redovno i automatski (cron, `pg_dump`), van servera i kod drugog provajdera. Pravilo **3-2-1**: tri kopije, na dva različita medija, jedna van lokacije.
- **Proveren:** backup koji nikad nije vraćen je samo nada. Povratak se proba pre prvog pravog korisnika i povremeno posle, na odvojenu bazu.
- **RPO** (Recovery Point Objective): koliko podataka smeš da izgubiš (backup jednom dnevno = do dan rada). **RTO** (Recovery Time Objective): koliko dugo smeš da budeš nedostupan.
- Šifrovani podaci se ne mogu vratiti bez ključeva (npr. Data Protection ključevi u ASP.NET Core-u), pa se i ključevi čuvaju, odvojeno i pažljivo.

### The Twelve-Factor App

Principi za aplikacije u oblaku: jedan kod u verzionisanju, eksplicitne zavisnosti, **konfiguracija u okruženju**, spoljni servisi (baza, email) kao zamenljivi resursi, odvojeni build/release/run, **procesi bez stanja** (stanje u bazi), port binding, skaliranje procesima, **brz start i uredno gašenje**, razvoj i produkcija što sličniji, **logovi kao tok na izlaz** (stdout; skuplja ih platforma), administrativni zadaci kao jednokratni procesi.

## Dublje

**Trace ID povezuje sve.** Kad zahtev prolazi kroz API, bazu i drugi servis, svi delovi dele isti trace ID (W3C `traceparent` zaglavlje prenosi ga preko HTTP-a). Taj ID u odgovoru greške (ProblemDetails `traceId`, pogl. 11) i u logovima znači da korisnikova prijava „pukla mi je prodaja u 14:32” postaje jedan upit u alatu za logove.

**Lokalno bez oblaka.** Aspire dashboard (`mcr.microsoft.com/dotnet/aspire-dashboard`) prima OTLP i prikazuje logove, metrike i tragove u browseru; za razvoj je dovoljan jedan kontejner. U produkciji isto šalje OTLP u Grafana stack, Application Insights ili drugi alat, bez izmene koda.

**Health check ne sme da bude skup.** Poziva se na svakih nekoliko sekundi sa više mesta. Provera baze je jedan `select 1` sa kratkim timeout-om, ne pravi upit nad tabelama. Javni endpoint vraća samo status, bez detalja o greškama (otkrivaju infrastrukturu).

**Incident i postmortem.** Prvo vrati uslugu (rollback, pogl. 38), pa traži uzrok. Posle incidenta: kratak zapis bez traženja krivca (šta se desilo, vremenska linija, uzrok, šta menjamo da se ne ponovi). Na intervjuu je dobra priča „kako sam pronašao problem u produkciji” sa konkretnim alatom i brojem.

## Lab

1. U ASP.NET Core aplikaciji uključi JSON logove (`builder.Logging.AddJsonConsole(o => o.IncludeScopes = true)`), zapiši log sa dva imenovana polja i nađi polja i `TraceId` u izlazu.
2. Dodaj `/health/live` i `/health/ready` sa proverom baze; ugasi bazu (`docker stop`) i potvrdi: live 200, ready 503; upali bazu i vidi povratak.
3. Pokreni Aspire dashboard u Docker-u, dodaj OpenTelemetry sa OTLP exporterom i pogledaj trag jednog zahteva.
4. Napiši skriptu za `pg_dump` sa vremenom u imenu, pa backup **vrati** u novu bazu i prebroj redove.
5. Za svoj projekat zapiši RPO i RTO i kako ih tvoj backup ispunjava.
6. Prođi kroz 12 faktora i za svaki napiši da li ga tvoja aplikacija ispunjava.

**Gotovo je kad:** iz logova nalaziš sve zapise jednog zahteva, health check razlikuje „proces radi” od „spreman za saobraćaj”, a backup si bar jednom vratio.

## Pitanja sa intervjua

**P: Šta su strukturisani logovi i zašto su bolji?**
Log je zapis sa poljima, a ne samo tekst: `log.LogInformation("Porudžbina {OrderId} plaćena", id)` čuva OrderId kao polje. U alatu za logove (Seq, Loki, Application Insights) onda filtriraš po polju umesto da pretražuješ tekst.

**P: Koja je razlika između liveness i readiness provere?**
Liveness odgovara „da li je proces živ” (ako ne, restartuj ga). Readiness odgovara „da li može da prima saobraćaj” (baza dostupna, startup završen); ako ne, load balancer mu privremeno ne šalje zahteve, ali ga ne restartuje.

**P: Kako znaš da backup radi?**
Tek kad ga vratiš. Backup se automatski pravi i čuva van servera, a povremeno se vraća na odvojenu bazu i proverava. Backup koji nikad nije vraćen je samo nada.

**P: Zašto provera baze ne ide u liveness?**
Liveness odlučuje o restartu. Kad baza padne, restart aplikacije je ne popravlja, a sve instance bi se restartovale u krug. Baza ide u readiness: instanca privremeno ne dobija saobraćaj (503 na `/health/ready`), a liveness i dalje vraća 200.

**P: Šta su logovi, metrike i tragovi i kad koristiš koje?**
Metrike (brojevi kroz vreme) pokazuju da nešto nije u redu i pokreću alarm. Tragovi pokazuju gde u zahtevu se gubi vreme ili nastaje greška. Logovi daju detalje jednog događaja. OpenTelemetry skuplja sva tri i povezuje ih trace ID-jem.

**P: Šta su RPO i RTO?**
RPO: koliko podataka smeš da izgubiš (backup jednom dnevno znači do dan rada). RTO: koliko dugo smeš da budeš nedostupan dok se sistem ne vrati. Oba određuju koliko često se pravi backup i koliko brzo mora da se vrati, a proverava ih tek proba vraćanja.

## Test

### 1. Koji zapis loga je bolji za pretragu u produkciji?
- [ ] `log.LogInformation("Porudžbina " + id + " plaćena");`
- [x] `log.LogInformation("Porudžbina {OrderId} plaćena", id);`
- [ ] `Console.WriteLine(id);`
- [ ] Ne logovati ništa
> Šablon sa imenovanim mestom čuva OrderId kao polje, pa možeš da filtriraš sve logove jedne porudžbine. Spajanje stringova gubi strukturu.

### 2. Readiness provera API-ja padne jer baza ne odgovara. Šta treba da se desi?
- [ ] Kontejner se odmah restartuje
- [x] Load balancer privremeno prestane da mu šalje zahteve
- [ ] Brišu se podaci
- [ ] Ništa
> Restart ne bi popravio bazu. Readiness skida instancu iz saobraćaja dok se uslov ne vrati.

### 3. Šta je pravi dokaz da backup baze radi?
- [ ] Postoji fajl backup-a
- [x] Uspešno vraćanje backup-a na test bazu
- [ ] Backup je veliki
- [ ] Skripta nije prijavila grešku
> Backup može biti prazan, oštećen ili nepotpun. Samo vraćanje pokazuje da je upotrebljiv.

### 4. Šta treba da izazove noćni alarm (page)?
- [ ] Svaki zapis sa nivoom Warning
- [x] Simptom koji pogađa korisnike (npr. mnogo 5xx odgovora ili API ne odgovara)
- [ ] Svaki restart kontejnera
- [ ] Svaka sporija stranica
> Previše alarma dovodi do toga da se ignorišu. Alarmira se ono što zahteva hitnu reakciju čoveka.

### 5. Šta od navedenog NE treba upisivati u logove?
- [ ] ID zahteva
- [ ] Trajanje upita
- [x] Lozinke, tokene i pune brojeve kartica
- [ ] Statusni kod odgovora
> Logovi se čuvaju dugo i čita ih više ljudi. Osetljivi podaci u logu su curenje podataka.

## Izvori
- [Health checks in ASP.NET Core (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/health-checks)
- [.NET observability with OpenTelemetry (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/diagnostics/observability-with-otel)
- [Logging in .NET (Microsoft Learn)](https://learn.microsoft.com/en-us/dotnet/core/extensions/logging)
- [OpenTelemetry .NET (opentelemetry.io)](https://opentelemetry.io/docs/languages/dotnet/)
- [Liveness, Readiness, and Startup Probes (Kubernetes)](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/)
- [Monitoring Distributed Systems (Google SRE Book)](https://sre.google/sre-book/monitoring-distributed-systems/)
- [The Twelve-Factor App](https://12factor.net/)
=====
---
id: 40
subtitle: "lokalni razvoj sa compose-om, Dockerfile u tri faze, produkcijski compose i Caddy, healthcheck bez curl-a, CI/CD na svaki push, server sa dve instance, backup sa ključevima"
minutes: 45
---
# 40 DevOps u Zalihama

Kako Zalihe rade na računaru tokom razvoja, kako se pakuju u image, kako stižu na server i kako se čuvaju podaci. Sve je u repozitorijumu: `docker-compose.yml`, `Dockerfile`, `deploy/`, `.github/workflows/deploy.yml` i `docs/DEPLOY.md`. Ovo je odgovor na pitanje „kako tvoja aplikacija stiže do korisnika”, sa stvarnim fajlovima.

## Pojmovi

### Lokalni razvoj

`docker-compose.yml` u korenu podiže samo ono što aplikaciji treba spolja; sama aplikacija i Vite rade van Docker-a, radi brzog razvoja i debug-ovanja.

| Servis | Uloga | Adresa |
|---|---|---|
| `postgres` | baza (port 5433, jer je 5432 često zauzet lokalnim Postgres-om) | `localhost:5433` |
| `wordpress` + `mariadb` | test WooCommerce prodavnica | `localhost:8080` |
| `mailpit` | hvata sve emailove, ništa ne ide napolje | `localhost:8025` |
| `wpcli` (profil `tools`) | skripte: instalacija, test proizvodi | jednokratno, `run --rm` |
| profil `shop2` | druga prodavnica, samo na zahtev | `localhost:8081` |

```bash
docker compose up -d --wait                                  # baza, prodavnica, Mailpit
docker compose run --rm wpcli bash /scripts/setup.sh         # WooCommerce + test proizvodi + API ključ
dotnet run --project src/Zalihe.Web --launch-profile http    # API na :5131
cd src/web && npm run dev                                    # React na :5173, /api i /hubs idu na :5131 (proxy)
```

Iz WordPress kontejnera aplikacija se vidi kao `host.docker.internal:5131` (pogl. 33: `localhost` u kontejneru je sam kontejner), pa je to adresa za webhook-ove u razvoju.

### Dockerfile: tri faze

```
1. node:24-alpine        package.json + lock → npm ci → src/web → npm run build → dist/
2. dotnet/sdk:10.0       samo *.csproj → dotnet restore → src/ → dotnet publish → /app
3. dotnet/aspnet:10.0    /app + dist kao wwwroot, mkdir /data/keys (vlasnik app), USER $APP_UID, EXPOSE 8080
```

- **Jedan image** sadrži i API i React build: ASP.NET Core servira `wwwroot`, pa su frontend i API na istoj adresi (bez CORS-a, kolačić važi za oba).
- Prvo se kopiraju samo `.csproj` i `package.json`, pa se restore ponavlja samo kad se zavisnosti promene (pogl. 35).
- Folder `/data/keys` se pravi sa vlasnikom `app` pre `USER`: nov volumen preuzima vlasnika foldera, pa aplikacija bez root prava može da piše ključeve.

### Produkcijski compose i Caddy

```yaml
# deploy/docker-compose.yml (izvod)
name: ${COMPOSE_PROJECT_NAME:?Set COMPOSE_PROJECT_NAME in deploy/.env (zalihe-prod or zalihe-dev)}
services:
  app:
    build: { context: .. }
    depends_on: { postgres: { condition: service_healthy } }
    environment:
      ConnectionStrings__Default: Host=postgres;Database=zalihe;Username=zalihe;Password=${POSTGRES_PASSWORD:?}
      Database__MigrateOnStartup: "true"        # nova verzija sama primeni migracije
      ForwardedHeaders__Enabled: "true"          # iza proxy-ja
      DataProtection__KeysPath: /data/keys       # ključevi za šifrovanje preživljavaju deploy
    volumes: [keys:/data/keys]
    expose: ["8080"]                             # bez ports: spolja se ne vidi
    healthcheck:                                 # image nema curl; bash sam otvori TCP vezu
      test: ["CMD", "bash", "-c", "exec 3<>/dev/tcp/localhost/8080 && printf 'GET /health HTTP/1.0\\r\\n\\r\\n' >&3 && grep -q Healthy <&3"]
      start_period: 30s
    logging: { driver: json-file, options: { max-size: 10m, max-file: "5" } }
```

```
# deploy/Caddyfile
{$DOMAIN} {
	encode zstd gzip
	header {
		Strict-Transport-Security "max-age=31536000"
		X-Content-Type-Options nosniff
		Referrer-Policy strict-origin-when-cross-origin
		X-Frame-Options DENY
		-Server
	}
	reverse_proxy app:8080
}
```

- **Ime projekta je obavezno** (`name: ${COMPOSE_PROJECT_NAME:?...}`). Po njemu se zovu kontejneri, volumeni i image, pa beta i dev instanca na istom serveru ne mogu da preuzmu bazu jedna drugoj.
- **Healthcheck bez `curl`-a:** .NET image nema `curl` (pogl. 35), pa `bash` otvori TCP vezu preko `/dev/tcp`, pošalje HTTP zahtev i traži `Healthy` u odgovoru. „Unhealthy” ne sadrži „Healthy” (veliko H), pa provera tada pada.
- **Logovi** se rotiraju (5 × 10 MB po kontejneru): bez toga Docker log jednog dana napuni disk (pogl. 32).
- **Forwarded headers:** aplikacija čita `X-Forwarded-*` i prazni liste pouzdanih proxy-ja (pogl. 37), jer joj port nije dostupan spolja; do nje stiže samo proxy.
- U aplikaciji: `UseHsts` van razvoja, `/health` proverava bazu (`DatabaseHealthCheck`), fajlovi iz `/assets` se keširaju godinu dana, `index.html` nikad.

### Isporuka: CI/CD na svaki push

```
push na main ili dev ──▶ GitHub Actions: dotnet test (Testcontainers), npm ci, test, build, lint
                    ──▶ ako prođe: SSH na server ──▶ "app deploy" za tu granu
                         main → beta instanca, dev → dev instanca; jedan deploy u isto vreme
```

- Workflow (`.github/workflows/deploy.yml`) ima `permissions: contents: read`, `timeout-minutes` i `concurrency: server-deploy`, jer dva build-a odjednom ne staju u memoriju servera (4 GB).
- Deploy se ne izvršava dok ne postoji promenljiva repoa `DEPLOY_HOST`, pa se CI može uključiti pre nego što je server spreman.
- **SSH ključ za CI sme samo jedno:** u `authorized_keys` stoji `restrict,command="/usr/local/bin/lagerko-ci"`. Skripta prima isključivo `beta` ili `dev`; ko dođe do ključa, ne dobija shell. `known_hosts` je u tajni, pa CI proverava da je server pravi.
- Na serveru `git pull --ff-only`, build image-a i `docker compose up -d --wait`; migracije primeni aplikacija pri startu (EF Core od verzije 9 tada zaključava bazu, a radi jedna instanca). Strategija je **recreate** (pogl. 38): nekoliko sekundi zastoja, prihvatljivo za jedan server.

**Stvarni server se razlikuje od postavke u repou.** Server deli još jedna aplikacija, pa HTTPS za sve domene radi **Nginx** sa certbot-om, a ne Caddy; `docker-compose.override.yml` (samo na serveru) isključuje Caddy i objavljuje aplikaciju samo na `127.0.0.1`. Nginx mora da šalje `X-Forwarded-For`, inače aplikacija sve posetioce vidi kao jednu adresu i ograničenje registracije po IP-u važi za sve zajedno. Caddy postavka iz repoa ostaje za lokalnu probu i za samostalan server.

### Backup i povratak

```bash
# deploy/backup.sh (izvod), cron svake noći
"${compose[@]}" exec -T postgres pg_dump -U zalihe -d zalihe --format=custom > "$target/zalihe.dump.part"
mv "$target/zalihe.dump.part" "$target/zalihe.dump"           # neuspeo dump nikad ne izgleda kao gotov
"${compose[@]}" exec -T app tar -C /data -cf - keys > "$target/keys.tar"   # ključevi idu uz bazu
chmod 600 "$target"/*
"${compose[@]}" exec -T postgres pg_restore --list < "$target/zalihe.dump" > /dev/null   # dump je čitljiv
rclone copy "$target" "$BACKUP_REMOTE/$stamp"                   # kopija kod drugog provajdera
```

- **Ključevi i baza zajedno:** bez Data Protection ključeva šifrovani API ključevi prodavnica se ne mogu pročitati, a svi korisnici su odjavljeni.
- Kopija van servera ide šifrovano (rclone `crypt`), a lozinke za nju su i van servera: bez njih backup je neupotrebljiv.
- `restore.sh` vraća backup i pita pre nego što bilo šta promeni. Vraćanje je isprobano (6. 11. 2026., u privremenom Postgres kontejneru): sve tabele su vraćene, a ključevi su u kopiji.

### Proba cele produkcije lokalno

```bash
docker compose -f deploy/docker-compose.yml up -d --build --wait   # https://localhost:8443
```

U `deploy/.env` za probu: `DOMAIN=localhost`, `HTTP_PORT=8081` i `HTTPS_PORT=8443`, jer su 80 i 443 na računaru često zauzeti.

Ista postavka kao produkcija (Caddy sa lokalnim sertifikatom, emailovi u Mailpit preko `host.docker.internal`), da se proxy, keširanje, kolačići i backup provere pre servera.

## Dublje

**Šta bi sledeće popravio (i zašto još nije).** Image se pravi na serveru: jednostavno, ali build traži 1,5–2 GB memorije i usporava server tokom deploy-a. Sledeći korak je build u GitHub Actions-u, image u GHCR sa tagom commit-a, a server samo radi `docker compose pull` (pogl. 38); to donosi i lak rollback na prethodni tag. Zatim: spoljni uptime monitor koji gađa `/health` i alarm, centralni logovi (pogl. 39), a za rast više instanci iza load balancer-a uz migracije kao poseban korak isporuke.

**Zašto dev instanca.** Izmena ide na granu `dev`, automatski stiže na dev adresu, proveri se, pa se spaja u `main`. Migracije se tako prvo izvrše na dev bazi. Pravila: na dev se povezuju samo test prodavnice (ista prodavnica na dve instance znači da obe menjaju njeno stanje) i baza bete se ne kopira na dev.

**Dve aplikacije na jednom serveru.** Plan iz `DEPLOY.md`: jedan proxy za sve domene sa zajedničkom Docker mrežom, jedan Postgres sa bazom i korisnikom po aplikaciji, `mem_limit` po kontejneru (.NET ga poštuje; uz `DOTNET_gcServer: "0"` troši manje memorije) i backup svake baze. Rizik: kad server padne, padaju sve aplikacije, pa je backup na drugom mestu obavezan.

## Lab

1. Kloniraj Zalihe, pokreni lokalni compose i `setup.sh`, pa API i Vite; napravi porudžbinu u test prodavnici i vidi webhook u logu aplikacije.
2. Pokreni probu produkcije (`deploy/docker-compose.yml`) i proveri: `curl -kI https://localhost:8443` (zaglavlja iz Caddyfile-a), `docker compose ps` (healthy), da port 8080 nije dostupan sa domaćina.
3. Pokreni healthcheck komandu ručno (`docker compose exec app bash -c "..."`) i vidi izlazni kod; ugasi bazu i ponovi.
4. Pokreni `backup.sh`, napravi izmenu u aplikaciji, pa `restore.sh`: izmena nestaje, a prijava i dalje važi (ključevi su vraćeni).
5. Pročitaj `.github/workflows/deploy.yml` i nacrtaj put od push-a do nove verzije na serveru; označi gde se proveravaju testovi, ko sme šta na serveru i šta sprečava dva deploy-a odjednom.

**Gotovo je kad:** za svaki fajl u `deploy/` i workflow znaš šta radi i zašto, i možeš na intervjuu da ispričaš put od commit-a do korisnika, sa backup-om i povratkom.

## Pitanja sa intervjua

**P: Kako isporučuješ novu verziju?**
Push na `main` pokrene GitHub Actions: backend testovi sa Testcontainers-om, frontend testovi, build i lint. Ako prođu, CI se preko SSH-a poveže na server ključem koji sme da pokrene samo skriptu za deploy; ona povuče kod, napravi image i restartuje uz čekanje na healthcheck, a aplikacija pri startu primeni migracije. Za `dev` granu isto ide na dev instancu.

**P: Zašto Caddy, a na serveru ipak Nginx?**
Caddy daje automatski HTTPS i jednostavnu konfiguraciju, pa je u repou za samostalan server i lokalnu probu. Stvarni server deli još jedna aplikacija, pa jedan Nginx sa certbot-om radi HTTPS za sve domene, a aplikacija je objavljena samo na `127.0.0.1`. Bitno je da proxy šalje `X-Forwarded-For` i `X-Forwarded-Proto`.

**P: Kako bi vratio podatke posle greške?**
`restore.sh` vraća noćni dump i Data Protection ključeve zajedno; bez ključeva šifrovani API ključevi prodavnica ne mogu da se pročitaju i korisnici su odjavljeni. Backup je šifrovan i kod drugog provajdera, a vraćanje je isprobano, ne samo pravljenje backup-a.

**P: Šta bi poboljšao u isporuci?**
Build image-a u CI-ju umesto na serveru (manje memorije na serveru, image sa tagom commit-a i rollback na prethodni tag), spoljni monitor za `/health` sa alarmom, centralne logove, a za rast više instanci iza load balancer-a i migracije kao poseban korak.

**P: Kako CI dobija pristup serveru, a da ključ ne bude opasan?**
Poseban SSH ključ samo za CI, u GitHub tajni. Na serveru je u `authorized_keys` ograničen sa `restrict,command="..."`, pa može da pokrene samo jednu skriptu, koja prihvata samo ime instance. I `known_hosts` je u tajni, pa CI odbija lažni server.

## Test

### 1. Zašto Dockerfile Zaliha pravi `/data/keys` sa vlasnikom `app` pre naredbe `USER`?
- [ ] Da bi image bio manji
- [x] Nov volumen montiran tu preuzima vlasnika foldera, pa aplikacija bez root prava može da upisuje ključeve
- [ ] Jer Docker ne dozvoljava volumene van `/app`
- [ ] Da bi ključevi bili u image-u
> Posle `USER $APP_UID` aplikacija nije root. Bez pripremljenog foldera volumen bi pripadao root-u i upis ključeva bi pao.

### 2. Kako radi healthcheck aplikacije kad .NET image nema `curl`?
- [ ] Docker sam zna da li je aplikacija zdrava
- [x] `bash` otvori TCP vezu preko `/dev/tcp`, pošalje `GET /health` i traži `Healthy` u odgovoru
- [ ] Healthcheck se preskače
- [ ] Caddy proverava aplikaciju umesto Docker-a
> `grep -q Healthy` vraća 0 samo kad je odgovor `Healthy`; „Unhealthy” ima malo h, pa provera pada.

### 3. Zašto backup Zaliha uvek čuva bazu i Data Protection ključeve zajedno?
- [ ] Ključevi su deo baze
- [x] Bez ključeva šifrovani API ključevi prodavnica ne mogu da se pročitaju, a korisnici su odjavljeni
- [ ] Zbog brzine backup-a
- [ ] Ključevi se ne mogu ponovo napraviti, a baza može
> Vraćena baza bez svojih ključeva ima šifrovane podatke koje niko ne može da dešifruje.

### 4. Šta sme da uradi SSH ključ koji GitHub Actions koristi za deploy?
- [ ] Sve što i root
- [x] Samo da pokrene skriptu za deploy (`restrict,command=...` u `authorized_keys`), koja prima samo ime instance
- [ ] Samo da čita fajlove
- [ ] Da otvori shell bez lozinke
> Ograničen ključ smanjuje štetu ako tajna procuri: nema shell-a ni proizvoljnih komandi.

### 5. Zašto produkcijski compose traži `COMPOSE_PROJECT_NAME`?
- [ ] Zbog lepšeg imena u logovima
- [x] Po njemu se zovu kontejneri, volumeni i image, pa beta i dev na istom serveru ne dele bazu
- [ ] Compose bez njega ne radi uopšte
- [ ] Zbog Caddy sertifikata
> Bez različitog imena projekta druga instanca bi preuzela kontejnere i volumene prve, uključujući bazu.

## Izvori
- [Services: healthcheck (Docker Docs)](https://docs.docker.com/reference/compose-file/services/#healthcheck)
- [Configure ASP.NET Core Data Protection (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/security/data-protection/configuration/overview)
- [What's New in EF Core 9: Protection against concurrent migrations (Microsoft Learn)](https://learn.microsoft.com/en-us/ef/core/what-is-new/ef-core-9.0/whatsnew)
- [pg_dump (PostgreSQL)](https://www.postgresql.org/docs/current/app-pgdump.html)
- [pg_restore (PostgreSQL)](https://www.postgresql.org/docs/current/app-pgrestore.html)
- [Crypt remote (rclone)](https://rclone.org/crypt/)
- [sshd: authorized_keys, command i restrict (OpenBSD manual)](https://man.openbsd.org/sshd.8)
- [Configure ASP.NET Core to work with proxy servers and load balancers (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/proxy-load-balancer)
=====
---
id: 41
subtitle: "ceo DevOps deo na jednom mestu: brza pitanja i odgovori, sa uputnicom na poglavlje"
minutes: 30
---
# 41 Podsetnik: DevOps

Kratki odgovori na pitanja koja se najčešće čuju o Linux-u, mreži, Git-u, Docker-u i isporuci. Broj u zagradi je poglavlje sa punim objašnjenjem. Ako odgovor ne možeš da objasniš primerom iz svog projekta, vrati se na poglavlje.

## Pojmovi

### Linux, mreža, Git

| Pitanje | Odgovor |
|---|---|
| `chmod 600`? | Samo vlasnik čita i piše (fajlovi sa tajnama). (32) |
| Exit kod? | 0 uspeh, ostalo greška; po njemu odlučuju skripte i CI. (32) |
| `set -euo pipefail`? | Prekini na grešci, nedefinisanoj promenljivoj i grešci u pipe-u. (32) |
| SIGTERM ili SIGKILL? | Molba da se proces uredno ugasi / gašenje koje se ne može uhvatiti; `docker stop` šalje SIGTERM, pa posle 10 s SIGKILL. (32) |
| SSH ključ? | Par ključeva: javni na serveru, privatni kod tebe; prijava lozinkom isključena. (32) |
| IP ili port? | Računar / program na njemu. (33) |
| DNS `A` ili `CNAME`? | Ime → IPv4 / ime → drugo ime; TTL je koliko se odgovor kešira. (33) |
| TCP ili UDP? | Pouzdana veza sa redosledom / bez garancija, manje kašnjenja (DNS, HTTP/3 preko QUIC-a). (33) |
| Kako radi HTTPS (TLS 1.3)? | Razmena ključeva u prvoj poruci, pa sertifikat i potpis; simetričan ključ nikad ne putuje mrežom; jedan povratni put. (33) |
| „Connection refused” ili timeout? | Računar dostupan, a na portu niko ne sluša / paketi ne stižu (često firewall). (33) |
| Merge ili rebase? | Čuva istoriju / pravi linearnu sa novim heševima; ne rebase deljene grane. (34) |
| `revert` ili `reset`? | Nov commit koji poništava / pomeranje grane (samo lokalno). (34) |
| Commitovana tajna? | Smatra se procurelom: ključ se odmah menja, brisanje ne briše istoriju. (34) |

### Docker i Compose

| Pitanje | Odgovor |
|---|---|
| Image ili kontejner? | Nepromenljiv šablon / pokrenuta instanca sa slojem za pisanje. (35) |
| Docker ili VM? | Deljen kernel domaćina / ceo svoj OS. (35) |
| Keš slojeva? | Prvo fajlovi zavisnosti i restore, pa kod. (35) |
| Multi-stage build? | SDK samo za build, mali runtime image na kraju. (35) |
| Komentar u Dockerfile-u? | Samo na početku reda; posle naredbe je argument. (35) |
| `CMD` ili `ENTRYPOINT`? | Podrazumevani argumenti / program koji se pokreće; exec oblik da proces dobije SIGTERM. (35) |
| Root u kontejneru? | Ne: `USER $APP_UID` u .NET image-u, chiseled već radi bez root-a. (35) |
| `ports` ili `expose`? | Otvoreno na domaćinu / samo dokumentacija (u mreži se servisi ionako vide). (36) |
| `depends_on`? | Samo redosled; spremnost uz healthcheck i `condition: service_healthy`. (36) |
| Volumen ili bind mount? | Docker upravlja (baza) / folder domaćina (konfiguracija). (36) |
| `down` ili `down -v`? | Gasi kontejnere / gasi i briše volumene, pa i podatke baze. (36) |
| Compose ili Kubernetes? | Jedan server / mnogo servera sa raspoređivanjem i samoizlečenjem, uz mnogo više složenosti. (36) |

### Server, isporuka, produkcija

| Pitanje | Odgovor |
|---|---|
| Reverse proxy? | Ispred aplikacije: TLS terminacija, sertifikati, zaglavlja, raspoređivanje. (37) |
| HSTS? | Browser N sekundi otvara domen samo preko HTTPS-a. (37) |
| `X-Forwarded-Proto`? | Originalna šema iza proxy-ja; čita se samo od pouzdanog proxy-ja (`KnownProxies`/`KnownIPNetworks`). (37) |
| Docker i `ufw`? | Objavljeni portovi zaobilaze `ufw`; baza bez `ports` ili na `127.0.0.1`. (37) |
| CI ili CD? | Automatski build i testovi / automatska priprema ili isporuka verzije koja je prošla. (38) |
| Tag image-a? | Heš commit-a ili verzija, ne samo `latest`; rollback je prethodni tag. (38) |
| Blue-green ili canary? | Dve verzije pa prebacivanje / postepeno za deo korisnika. (38) |
| Expand / contract? | Šema koja radi i sa starom i sa novom verzijom; stara kolona se briše tek u sledećem izdanju. (38) |
| Tajne u CI-ju? | Secrets i environment, minimalna `permissions`; nikad u YAML-u ni u image-u. (38) |
| Logovi, metrike, tragovi? | Detalj događaja / brojevi kroz vreme i alarmi / put zahteva; povezuje ih trace ID. (39) |
| Liveness ili readiness? | Živ (inače restart) / spreman za saobraćaj; baza ide u readiness. (39) |
| Backup 3-2-1? | Tri kopije, dva medija, jedna van lokacije; važi tek kad je vraćanje isprobano. (39) |
| RPO ili RTO? | Koliko podataka smeš da izgubiš / koliko dugo smeš da budeš dole. (39) |
| Put commit-a u Zalihama? | Push → testovi u GitHub Actions-u → SSH ključ ograničen na skriptu → build, restart, healthcheck, migracije pri startu. (40) |

### Kako odgovarati

1. **Definicija u jednoj rečenici**, pa **primer iz projekta** („u Zalihama aplikacija nema objavljen port, pa sme da veruje zaglavljima od proxy-ja”).
2. **Kompromis**: šta si svesno odložio i zašto („image se pravi na serveru; sledeći korak je build u CI-ju i GHCR”).
3. **Incident**: prvo vrati uslugu (rollback), pa traži uzrok; posle kratak postmortem bez traženja krivca.

## Dublje

**Najčešće greške u DevOps delu (i šta reći umesto njih).**
- Baza sa `ports: 5432:5432` na serveru → bez `ports`, servisi se vide po imenu u Docker mreži.
- `latest` u produkciji → tag commit-a, da se zna šta radi i kako se vraća.
- Lozinka u `docker-compose.yml` ili image-u → `.env` van Git-a, tajne u CI-ju.
- Backup koji nikad nije vraćen → proba vraćanja na odvojenu bazu.
- Migracija koja preimenuje kolonu u jednom koraku → expand/contract.
- `kill -9` kao prvi korak → SIGTERM i uredno gašenje; ENTRYPOINT u exec obliku.

**Šta je novo, da ne zvučiš zastarelo (stanje: novembar 2026).** .NET 10 image-i na Ubuntu 24.04, port 8080 i korisnik `app`; PostgreSQL 19 (novembar 2026.) i nova putanja volumena od verzije 18 (`/var/lib/postgresql`); `KnownIPNetworks` umesto `KnownNetworks` u .NET 10; GitHub akcije `checkout@v7`, `setup-dotnet@v6`, `setup-node@v7`; Node 24 LTS; Let's Encrypt sertifikati sa 90 na 64 dana (februar 2027.) pa na 45 (februar 2028.); Git 2.56 (Git 3.0 sa `main` i SHA-256 još nije izašao).

## Lab

1. Pokrij desnu kolonu tabela i odgovori naglas na svako pitanje; označi ona gde zastaneš.
2. Za svako označeno pitanje otvori poglavlje iz zagrade i napiši odgovor svojim rečima sa jednim primerom iz svog projekta.
3. Za 2 minuta ispričaj put jednog commit-a do produkcije u svom projektu, uključujući šta se dešava kad nešto pukne.

**Gotovo je kad:** na svako pitanje iz tabela odgovaraš za manje od 30 sekundi, sa primerom.

## Pitanja sa intervjua

**P: Kako bi opisao put koda od commit-a do produkcije?**
Push pokrene CI: build, testovi, pa image sa tagom commit-a ide u registry. Deploy korak na serveru povuče taj image i pokrene ga (npr. docker compose up -d), migracije se primene, health check potvrdi da radi, a reverse proxy sa HTTPS-om šalje saobraćaj. Rollback je pokretanje prethodnog taga.

**P: Šta radiš kad se produkcija sruši u 2 noću?**
Prvo vratiš uslugu (rollback ili restart), pa tek onda tražiš uzrok. Pogledaš logove, metrike i šta je poslednje pušteno. Posle napišeš kratak postmortem bez traženja krivca: šta se desilo, zašto, i šta menjaš da se ne ponovi.

**P: Koje komande najčešće koristiš pri otklanjanju problema na serveru?**
`docker ps -a`, `docker logs -f`, `docker compose ps`, `df -h` (disk), `free -m` (memorija), `top` ili `htop`, `ss -ltnp` (portovi), `curl -v` (da li odgovara), `journalctl -u servis`.

**P: Koje su najčešće DevOps greške koje vidiš u projektima?**
Baza objavljena na portu servera (Docker zaobilazi `ufw`), `latest` tag u produkciji (ne zna se šta radi ni kako se vraća), tajne u compose fajlu ili image-u, backup koji nikad nije vraćen, migracija koja u jednom koraku preimenuje kolonu dok stara verzija još radi i `ENTRYPOINT` u shell obliku, pa aplikacija ne dobija SIGTERM.

## Test

### 1. Aplikacija ne odgovara posle deploy-a. Šta je prvi korak?
- [ ] Prepisati kod
- [x] Vratiti prethodnu verziju, pa istražiti uzrok
- [ ] Obrisati bazu
- [ ] Čekati da proradi sama
> Prvo se vraća usluga korisnicima, a uzrok se traži bez pritiska.

### 2. Server prijavljuje greške pri upisu fajlova. Koja komanda brzo proverava zauzeće diska?
- [ ] `free -m`
- [x] `df -h`
- [ ] `top`
- [ ] `ls -la`
> df pokazuje slobodan prostor po particiji. Česti krivci su logovi i stari Docker image-i (`docker system df`).

### 3. Kako proveravaš da li API na serveru odgovara, bez pregledača?
- [ ] `ping api`
- [x] `curl -v http://localhost:8080/health`
- [ ] `ls /api`
- [ ] `git status`
> curl šalje pravi HTTP zahtev i pokazuje status i zaglavlja. ping proverava samo mrežnu dostupnost.

### 4. Šta je postmortem „bez krivca” (blameless)?
- [ ] Izveštaj koji imenuje krivca
- [x] Analiza incidenta koja traži uzroke u sistemu i procesu, ne u ljudima
- [ ] Brisanje logova posle incidenta
- [ ] Izveštaj koji se ne piše
> Kad ljudi ne strahuju od kazne, iskreno kažu šta se desilo, pa tim stvarno popravi proces.

### 5. Šta je razlog da se tajne ne stavljaju u Docker image?
- [ ] Image bi bio veći
- [x] Image se deli i čuva u registry-ju, pa bi tajna bila dostupna svakome ko ga preuzme
- [ ] Docker ne podržava tajne
- [ ] Usporava pokretanje
> Tajne se ubacuju pri pokretanju (promenljive okruženja, secrets). Image treba da bude isti za sva okruženja.

## Izvori
- [Docker Docs](https://docs.docker.com/)
- [GitHub Actions documentation (GitHub Docs)](https://docs.github.com/en/actions)
- [Host and deploy ASP.NET Core (Microsoft Learn)](https://learn.microsoft.com/en-us/aspnet/core/host-and-deploy/)
- [The Twelve-Factor App](https://12factor.net/)
