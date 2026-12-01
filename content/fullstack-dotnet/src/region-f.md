=====
---
id: "F1"
region: "F"
level: "ANGULAR"
title: "Angular osnove"
subtitle: "CLI, komponente, šabloni, @if/@for, signali, input/output, DI, rutiranje; poređenje sa React-om"
minutes: 60
---
# F1 Angular osnove

U oglasima za .NET full stack pozicije frontend je otprilike podjednako React i **Angular**, a u velikim firmama (banke, osiguranja, outsourcing za Nemačku i Skandinaviju) Angular je često prvi izbor. Razlog: Angular je ceo okvir sa jasnim pravilima (rutiranje, HTTP, forme, DI, testovi), pa veliki timovi pišu sličan kod, a programeru iz C#-a su poznati klase, TypeScript, dekoratori i dependency injection. Ovo poglavlje uči Angular preko onoga što već znaš iz React-a (vodič, Deo III). Sav kod je pokrenut na **Angular 22.3** (aktuelna verzija).

## Pojmovi

### Projekat

```bash
npx @angular/cli@22 new zalihe        # pita za stil i SSR; --defaults prihvata podrazumevano
cd zalihe && npx ng serve             # razvojni server na http://localhost:4200
npx ng generate component proizvod-kartica   # skraćeno: ng g c proizvod-kartica
npx ng build                          # produkcija u dist/
npx ng test                           # Vitest
```

Šta nov projekat donosi u verziji 22 (provereno na generisanom projektu):
- **nema `zone.js`**: Angular je „zoneless” podrazumevano od verzije 21;
- komponente su **samostalne** (standalone), bez `NgModule`-a i bez `standalone: true`;
- testovi rade na **Vitest**-u sa jsdom-om (Karma više nije podrazumevana);
- TypeScript 6.0, strogi režim.

### Komponenta

```typescript
import { Component, input, output } from '@angular/core';
import { Proizvod } from './proizvod';

@Component({
  selector: 'app-proizvod-kartica',
  template: `
    <article [class.nema]="proizvod().kolicina === 0">
      <h3>{{ proizvod().naziv }} <small>{{ proizvod().sifra }}</small></h3>
      <p>Na stanju: {{ proizvod().kolicina }}</p>
      <button type="button" (click)="prodaj.emit(proizvod().id)" [disabled]="proizvod().kolicina === 0">Prodaj</button>
    </article>`,
})
export class ProizvodKartica {
  readonly proizvod = input.required<Proizvod>();   // kao props u React-u, ali signal: čita se sa ()
  readonly prodaj = output<number>();               // događaj ka roditelju, kao callback prop onProdaj
}
```

Upotreba: `<app-proizvod-kartica [proizvod]="p" (prodaj)="prodato.set($event)" />`.

### Sintaksa šablona

| Angular | Značenje | React |
|---|---|---|
| `{{ izraz }}` | tekst | `{izraz}` |
| `[disabled]="uslov"` | vezivanje svojstva | `disabled={uslov}` |
| `(click)="metoda()"` | događaj | `onClick={metoda}` |
| `[class.nema]="uslov"` | klasa po uslovu | `className={uslov ? 'nema' : ''}` |
| `@if (x) { … } @else { … }` | uslov | `{x ? … : …}` |
| `@for (p of lista; track p.id) { … } @empty { … }` | lista | `lista.map(p => <… key={p.id}>)` |
| `@switch (x) { @case (1) { … } }` | grananje | `switch` u funkciji |
| `#ime` na elementu | referenca u šablonu | `useRef` |

`track` u `@for` je obavezan i ima istu ulogu kao `key` u React-u (vodič pogl. 23): po njemu Angular zna koji element je isti posle promene liste. Stari `*ngIf` i `*ngFor` i dalje rade, pa ćeš ih viđati u postojećem kodu, ali nov kod koristi `@if` i `@for`.

### Signali: stanje

```typescript
import { Component, computed, signal } from '@angular/core';

export class ProizvodiStrana {
  readonly samoNaStanju = signal(false);                       // kao useState
  readonly proizvodi = signal<Proizvod[]>([]);
  readonly prikazani = computed(() =>                          // kao useMemo, ali zavisnosti se prate same
    this.samoNaStanju() ? this.proizvodi().filter(p => p.kolicina > 0) : this.proizvodi());

  prebaci() { this.samoNaStanju.update(v => !v); }             // set(x) ili update(fn)
}
```

Signal je vrednost koja zna ko je čita. Kad se promeni, Angular osvežava samo šablone i `computed` vrednosti koje ga koriste. Za razliku od React-a, komponenta se **ne izvršava ponovo** pri promeni (konstruktor i polja se prave jednom), pa nema stale closure problema ni niza zavisnosti kao u `useEffect`/`useMemo` (vodič pogl. 24 i 46).

### Servisi i dependency injection

```typescript
@Injectable({ providedIn: 'root' })          // jedan primerak za celu aplikaciju (singleton)
export class ProizvodiApi {
  private readonly http = inject(HttpClient);
  pretraga(q: string) { return this.http.get<Proizvod[]>('/api/proizvodi', { params: { q } }); }
}

export class Pretraga {
  private readonly api = inject(ProizvodiApi);   // isti princip kao konstruktor u ASP.NET Core-u (vodič pogl. 9)
}
```

Angular ima pravi DI kontejner kao ASP.NET Core: servis se registruje (`providedIn: 'root'` ili `providers: [...]`), a komponenta ga traži preko `inject()` ili konstruktora. React nema DI; najbliže su Context i custom hookovi (vodič pogl. 25).

### Rutiranje

```typescript
// app.routes.ts
export const routes: Routes = [
  { path: '', loadComponent: () => import('./proizvodi-strana').then(m => m.ProizvodiStrana) },
  { path: 'novi', canActivate: [prijavljenGuard], loadComponent: () => import('./novi-proizvod').then(m => m.NoviProizvod) },
  { path: 'prijava', loadComponent: () => import('./prijava').then(m => m.Prijava) },
  { path: '**', redirectTo: '' },
];

// guard je obična funkcija
export const prijavljenGuard: CanActivateFn = () =>
  inject(Sesija).token() ? true : inject(Router).parseUrl('/prijava');

// app.config.ts
export const appConfig: ApplicationConfig = {
  providers: [provideRouter(routes, withComponentInputBinding()), provideHttpClient(withInterceptors([authInterceptor]))],
};
```

