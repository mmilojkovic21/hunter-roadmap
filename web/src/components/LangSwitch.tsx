import { LANG, setLang, type Lang } from "../lib/i18n";

const LANGS: { key: Lang; short: string; name: string; tag: string }[] = [
  { key: "sr", short: "SR", name: "Srpski", tag: "sr-Latn" },
  { key: "en", short: "EN", name: "English", tag: "en" },
];

/**
 * Izbor jezika. Svaki jezik je napisan na sebi samom, da ga nađe i onaj ko ne razume trenutni.
 * `full` ispisuje cele nazive (Podešavanja), inače SR | EN (gornja traka, meni, prijava).
 */
export function LangSwitch({ full = false }: { full?: boolean }) {
  return (
    <div className={full ? "lang-switch full" : "lang-switch"} role="group" aria-label="Jezik / Language">
      {LANGS.map((l) => (
        <button key={l.key} type="button" lang={l.tag} aria-pressed={LANG === l.key} aria-label={l.name} onClick={() => setLang(l.key)}>
          {full ? l.name : l.short}
        </button>
      ))}
    </div>
  );
}
