import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ArenaCard, type CardRating } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { InlineText } from "../components/InlineText";
import { pushToast } from "../lib/toasts";
import { sfx, type SfxName } from "../lib/sfx";
import { pause } from "../components/Fx";
import { StarStories } from "../components/StarStories";
import { Window } from "../components/Window";
import { tr } from "../lib/i18n";

/** Zvuk pečata po oceni (artifact „Zvuci i animacije A/B”, ocena kartice: B). */
const RATE_SFX: Record<CardRating, SfxName> = { Forgot: "rateForgot", Partial: "ratePartial", Knew: "rateKnew" };

const RATINGS: { rating: CardRating; key: string; label: string; next: string }[] = [
  { rating: "Forgot", key: "1", label: tr("Nisam znao", "Didn't know"), next: tr("sutra", "tomorrow") },
  { rating: "Partial", key: "2", label: tr("Delimično", "Partly"), next: tr("za 3 dana", "in 3 days") },
  { rating: "Knew", key: "3", label: tr("Znao sam", "Knew it"), next: tr("za 7–14 dana", "in 7–14 days") },
];

/**
 * Intervju arena (faza 3, stavka 6): kartice „Pitanja sa intervjua” po ReviewRules (Leitner 1/3/7/14).
 * Red za danas stiže sa servera i prolazi se lokalno, karticu po karticu; posle poslednje se pita server ponovo
 * (kartica ocenjena „Nisam znao” dolazi sutra, ne odmah). Prečice: Space otkriva odgovor, 1/2/3 ocenjuju.
 */