`loadComponent` pravi lenji deo kao `React.lazy` (vodič pogl. 28): u build-u lab-a je svaka stranica dobila svoj fajl. `withComponentInputBinding()` prosleđuje parametre rute (`/proizvodi/:id`) direktno u `input()` komponente. U šablonu: `<a routerLink="/novi">` i `<router-outlet />`.

## Dublje

**Angular i React: kako odgovoriti na „koji je bolji”.**

| | Angular | React |
|---|---|---|
| Šta je | ceo okvir (rutiranje, HTTP, forme, DI, testovi, CLI) | biblioteka za UI; ostalo biraš (React Router, TanStack Query…) |
| Šabloni | HTML sa Angular sintaksom, odvojen od klase | JSX, JavaScript i markup zajedno |
| Stanje i osvežavanje | signali; osvežava se tačno ono što zavisi od promene | ponovno izvršavanje komponente i poređenje virtuelnog DOM-a |
| DI | ugrađen, hijerarhijski | nema; Context i hookovi |
| Konzistentnost u velikom timu | visoka (okvir propisuje strukturu) | zavisi od dogovora tima |
| Krivulja učenja | strmija (više pojmova) | blaža na početku |

Dobar odgovor ne bira stranu: Angular je jak za velike poslovne aplikacije i timove koji žele jedan propisan način, React za fleksibilnost i veliki ekosistem. Za .NET programera Angular je blizak po načinu razmišljanja (klase, DI, TypeScript, jasni slojevi).

**Životni ciklus.** `constructor` (samo DI i polja), `ngOnInit` (prvi put kad su ulazi postavljeni; za starije `@Input()`), `ngOnDestroy` (čišćenje; danas češće `inject(DestroyRef).onDestroy(...)` ili `takeUntilDestroyed()`). Sa signalima i `computed` većina logike iz `ngOnChanges` više nije potrebna.

**Change detection danas.** Ranije je `zone.js` presretao svaki događaj, tajmer i HTTP odgovor i posle toga proveravao celo stablo komponenti. Od verzije 21 Angular je podrazumevano bez zone: osvežavanje pokreću signali, događaji u šablonu, `async` pipe i `markForCheck()`. Od verzije 22 je i strategija **OnPush podrazumevana** za komponente (stara „proveri uvek” se sada zove `ChangeDetectionStrategy.Eager`, a ime `Default` je zastarelo). Posledica za stari kod: ako komponenta menja obično polje iz `setTimeout`-a ili iz pretplate bez signala, ekran se neće osvežiti. Lek je signal umesto običnog polja.

**Projekcija sadržaja.** `<ng-content />` u šablonu je mesto za sadržaj koji roditelj stavi između tagova, isto što i `children` u React-u. Imenovani slotovi: `<ng-content select="[naslov]" />`.

**Pipe-ovi.** Funkcije za prikaz u šablonu: `{{ cena | currency:'RSD' }}`, `{{ datum | date:'dd.MM.yyyy.' }}`. Čisti pipe se ponovo računa samo kad se ulaz promeni, pa je bolji od poziva metode u šablonu.

## Lab

1. `npx @angular/cli@22 new zalihe --defaults` i pregledaj `package.json` (nema `zone.js`), `app.config.ts` i `app.ts` (nema `standalone`).
2. Napravi `ProizvodKartica` sa `input.required` i `output`, i stranu sa listom preko `@for` i `track`, praznim stanjem `@empty` i filterom „samo na stanju” kao `computed`.
3. Napravi servis `ProizvodiApi` sa `inject(HttpClient)` i registruj `provideHttpClient()` u `app.config.ts`.
4. Dodaj tri lenje rute, `prijavljenGuard` koji bez tokena vraća na `/prijava`, i proveri u `ng build` izlazu da je svaka strana poseban fajl.
5. Uporedi sa React verzijom iste strane iz vodiča (pogl. 23–26): zapiši tri razlike u pisanju i jednu u ponašanju (ponovno izvršavanje komponente).

**Gotovo je kad:** `ng build` prolazi sa lenjim delovima po stranici, filter radi bez ponovnog učitavanja, i umeš da objasniš razliku između signala i `useState`.

## Pitanja sa intervjua

**P: Koja je razlika između Angular-a i React-a?**
Angular je ceo okvir sa rutiranjem, HTTP-om, formama, DI-jem i CLI-jem, i propisuje strukturu; React je biblioteka za UI, a ostalo se bira. Angular koristi šablone i signale (osvežava tačno ono što zavisi od promene), React JSX i ponovno izvršavanje komponente. Angular je dobar za velike timove i dugovečne poslovne aplikacije, React za fleksibilnost.

**P: Šta su signali u Angular-u?**
Reaktivne vrednosti: `signal()` za stanje, `computed()` za izvedene vrednosti i `effect()` za sporedne efekte. Angular prati ko čita koji signal i osvežava samo te delove. Zato više ne treba `zone.js` i nema nizova zavisnosti kao u React hookovima.

**P: Kako komponente razmenjuju podatke?**
Roditelj ka detetu preko `input()`, dete ka roditelju preko `output()` (događaj), a nepovezane komponente preko zajedničkog servisa sa signalima koji se ubacuje kroz DI.

**P: Šta je standalone komponenta?**
Komponenta koja sama navodi šta koristi (`imports: [...]`) i ne pripada `NgModule`-u. Od verzije 19 je podrazumevana, pa se `standalone: true` više ne piše. Moduli i dalje postoje u starijem kodu.

**P: Čemu služi `track` u `@for`?**
Da Angular prepozna isti element posle promene liste i ne pravi DOM ponovo; obavezan je. Ista uloga kao `key` u React-u, a za `track` se bira stabilan id, ne indeks.

