import type { CSSProperties } from "react";
import type { PublicQuestion, QuestionResult } from "../api";
import { KEYS } from "../lib/quiz";
import { InlineText } from "./InlineText";
import { Pre } from "./Scroller";
import { tr } from "../lib/i18n";

/**
 * Jedno pitanje testa sa opcijama u izmešanom redosledu (`order`) i, posle predaje, ocenom.
 * Koriste ga test poglavlja i boss test. `onPick` uvek dobija indeks u ORIGINALNOM redosledu,
 * jer ga server tako ocenjuje (lib/quiz.ts). Izgled: Sistem 2.0, kanvas „11 · Dungeon test”.
 */
export function QuestionCard({ question, index, total, order, picked, graded, onPick }: {
  question: PublicQuestion;
  index: number;
  total: number;
  order: number[];
  picked: number | undefined;
  graded: QuestionResult | undefined;
  onPick: (original: number) => void;
}) {
  const id = `q-${index}`;
  // Slovo tačne opcije onako kako je korisnik video (opcije su izmešane).
  const correctKey = graded ? KEYS[order.indexOf(graded.correct)] : "";
  return (
    <section className="card glass q-card" aria-labelledby={id}>
      <span className="win-label">{tr(`Pitanje ${index + 1} / ${total}`, `Question ${index + 1} / ${total}`)}</span>
      <h2 id={id} className="q-text"><InlineText text={question.text} /></h2>
      {question.code && <Pre className="prose q-code"><code>{question.code}</code></Pre>}
      <div role="radiogroup" aria-labelledby={id} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {order.map((orig, pos) => {
          const isPicked = picked === orig;
          const cls = graded ? (orig === graded.correct ? "right" : isPicked ? "wrong" : "") : isPicked ? "picked" : "";
          return (
            <button key={orig} type="button" role="radio" aria-checked={isPicked} className={`option ${cls}`}
              disabled={!!graded} onClick={() => onPick(orig)}>
              <span className="key">{KEYS[pos]}</span>
              <span style={{ flex: 1 }}><InlineText text={question.options[orig]} /></span>
              {graded && orig === graded.correct && <strong className="opt-mark">{tr("Tačno", "Correct")}</strong>}
              {graded && isPicked && !graded.isCorrect && <strong className="opt-mark">{tr("Tvoj odgovor", "Your answer")}</strong>}
            </button>
          );
        })}
      </div>
      {graded && (
        <div className={`q-feedback${graded.isCorrect ? " ok" : " bad"}`}>
          <strong>{graded.isCorrect ? tr("[ SISTEM ] TAČNO", "[ SYSTEM ] CORRECT") : tr(`[ SISTEM ] NETAČNO · TAČAN ODGOVOR: ${correctKey}`, `[ SYSTEM ] INCORRECT · CORRECT ANSWER: ${correctKey}`)}</strong>
          <span><InlineText text={graded.why} /></span>
        </div>
      )}
    </section>
  );
}

/**
 * Segmentna traka napretka testa: jedan segment po pitanju. Pre predaje svetli odgovoreno,
 * posle predaje zeleno/crveno po pitanju. Samo slika; broj odgovorenih je i tekstom pored.
 */
export function AnswerPips({ total, answers, graded }: {
  total: number;
  answers: Record<number, number>;
  graded: QuestionResult[] | undefined;
}) {
  return (
    // Posle predaje skener pređe preko traka i otkriva tačno/netačno jedno po jedno (--i, --n; styles.css).
    <div className={`pips${graded ? " fx-graded" : ""}`} aria-hidden="true"
      style={{ gridTemplateColumns: `repeat(${total}, minmax(0, 1fr))`, "--n": total } as CSSProperties}>
      {Array.from({ length: total }, (_, i) => {
        const g = graded?.[i];
        const cls = g ? (g.isCorrect ? "ok" : "bad") : answers[i] !== undefined ? "on" : "";
        return <span key={i} className={cls} style={{ "--i": i } as CSSProperties} />;
      })}
    </div>
  );
}