export function ArenaPage() {
  const qc = useQueryClient();
  const [area, setArea] = useState<string | null>(null);
  const arena = useQuery({ queryKey: ["arena", area], queryFn: () => api.arena(area) });
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  // Kartice ocenjene u ovom krugu: brojač „Ocenjeno danas” raste odmah, bez ponovnog učitavanja reda.
  // Kartica iz reda još nije ocenjena danas (posle ocene je na redu tek sutra ili kasnije), pa se ne broji dvaput.
  const [session, setSession] = useState<ReadonlySet<string>>(new Set());
  // Pečat ocene preko kartice pre prelaska na sledeću („Animacije sistema 3”, nove animacije).
  const [stamp, setStamp] = useState<CardRating | null>(null);

  // Nov red (drugi filter ili osvežen red): kreće se od prve kartice, a server već broji ocenjene.
  useEffect(() => {
    setIndex(0);
    setRevealed(false);
    setSession(new Set());
  }, [arena.data]);

  const card: ArenaCard | undefined = arena.data?.queue[index];
  useEffect(() => { if (revealed) sfx("flip"); }, [revealed]);

  const rate = useMutation({
    mutationFn: ({ key, rating }: { key: string; rating: CardRating }) => api.rateCard(key, rating),
    onSuccess: async (result, { rating }) => {
      // Pečat ostaje kratko na staroj kartici; mutacija je za to vreme i dalje „u toku”, pa su dugmad onemogućena.
      setStamp(rating);
      sfx(RATE_SFX[rating]);
      await pause(650);
      setStamp(null);
      setSession((prev) => new Set(prev).add(result.key));
      const back = result.intervalDays === 1 ? tr("Kartica se vraća sutra.", "The card comes back tomorrow.") : tr(`Kartica se vraća za ${result.intervalDays} dana.`, `The card comes back in ${result.intervalDays} days.`);
      const xp = result.xp.xpAwarded > 0 ? `+${result.xp.xpAwarded} XP · ` : "";
      setLast(`${xp}${back}`);
      // Retki događaji idu u poruke sistema u uglu, da se ne izgube u redu ispod kartice.
      if (result.xp.levelUp) pushToast(tr(`[ ! ] LEVEL UP · nivo ${result.xp.level.level}`, `[ ! ] LEVEL UP · level ${result.xp.level.level}`), "gold");
      if (result.xp.questCompleted) pushToast(tr("[ ! ] DNEVNI ZADATAK ZAVRŠEN", "[ ! ] DAILY QUEST COMPLETED"));
      if (result.shadowDissolved) pushToast(tr("[ SISTEM ] Senka raspuštena: poglavlje je opet slaba tačka", "[ SYSTEM ] Shadow dissolved: the chapter is a weak point again"), "bad");
      // XP, nivo i dnevni zadatak su na Statusu: sledeći ulazak tamo ih učita sveže.
      void qc.invalidateQueries({ queryKey: ["status"] });
      setRevealed(false);
      const next = index + 1;
      if (arena.data && next >= arena.data.queue.length) {
        void qc.invalidateQueries({ queryKey: ["arena"] });
      } else {
        setIndex(next);
      }
    },
  });

  function rateCard(rating: CardRating) {
    if (card && revealed && !rate.isPending) rate.mutate({ key: card.key, rating });
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // Prečice ne smeju da kradu tastaturu dugmetu u fokusu (Space/Enter ga već aktiviraju) ni poljima za unos.
      const target = e.target as HTMLElement;
      if (target.closest("button, input, textarea, select, a")) return;
      if (e.key === " " && card && !revealed) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        const r = RATINGS.find((x) => x.key === e.key);
        if (r) rateCard(r.rating);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (arena.isPending) return <Loading />;
  if (arena.isError) return <ErrorBox error={arena.error} query={arena} />;
  const data = arena.data;
  const left = data.queue.length - index;

  return (
    <div className="arena">
      <Window title={tr("Intervju arena", "Interview arena")} level={1} glass className="arena-head">
        <div className="arena-counts">
          <Count label={tr("Na redu", "Due")} value={data.dueCount} />
          <Count label={tr("Nove danas", "New today")} value={data.newCount} />
          <Count label={tr("Ocenjeno danas", "Rated today")} value={data.ratedToday + session.size} />
          <Count label={tr("Preostalo", "Left")} value={Math.max(0, left)} />
        </div>
        <div className="arena-filter" role="group" aria-label={tr("Oblast", "Area")}>
          <button type="button" className="btn" aria-pressed={area === null} onClick={() => setArea(null)}>{tr("Sve", "All")}</button>
          {data.areas.map((a) => (
            <button key={a.key} type="button" className="btn" aria-pressed={area === a.key} onClick={() => setArea(a.key)}>
              {a.name}
            </button>
          ))}
        </div>
      </Window>

      <div className="arena-grid">
        <Window title={tr("Kartica", "Card")} badge="?" className={`arena-card${stamp ? " is-stamped" : ""}`}>
          {card ? (
            <>
              <span className="win-label">{data.areas.find((a) => a.key === card.area)?.name ?? card.area} · {tr("pogl.", "ch.")} {card.chapterId} · {card.isNew ? tr("nova", "new") : `interval ${card.intervalDays} d`}</span>
              <p className="arena-question"><InlineText text={card.question} /></p>
              {revealed ? (
                <>
                  <div className="arena-answer" role="region" aria-label={tr("Odgovor", "Answer")}>
                    <InlineText text={card.answer} />
                  </div>
                  <div className="arena-rate" role="group" aria-label={tr("Koliko si znao?", "How well did you know it?")}>
                    {RATINGS.map((r) => (
                      <button key={r.rating} type="button" className={`btn arena-rate-${r.rating.toLowerCase()}`} aria-keyshortcuts={r.key}
                        disabled={rate.isPending} onClick={() => rateCard(r.rating)}>
                        <span className="arena-key" aria-hidden="true">{r.key}</span> {r.label}
                        <span className="arena-next">{r.next}</span>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <button type="button" className="btn primary arena-reveal" aria-keyshortcuts="Space" onClick={() => setRevealed(true)}>
                  {tr("Otkrij odgovor", "Reveal answer")} <span className="arena-key" aria-hidden="true">Space</span>
                </button>
              )}
              {stamp && (
                <span className={`arena-stamp stamp-${stamp.toLowerCase()}`} aria-hidden="true">
                  {RATINGS.find((r) => r.rating === stamp)!.label}
                </span>
              )}
              {rate.isError && <ErrorBox error={rate.error} />}
            </>
          ) : (
            <div className="arena-empty">
              <p className="arena-question">{area ? tr("[ SISTEM ] Za danas nema više kartica u ovoj oblasti.", "[ SYSTEM ] No more cards in this area for today.") : tr("[ SISTEM ] Za danas nema više kartica.", "[ SYSTEM ] No more cards for today.")}</p>
              <p className="muted">{tr("Ponavljanje se nastavlja sutra. Nove kartice stižu po 10 dnevno, da gradivo ne zatrpa red.", "Reviews continue tomorrow. New cards arrive 10 a day, so the queue doesn't pile up.")}</p>
            </div>
          )}
          <p className="arena-last" role="status">{last ?? ""}</p>
        </Window>

        <Window title={tr("Spremnost", "Readiness")} badge="i" className="arena-ready">
          <p className="muted arena-ready-note">{tr("Udeo kartica koje znaš na razmaku od bar 7 dana.", "The share of cards you know at an interval of at least 7 days.")}</p>
          <ul className="arena-bars">
            {data.areas.map((a) => (
              <li key={a.key}>
                <div className="arena-bar-head">
                  <span>{a.name}</span>
                  <span className="arena-bar-pct">{a.readinessPercent}%</span>
                </div>
                <div className="arena-bar" role="progressbar" aria-label={tr(`Spremnost: ${a.name}`, `Readiness: ${a.name}`)} aria-valuemin={0} aria-valuemax={100} aria-valuenow={a.readinessPercent}>
                  <span style={{ width: `${a.readinessPercent}%`, background: a.color }} />
                </div>
                <span className="arena-bar-sub">{a.ready} / {a.cards} {tr("kartica", "cards")} · {a.dueToday} {tr("na redu", "due")}</span>
              </li>
            ))}
          </ul>
        </Window>
      </div>

      <StarStories />
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="arena-count">
      <span className="win-label">{label}</span>
      <span className="arena-count-value">{value}</span>
    </div>
  );
}