## Test

### 1. Šta Angular 22 projekat podrazumevano NE sadrži?
- [ ] Router
- [ ] HttpClient
- [x] `zone.js`
- [ ] TypeScript
> Od verzije 21 Angular je podrazumevano bez zone; osvežavanje pokreću signali i događaji.

### 2. Kako se čita vrednost signala `samoNaStanju` u šablonu?
- [ ] `{{ samoNaStanju }}`
- [x] `{{ samoNaStanju() }}`
- [ ] `{{ samoNaStanju.value }}`
- [ ] `{{ $samoNaStanju }}`
> Signal je funkcija; poziv je i čitanje i prijava na promene.

### 3. Šta je Angular ekvivalent React `key` atributa u listi?
- [ ] `[id]`
- [ ] `#ref`
- [ ] `trackBy` u komponenti
- [x] `track` u `@for`
> `@for (p of lista; track p.id)`; bez `track` se blok ne kompajlira.

### 4. Kako dete javlja roditelju da je kliknuto „Prodaj”?
- [ ] Menja roditeljev signal direktno
- [x] Preko `output()` i `emit()`, a roditelj sluša sa `(prodaj)="…"`
- [ ] Preko `input()`
- [ ] Preko `localStorage`
> Podaci idu nadole kroz `input`, događaji nagore kroz `output`.

### 5. Šta je razlika u izvršavanju između Angular komponente sa signalima i React komponente?
- [ ] Nema razlike
- [ ] Angular komponenta se izvršava pri svakom kliku
- [x] Angular klasa se pravi jednom, a osvežavaju se samo delovi šablona koji čitaju promenjen signal
- [ ] React ne osvežava ekran bez `zone.js`
> React ponovo poziva funkciju komponente; Angular prati zavisnosti signala.

