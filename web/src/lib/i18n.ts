/**
 * Jezik interfejsa: srpski (podrazumevano) ili engleski. Oba teksta stoje jedan uz drugi na mestu gde se koriste,
 * `tr("Mapa", "Map")`, pa nema ključeva ni rečnika koji mogu da zaostanu, a TypeScript traži oba.
 *
 * Jezik se čita jednom, pri učitavanju, a promena ponovo učita stranu (`setLang`). Zato sme i u konstantama van
 * komponenti (meni, filteri), a keš upita uvek ima podatke na pravom jeziku. Podešavanje je po uređaju, kao zvuk:
 * važi i na Prijavi, pre nego što se zna ko je korisnik.
 */
export type Lang = "sr" | "en";

/** Isti ključ čita i boot ekran u index.html, pre nego što stigne ovaj fajl. */
export const LANG_KEY = "hunter.lang";

function readLang(): Lang {
  try {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "sr";
  } catch {
    return "sr";   // blokiran storage, ili unit test bez pregledača
  }
}

export const LANG: Lang = readLang();

/** Vrednost za Accept-Language: server na tom jeziku vraća nazive i poruke. */
export const LANG_TAG = LANG === "en" ? "en" : "sr-Latn";

export const pick = (lang: Lang, sr: string, en: string) => (lang === "en" ? en : sr);

export const tr = (sr: string, en: string) => pick(LANG, sr, en);

/** Engleska množina uz broj: `plural(1, "card")` → „1 card”, `plural(2, "card")` → „2 cards”. */
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function setLang(lang: Lang) {
  if (lang === LANG) return;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    return;   // bez zapisa bi se strana učitala na istom jeziku
  }
  location.reload();
}