## Izvori
- [Angular: What is Angular?](https://angular.dev/overview)
- [Angular: Components](https://angular.dev/guide/components)
- [Angular: Control flow (@if, @for, @switch)](https://angular.dev/guide/templates/control-flow)
- [Angular: Signals](https://angular.dev/guide/signals)
- [Angular: Dependency injection](https://angular.dev/guide/di)
- [Angular: Routing](https://angular.dev/guide/routing)
- [Angular: Zoneless](https://angular.dev/guide/zoneless)
- [Angular: Release schedule i verzije](https://angular.dev/reference/releases)
=====
---
id: "F2"
region: "F"
level: "ANGULAR"
title: "Angular: podaci, RxJS i forme"
subtitle: "HttpClient, interceptori, httpResource, RxJS operatori, Signal Forms i Reactive Forms, testovi"
minutes: 60
---
# F2 Angular: podaci, RxJS i forme

Posle osnova (F1), intervju za Angular skoro uvek ide na tri teme: kako se dovlače podaci (HttpClient i RxJS), kako se prave forme i kako se to testira. U starijem Angular kodu (koga u firmama ima najviše) sve je **RxJS**: tokovi, operatori, pretplate. Nov kod sve više koristi **signale**: `httpResource` i Signal Forms (stabilne od verzije 22). Treba znati oba sveta i kako se spajaju. Primeri su pokrenuti u Angular 22.3 sa Vitest testovima.

## Pojmovi

### HttpClient i Observable

```typescript
@Injectable({ providedIn: 'root' })
export class ProizvodiApi {
  private readonly http = inject(HttpClient);
  pretraga(q: string): Observable<Proizvod[]> {
    return this.http.get<Proizvod[]>('/api/proizvodi', { params: { q } });
  }
  dodaj(p: Omit<Proizvod, 'id'>): Observable<Proizvod> {
    return this.http.post<Proizvod>('/api/proizvodi', p);
  }
}
```

`HttpClient` vraća **Observable**: zahtev se ne šalje dok se neko ne pretplati (`subscribe`, `async` pipe, `toSignal`, `firstValueFrom`). To je najčešće iznenađenje za početnike: „pozvao sam `dodaj()` i ništa se ne desi”. Od verzije 22 `HttpClient` ispod koristi `fetch`; stari `XMLHttpRequest` se uključuje sa `provideHttpClient(withXhr())`, što treba samo za praćenje napretka slanja fajla (`fetch` ne javlja upload progress).

### Interceptor

```typescript
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(Sesija).token();
  return next(token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req);
};
// app.config.ts: provideHttpClient(withInterceptors([authInterceptor]))
```

Interceptor je middleware za HTTP pozive na klijentu (vodič pogl. 10 za serversku stranu): token, jezik, logovanje, globalna obrada 401. Zahtev je nepromenljiv, pa se menja kopija (`req.clone`).

### httpResource: podaci kao signal

```typescript
export class ProizvodiStrana {
  readonly samoNaStanju = signal(false);
  readonly proizvodi = httpResource<Proizvod[]>(() => '/api/proizvodi', { defaultValue: [] });
  readonly prikazani = computed(() =>
    this.samoNaStanju() ? this.proizvodi.value().filter(p => p.kolicina > 0) : this.proizvodi.value());
}
```

```html
@if (proizvodi.isLoading()) { <p>Učitavanje…</p> }
@else if (proizvodi.error()) { <p role="alert">Greška pri učitavanju</p> }
@else { @for (p of prikazani(); track p.id) { <app-proizvod-kartica [proizvod]="p" /> } }
```

`httpResource` je GET kao signal: `value()`, `isLoading()`, `error()`, `reload()`. Ako funkcija sa URL-om čita neki signal (npr. `() => '/api/proizvodi/' + id()`), zahtev se ponavlja kad se on promeni, a prethodni se otkazuje. Ideja je ista kao TanStack Query (vodič pogl. 25), samo bez keša među komponentama. Namenjen je za **čitanje**; upis (POST, PUT) i dalje ide preko `HttpClient`-a.

### RxJS: tokovi kroz vreme

Pretraga dok korisnik kuca je klasičan RxJS zadatak:

```typescript
export class Pretraga {
  private readonly api = inject(ProizvodiApi);
  readonly upit = signal('');
  readonly rezultati = toSignal(
    toObservable(this.upit).pipe(
      debounceTime(300),          // čekaj 300 ms tišine
      distinctUntilChanged(),     // isti upit ne šalji ponovo
      switchMap(q => this.api.pretraga(q)),   // nov upit OTKAZUJE prethodni zahtev
    ),
    { initialValue: [] });
}
```

| Operator | Kad |
|---|---|
| `map`, `filter` | kao za niz |
| `debounceTime` | čekaj da se unos smiri (pretraga, automatsko čuvanje) |
| `switchMap` | novi zahtev otkazuje stari (pretraga): rešava trku odgovora |
| `mergeMap` | svi zahtevi paralelno (nezavisni upisi) |
| `concatMap` | jedan po jedan, redom (redosled je bitan) |
| `exhaustMap` | ignoriši nove dok traje tekući (dvostruki klik na „Sačuvaj”) |
| `catchError`, `retry` | obrada greške, ponovni pokušaj |
| `combineLatest`, `forkJoin` | spajanje više tokova; `forkJoin` kao `Promise.all` |

U testu iz lab-a drugi upit je otkazao prvi zahtev (`cancelled === true`), a stigao je samo rezultat poslednjeg. Bez `switchMap`-a (npr. sa `mergeMap`) sporiji stari odgovor bi mogao da stigne posle novog i prikaže pogrešne rezultate.

**Signal ili Observable?** Signal je **vrednost sada** (stanje, prikaz), Observable je **niz događaja kroz vreme** (unos, WebSocket, otkazivanje, kombinovanje). Most: `toSignal(obs$)` i `toObservable(signal)` iz `@angular/core/rxjs-interop`.

### Forme: Signal Forms (nov kod)

```typescript
import { form, FormField, min, minLength, required, submit } from '@angular/forms/signals';

@Component({
  imports: [FormField],
  template: `
    <form (submit)="$event.preventDefault(); sacuvaj()">
      <label>Šifra <input [formField]="f.sifra"></label>
      @if (f.sifra().touched() && f.sifra().invalid()) { <span>Šifra je obavezna</span> }
      <label>Naziv <input [formField]="f.naziv"></label>
      <label>Količina <input type="number" [formField]="f.kolicina"></label>
      <button type="submit" [disabled]="f().invalid()">Sačuvaj</button>
    </form>`,
})
export class NoviProizvod {
  private readonly api = inject(ProizvodiApi);
  readonly model = signal({ sifra: '', naziv: '', kolicina: 0 });   // jedini izvor istine
  readonly f = form(this.model, (s) => {
    required(s.sifra, { message: 'Šifra je obavezna' });
    minLength(s.naziv, 2);
    min(s.kolicina, 0);
  });

  sacuvaj() {
    return submit(this.f, async () => {
      await firstValueFrom(this.api.dodaj(this.model()));
      return undefined;            // bez grešaka sa servera
    });
  }
}
```

Model je običan signal sa objektom, `form()` od njega pravi stablo polja (`f.sifra()`, `f.naziv()`) sa stanjem `value`, `valid`, `invalid`, `touched`, `errors()`, a `[formField]` povezuje input u oba smera. Pravila (`required`, `minLength`, `min`, `pattern`, `email`, `validate` za sopstvena) su u jednoj funkciji, kao FluentValidation ili Zod (vodič pogl. 27). `submit` označava sva polja kao dodirnuta i poziva akciju samo ako je forma ispravna.

## Dublje

**Reactive Forms (postojeći kod).** U većini aplikacija koje ćeš zateći forme su `ReactiveFormsModule`:

```typescript
readonly forma = inject(FormBuilder).nonNullable.group({
  sifra: ['', Validators.required],
  naziv: ['', [Validators.required, Validators.minLength(2)]],
  kolicina: [0, Validators.min(0)],
});
// šablon: <form [formGroup]="forma"> <input formControlName="sifra"> …
// vrednost: this.forma.getRawValue(); promene: this.forma.valueChanges (Observable)
```

Razlika: Reactive Forms drže stanje u `FormGroup`/`FormControl` objektima i promene objavljuju kao Observable; Signal Forms drže stanje u tvom signalu i sve je signal. Template-driven forme (`ngModel`) su treća, najstarija varijanta, za jednostavne forme.

**Curenje pretplata.** `subscribe` u komponenti bez odjave ostavlja pretplatu živu i posle uništenja komponente (curenje memorije, dupli pozivi). Načini da se izbegne, od najboljeg: `toSignal` ili `async` pipe (sami se odjavljuju), `takeUntilDestroyed()`, ručno `unsubscribe` u `ngOnDestroy`. HTTP Observable se sam završava posle odgovora, pa je problem najveći kod beskonačnih tokova (`interval`, `valueChanges`, WebSocket).

**`effect()` umereno.** `effect` pokreće kod kad se pročitani signali promene (logovanje, sinhronizacija sa `localStorage`, ručni DOM). Ne koristi ga da postaviš drugi signal iz prvog: za to je `computed` (ili `linkedSignal` kad izvedena vrednost sme i ručno da se menja). Isti savet kao „ne treba ti `useEffect`” u React-u (vodič pogl. 24).

**Testovi u Angular-u.** `TestBed` pravi okruženje sa DI-jem, `provideHttpClientTesting()` zamenjuje mrežu, a `HttpTestingController` hvata zahteve i odgovara na njih:

```typescript
TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
const http = TestBed.inject(HttpTestingController);
const fixture = TestBed.createComponent(ProizvodiStrana);
TestBed.tick();                                             // pokreni efekte i resurse
http.expectOne('/api/proizvodi').flush(PROIZVODI);           // odgovori na zahtev
await fixture.whenStable();
expect(fixture.nativeElement.querySelectorAll('app-proizvod-kartica').length).toBe(2);
afterEach(() => http.verify());                              // nijedan neočekivan zahtev
```

Zamka nađena u lab-u: `await fixture.whenStable()` **pre** odgovora na zahtev čeka zauvek, jer je `httpResource` nedovršen posao koji drži aplikaciju „nestabilnom”; test istekne posle 5 s. Redosled je: `TestBed.tick()`, odgovor (`flush`), pa `whenStable()`. Za tajmere (debounce) Vitest ima `vi.useFakeTimers()` i `vi.advanceTimersByTime(300)`.

**Stanje aplikacije.** Za malu i srednju aplikaciju dovoljan je servis sa signalima (`providedIn: 'root'`) koji izlaže `readonly` signale i metode za izmenu. Veće aplikacije koriste **NgRx** (Redux obrazac: akcije, reduceri, efekti) ili lakši **NgRx SignalStore**. U oglasima se NgRx često traži, pa je dobro znati bar ideju: jednosmeran tok podataka, stanje se menja samo preko akcija.

## Lab

1. U projekat iz F1 dodaj `authInterceptor` i proveri testom sa `HttpTestingController` da zahtev nosi `Authorization` zaglavlje.
2. Zameni ručno učitavanje liste sa `httpResource` i prikaži sva tri stanja (učitavanje, greška, podaci).
3. Napravi pretragu sa `debounceTime(300)`, `distinctUntilChanged` i `switchMap`; testom sa `vi.useFakeTimers()` dokaži da drugi upit otkazuje prvi zahtev. Zameni `switchMap` sa `mergeMap` i pogledaj šta test kaže.
4. Napravi formu „Novi proizvod” sa Signal Forms (`required`, `minLength`, `min`) i `submit`; zatim istu formu sa Reactive Forms i uporedi kod.
5. Namerno napiši test koji radi `await fixture.whenStable()` pre `flush`-a i pročitaj grešku, pa ga popravi.

**Gotovo je kad:** `ng test` prolazi sa testovima za interceptor, listu, pretragu i formu, i umeš da objasniš kad `switchMap`, a kad `exhaustMap`.

## Pitanja sa intervjua

**P: Razlika između `switchMap`, `mergeMap`, `concatMap` i `exhaustMap`?**
Sva četiri pretvaraju vrednost u nov Observable (npr. HTTP poziv). `switchMap` otkazuje prethodni (pretraga), `mergeMap` pušta sve paralelno, `concatMap` ih izvršava redom jedan po jedan, a `exhaustMap` ignoriše nove dok traje tekući (dvostruki klik na dugme).

**P: Zašto se HTTP zahtev ne pošalje kad pozovem `http.get()`?**
Observable je lenj: izvršava se tek kad se neko pretplati (`subscribe`, `async` pipe, `toSignal`, `firstValueFrom`). Svaka nova pretplata šalje nov zahtev.

**P: Signali ili RxJS?**
Signali za stanje i prikaz (vrednost sada), RxJS za događaje kroz vreme (debounce, otkazivanje, WebSocket, kombinovanje tokova). Spajaju se sa `toSignal` i `toObservable`. Nov kod podrazumevano ide na signale, a RxJS ostaje tamo gde je vreme bitno.

**P: Kako sprečavaš curenje memorije zbog pretplata?**
Ne pretplaćujem se ručno kad ne moram: `toSignal` ili `async` pipe. Kad moram, `takeUntilDestroyed()`. Posebno pazim na beskonačne tokove kao što su `interval`, `valueChanges` i WebSocket.

**P: Reactive Forms ili Signal Forms?**
U postojećem kodu Reactive Forms, jer su standard godinama. Za novi kod od Angular-a 22 Signal Forms: stanje je moj signal, validacija je deklarativna u jednoj funkciji, i sve se lepo uklapa sa ostatkom aplikacije na signalima.

## Test

### 1. Pretraga šalje zahtev pri svakom kucanju, a stari odgovor ponekad stigne posle novog. Koji operator to rešava?
- [ ] `mergeMap`
- [ ] `concatMap`
- [x] `switchMap`
- [ ] `map`
> `switchMap` otkazuje prethodni unutrašnji Observable kad stigne nova vrednost.

### 2. Šta se dešava posle `this.http.post(url, body)` bez pretplate?
- [ ] Zahtev se šalje odmah
- [x] Ništa: Observable je lenj dok se neko ne pretplati
- [ ] Zahtev se šalje dva puta
- [ ] Baca se izuzetak
> HTTP Observable je „hladan”: svaka pretplata pokreće nov zahtev, a bez nje nema zahteva.

### 3. Koji operator sprečava dvostruko slanje forme kad korisnik brzo klikne dvaput?
- [ ] `switchMap`
- [ ] `mergeMap`
- [ ] `debounceTime`
- [x] `exhaustMap`
> Dok tekući zahtev traje, nove vrednosti se ignorišu.

### 4. Za šta je `httpResource` namenjen?
- [x] Za čitanje (GET) podataka kao signala sa stanjima učitavanja i greške
- [ ] Za POST i PUT
- [ ] Za WebSocket
- [ ] Za keširanje među komponentama
> Upisi i dalje idu preko `HttpClient`-a; `httpResource` ponavlja GET kad se promene signali u URL-u.

### 5. Test komponente sa `httpResource`-om visi i istekne. Šta je najverovatniji uzrok?
- [ ] Nedostaje `zone.js`
- [ ] Pogrešan selektor komponente
- [x] `await fixture.whenStable()` je pozvan pre nego što je test odgovorio na HTTP zahtev
- [ ] `HttpTestingController` ne podržava GET
> Nedovršen resurs drži aplikaciju nestabilnom; prvo `flush`, pa `whenStable`.

## Izvori
- [Angular: HTTP client](https://angular.dev/guide/http)
- [Angular: Interceptors](https://angular.dev/guide/http/interceptors)
- [Angular: httpResource](https://angular.dev/guide/http/http-resource)
- [Angular: Testing HTTP requests](https://angular.dev/guide/http/testing)
- [Angular: RxJS interop with signals](https://angular.dev/ecosystem/rxjs-interop)
- [Angular: Signal Forms](https://angular.dev/guide/forms/signals/overview)
- [Angular: Reactive forms](https://angular.dev/guide/forms/reactive-forms)
- [RxJS: Operators](https://rxjs.dev/guide/operators)
- [NgRx: SignalStore](https://ngrx.io/guide/signals)
=====
---
id: "F3"
region: "F"
level: "BLAZOR"
title: "Blazor"
subtitle: "Razor komponente, režimi renderovanja, statički SSR i streaming, forme, stanje, kad Blazor a kad React"
minutes: 60
---
# F3 Blazor

**Blazor** je Microsoftov okvir za web UI u **C#-u umesto JavaScript-a**: komponente se pišu u `.razor` fajlovima (HTML + C#), a isti tipovi, validacija i servisi dele se sa backend-om. U oglasima se pojavljuje kod firmi koje imaju samo .NET tim, za interne i poslovne aplikacije, i kao zamena za stare Web Forms ekrane (B6). Ovo poglavlje pokazuje **Blazor Web App** šablon iz .NET 10 (LTS), sa primerima pokrenutim u pregledaču, i odgovara na najčešće pitanje: koji režim renderovanja i zašto.

## Pojmovi

### Projekat

```bash
dotnet new blazor -n Zalihe --interactivity Auto --all-interactive false
```

Pravi dva projekta: `Zalihe` (server: ASP.NET Core, komponente sa serverskim ili statičkim renderovanjem) i `Zalihe.Client` (komponente koje mogu da rade u pregledaču preko WebAssembly-ja). `Program.cs`:

```csharp
builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents()
    .AddInteractiveWebAssemblyComponents();
builder.Services.AddScoped<IProizvodiServis, ProizvodiServis>();
// …
app.UseAntiforgery();
app.MapStaticAssets();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode()
    .AddInteractiveWebAssemblyRenderMode()
    .AddAdditionalAssemblies(typeof(Zalihe.Client._Imports).Assembly);
```

Zamka iz lab-a: šablon iz SDK 10.0.401 navodi `Microsoft.AspNetCore.Components.WebAssembly.Server` 10.0.12, za koji `dotnet restore` prijavljuje poznatu ranjivost visoke ozbiljnosti (NU1903). Rešenje je podizanje na najnoviju zakrpu (10.0.15). Generisan projekat nije „gotov”: verzije paketa se proveravaju kao i u svakom drugom projektu (`dotnet package list --vulnerable`, vodič pogl. 48).

### Komponenta

```razor
@* StanjeBrojac.razor *@
<p>Na stanju: <strong id="stanje">@kolicina</strong></p>
<button class="btn" @onclick="Prodaj" disabled="@(kolicina == 0)">Prodaj jedan</button>
@if (kolicina == 0) { <p role="alert">Nema na stanju</p> }

@code {
    [Parameter, EditorRequired] public int Pocetno { get; set; }     // kao props / input()
    [Parameter] public EventCallback<int> Prodato { get; set; }      // kao callback / output()
    private int kolicina;

    protected override void OnInitialized() => kolicina = Pocetno;

    private async Task Prodaj()
    {
        kolicina--;                                  // posle događaja Blazor sam ponovo renderuje
        await Prodato.InvokeAsync(kolicina);
    }
}
```

Upotreba: `<StanjeBrojac Pocetno="12" Prodato="OnProdato" @rendermode="InteractiveServer" />`. Sintaksa: `@izraz`, `@if`, `@foreach` (sa `@key` kao `key` u React-u), `@onclick`, `@bind-Value` za dvosmerno vezivanje, `@inject` za DI.

### Režimi renderovanja

| Režim | Gde radi C# | Kako stiže do korisnika | Za šta |
|---|---|---|---|
| **Statički SSR** (podrazumevano) | server, jednom po zahtevu | čist HTML, bez veze ka serveru | sadržaj, forme preko POST-a, brzo prvo učitavanje, SEO |
| **InteractiveServer** | server, ceo život komponente | SignalR (WebSocket) veza: događaji idu serveru, izmene DOM-a nazad | interni alati, brz start, pristup bazi bez API-ja |
| **InteractiveWebAssembly** | pregledač (.NET runtime u WebAssembly-ju) | preuzima se runtime i DLL-ovi, posle radi bez servera | offline, manje opterećenje servera, posle sporijeg prvog učitavanja |
| **InteractiveAuto** | prvo server, posle preuzimanja WebAssembly | prva poseta preko SignalR-a, sledeće u pregledaču | kombinacija brzog starta i rada u pregledaču |

Režim se bira po komponenti (`@rendermode InteractiveServer`) ili za celu aplikaciju. Statička stranica može da ima interaktivna „ostrva”: u lab-u je stranica `/proizvodi` statička, a samo `StanjeBrojac` u njoj je `InteractiveServer` (klik je smanjio stanje sa 12 na 11 preko SignalR veze).

### Statički SSR, streaming i forme

```razor
@page "/proizvodi"
@attribute [StreamRendering]
@inject IProizvodiServis Servis

@if (lista is null) { <p>Učitavanje…</p> }
else { <ul>@foreach (var p in lista) { <li @key="p.Id">@p.Naziv: @p.Kolicina</li> }</ul> }

@code {
    private IReadOnlyList<Proizvod>? lista;
    protected override async Task OnInitializedAsync() => lista = await Servis.SviAsync();   // 500 ms
}
```

Sa `[StreamRendering]` server odmah šalje HTML sa „Učitavanje…” (izmereno: 0,00 s), drži odgovor otvorenim i posle 0,50 s u istom odgovoru dosipa listu, koju `blazor.web.js` ubacuje na mesto. Bez JavaScript-a za podatke i bez posebnog API-ja.

```razor
@page "/novi"
<EditForm Model="Model" FormName="novi" OnValidSubmit="Sacuvaj">
    <DataAnnotationsValidator />
    <ValidationSummary />
    <InputText @bind-Value="Model.Sifra" />
    <ValidationMessage For="() => Model.Sifra" />
    <InputNumber @bind-Value="Model.Kolicina" />
    <button type="submit">Sačuvaj</button>
</EditForm>

@code {
    [SupplyParameterFromForm] private NoviModel Model { get; set; } = new();   // puni se iz POST tela
    private void Sacuvaj() { /* … */ }

    public sealed class NoviModel
    {
        [Required(ErrorMessage = "Šifra je obavezna"), StringLength(20)] public string Sifra { get; set; } = "";
        [Range(0, 100_000)] public int Kolicina { get; set; }
    }
}
```

U statičkom SSR-u forma je običan HTML `POST` (radi i bez JavaScript-a). `FormName` je obavezan, a antiforgery token se dodaje sam: provereno, POST bez tokena dobija **400**, prazna šifra vraća stranicu sa „Šifra je obavezna”, a ispravan unos poziva `OnValidSubmit`. Ista `DataAnnotations` pravila važe i na serveru u API-ju, pa se validacija ne piše dvaput.

## Dublje

**Prerenderovanje i dvostruko učitavanje.** Interaktivne komponente se podrazumevano prvo **prerenderuju** (server pošalje gotov HTML, da korisnik odmah nešto vidi), a zatim se pokreću ponovo kad se uspostavi interaktivna veza. Zato se `OnInitializedAsync` izvršava **dvaput**, i dvaput ide u bazu. Izmereno u lab-u: stranica `InteractiveServer` koja učitava listu povećala je brojač učitavanja za 2. Rešenje u .NET 10 je atribut `[PersistentState]`: stanje iz prerenderovanja se upisuje u stranicu i preuzima u interaktivnom krugu.

```razor
@code {
    [PersistentState] public List<Proizvod>? Lista { get; set; }
    protected override async Task OnInitializedAsync() => Lista ??= [.. await Servis.SviAsync()];
}
```

Sa njim je brojač porastao samo za 1. Druga opcija je isključiti prerenderovanje (`new InteractiveServerRenderMode(prerender: false)`), ali tada korisnik prvo vidi prazan ekran.

**Blazor Server: šta košta veza.** Svaki korisnik (svaka kartica pregledača) ima **krug** (circuit): SignalR vezu i stanje komponenti u memoriji servera. Posledice za intervju:
- `Scoped` servis živi koliko i krug, ne koliko jedan HTTP zahtev; `DbContext` kao scoped tada živi predugo i deli se između događaja, pa se koristi `IDbContextFactory<T>` i kontekst po operaciji (vodič pogl. 45, „DbContext iz dve operacije”).
- Memorija raste sa brojem korisnika, a svaki klik putuje do servera, pa kašnjenje mreže odmah utiče na osećaj brzine.
- Iza load balancer-a treba sticky sessions (ili Azure SignalR), isto kao za SignalR u vodiču (pogl. 44).
- Kad veza pukne, pojavljuje se UI za ponovno povezivanje („Retry”, „Resume”); stanje se gubi ako se krug ne vrati na vreme.

**Blazor WebAssembly: šta košta pregledač.** Prvo učitavanje preuzima .NET runtime i DLL-ove (više MB, keširano posle). Kod u pregledaču je javan i izmenjiv, pa tajne i provera prava **ne smeju** biti u njemu: podatke dobija od API-ja sa autorizacijom, kao React aplikacija. `HttpClient` u pregledaču radi preko `fetch`-a.

**JavaScript interop.** Kad treba nešto što samo JavaScript ume (lokalna memorija, biblioteka za grafikone): `@inject IJSRuntime JS`, pa `await JS.InvokeAsync<string>("localStorage.getItem", "kljuc")`. Poziva se tek posle prvog renderovanja (`OnAfterRenderAsync`), jer tokom prerenderovanja pregledač još ne postoji.

**Testiranje: bUnit.** Komponente se testiraju bez pregledača bibliotekom bUnit (u verziji 2.x klasa `BunitContext` i metoda `Render<T>`; u 1.x su bile `TestContext` i `RenderComponent<T>`):

```csharp
public class StanjeBrojacTests : BunitContext
{
    [Fact]
    public void Prodaja_SmanjujeStanje_IJavljaRoditelju()
    {
        int? javljeno = null;
        var cut = Render<StanjeBrojac>(p => p
            .Add(x => x.Pocetno, 1)
            .Add(x => x.Prodato, (int k) => javljeno = k));

        cut.Find("button").Click();

        Assert.Equal("0", cut.Find("#stanje").TextContent);
        Assert.Equal(0, javljeno);
        Assert.True(cut.Find("button").HasAttribute("disabled"));
    }
}
```

**Šta donosi .NET 11** (izašao 10. 11. 2026, STS): statički SSR dobija TempData (`[SupplyParameterFromTempData]`) i sesiju (`[SupplyParameterFromSession]`), nove komponente `DisplayName<TValue>`, `BasePath` i `EnvironmentView`, `Virtualize` koji ne pretpostavlja istu visinu redova, i `Circuit.RequestCircuitPauseAsync` za uredno pauziranje krugova pri isporuci. Firme uglavnom ostaju na .NET 10 (LTS), pa je dovoljno znati da statički SSR postaje sve sposobniji.

**Blazor ili React (Angular)?**

| Blazor je dobar izbor kad | React/Angular su bolji kad |
|---|---|
| tim zna samo C#, a aplikacija je interna ili poslovna | treba veliki ekosistem UI biblioteka i JS programera |
| želiš iste modele i validaciju na serveru i klijentu | aplikacija je javna, sa velikim brojem korisnika i SEO zahtevima van statičkog SSR-a |
| zamenjuju se Web Forms ili WinForms ekrani | mobilna (React Native) ili offline-first sa malim paketom |

Iskren odgovor na intervjuu pominje cenu: Blazor Server troši memoriju i vezu po korisniku, WebAssembly ima veće prvo učitavanje, a zajednica i broj gotovih komponenti su manji nego kod React-a.

## Lab

1. `dotnet new blazor --interactivity Auto --all-interactive false`, podigni verziju paketa na najnoviju zakrpu i proveri `dotnet package list --vulnerable`.
2. Napravi statičku stranicu `/proizvodi` sa `[StreamRendering]` i servisom koji kasni 500 ms; pomoću `curl -N` vidi da „Učitavanje…” stiže odmah, a lista kasnije.
3. Dodaj interaktivno ostrvo `StanjeBrojac` sa `@rendermode="InteractiveServer"` i proveri u pregledaču (DevTools → Network → WS) SignalR vezu.
4. Napravi formu `/novi` sa `EditForm`, `[SupplyParameterFromForm]` i `DataAnnotations`; pošalji POST bez tokena (`curl`) i zapiši status.
5. Napravi interaktivnu stranicu koja učitava listu i broji učitavanja, pa dodaj `[PersistentState]` i uporedi brojeve.
6. Napiši bUnit test za `StanjeBrojac`.

**Gotovo je kad:** streaming i ostrvo rade, forma odbija POST bez tokena, `[PersistentState]` smanjuje učitavanja sa 2 na 1, a bUnit test prolazi.

## Pitanja sa intervjua

**P: Koji su režimi renderovanja u Blazor-u i kako biraš?**
Statički SSR (HTML sa servera, bez veze; podrazumevan), InteractiveServer (C# na serveru, UI preko SignalR-a), InteractiveWebAssembly (C# u pregledaču) i Auto (prvo server, pa WebAssembly). Statički SSR za sadržaj i forme, interaktivnost samo gde treba, po komponenti. Server za interne aplikacije sa malo korisnika, WebAssembly kad je bitno opterećenje servera ili rad bez veze.

**P: Zašto se `OnInitializedAsync` izvršava dvaput?**
Zbog prerenderovanja: server prvo napravi HTML, pa se komponenta ponovo pokrene kad se uspostavi interaktivna veza. Rešenje je `[PersistentState]` (.NET 10) koji prenosi stanje, ili isključeno prerenderovanje kad dvostruko učitavanje ne sme da se desi.

**P: Šta su mane Blazor Server-a?**
Stanje i veza po korisniku na serveru (memorija, skaliranje uz sticky sessions), svaki događaj ide preko mreže (kašnjenje), a prekid veze prekida rad. Scoped servisi žive koliko i krug, pa za EF Core treba `IDbContextFactory`.

**P: Može li Blazor WebAssembly da čuva tajne ili proverava prava?**
Ne. Kod se izvršava u pregledaču korisnika i može da se pročita i izmeni. Tajne i provera prava ostaju na serveru, a WebAssembly zove API sa tokenom, kao svaka SPA aplikacija.

**P: Kad bi izabrao Blazor umesto React-a?**
Kad tim radi samo u C#-u i pravi internu poslovnu aplikaciju, kad je korisno deliti modele i validaciju sa backend-om, ili kad se zamenjuju Web Forms ekrani. React kad treba veliki ekosistem, mnogo JS programera na tržištu ili mobilna aplikacija.

## Test

### 1. Koji je podrazumevani režim renderovanja komponente u Blazor Web App?
- [ ] InteractiveServer
- [ ] InteractiveWebAssembly
- [ ] InteractiveAuto
- [x] Statički SSR
> Interaktivnost se uključuje po komponenti ili globalno sa `@rendermode`.

### 2. Šta radi `[StreamRendering]` na statičkoj stranici?
- [ ] Otvara WebSocket vezu
- [x] Šalje HTML odmah, pa u istom odgovoru dosipa sadržaj kad asinhroni posao završi
- [ ] Učitava stranicu preko WebAssembly-ja
- [ ] Kešira stranicu na CDN-u
> Korisnik odmah vidi „Učitavanje…”, a lista stiže kasnije u istom HTTP odgovoru.

### 3. Zašto interaktivna komponenta sa prerenderovanjem učitava podatke dvaput?
- [ ] Zbog greške u EF Core-u
- [ ] Zbog `[StreamRendering]`
- [x] `OnInitializedAsync` se izvršava pri prerenderovanju i ponovo pri pokretanju interaktivnog kruga
- [ ] Pregledač šalje dva zahteva
> `[PersistentState]` prenosi stanje iz prvog izvršavanja u drugo.

### 4. Koliko dugo živi `Scoped` servis u Blazor Server-u?
- [ ] Jedan HTTP zahtev
- [x] Ceo krug (circuit), tj. dok korisnikova veza traje
- [ ] Do restarta aplikacije
- [ ] Jedan klik
> Zato se za EF Core koristi `IDbContextFactory` i kontekst po operaciji.

### 5. Šta se dešava sa statičkom SSR formom poslatom bez antiforgery tokena?
- [ ] Prihvata se, jer nema JavaScript-a
- [ ] Preusmerava se na prijavu
- [x] Server odbija zahtev sa statusom 400
- [ ] Polja se čuvaju bez validacije
> `UseAntiforgery` proverava token koji `EditForm` sam dodaje.

## Izvori
- [Microsoft Learn: ASP.NET Core Blazor](https://learn.microsoft.com/en-us/aspnet/core/blazor/)
- [Microsoft Learn: Blazor render modes](https://learn.microsoft.com/en-us/aspnet/core/blazor/components/render-modes)
- [Microsoft Learn: Prerender Razor components](https://learn.microsoft.com/en-us/aspnet/core/blazor/components/prerender)
- [Microsoft Learn: Blazor prerendered state persistence](https://learn.microsoft.com/en-us/aspnet/core/blazor/state-management/prerendered-state-persistence)
- [Microsoft Learn: Blazor forms overview](https://learn.microsoft.com/en-us/aspnet/core/blazor/forms/)
- [Microsoft Learn: Blazor with EF Core](https://learn.microsoft.com/en-us/aspnet/core/blazor/blazor-ef-core)
- [Microsoft Learn: What's new in ASP.NET Core 11](https://learn.microsoft.com/en-us/aspnet/core/release-notes/aspnetcore-11)
- [bUnit](https://bunit.dev/)
