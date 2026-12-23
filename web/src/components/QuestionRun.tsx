import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PublicQuestion, QuestionResult } from "../api";
import { nextQuestion } from "../lib/quiz";
import { QuestionCard } from "./QuestionCard";
import { tr } from "../lib/i18n";

/** Koliko izabrana opcija ostaje na ekranu pre sledećeg pitanja: dovoljno da se vidi šta je izabrano. */
const ADVANCE_MS = 380;

/**
 * Pitanja testa jedno po jedno; koriste ga test poglavlja i boss test. Prvi odgovor na pitanje sam vodi na sledeće
 * neodgovoreno, a promena odgovora ne pomera ništa. Kad je sve odgovoreno, pojavi se `submit`. Posle predaje (`graded`)
 * sva pitanja su jedno ispod drugog, sa objašnjenjima, jer se tada čita, a ne bira.
 */
export function QuestionRun({ questions, orders, answers, onAnswer, graded, submit }: {
  questions: PublicQuestion[];
  /** Izmešan redosled opcija po pitanju (lib/quiz.ts). */
  orders: number[][];
  answers: Record<number, number>;
  onAnswer: (question: number, original: number) => void;
  graded: QuestionResult[] | undefined;
  submit: ReactNode;
}) {
  const [current, setCurrent] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const moved = useRef(false);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  // Posle promene pitanja fokus ide na njega, da ga čitač ekrana pročita, a tastatura krene od opcija.
  useEffect(() => {
    if (moved.current) box.current?.focus({ preventScroll: true });
  }, [current]);

  if (graded) {
    return questions.map((q, i) => (
      <QuestionCard key={i} question={q} index={i} total={questions.length} order={orders[i] ?? []}
        picked={answers[i]} graded={graded[i]} onPick={() => undefined} />
    ));
  }

  const go = (to: number) => {
    window.clearTimeout(timer.current);
    moved.current = true;
    setCurrent(to);
  };
  const pick = (original: number) => {
    const first = answers[current] === undefined;
    onAnswer(current, original);
    const next = nextQuestion(current, questions.length, { ...answers, [current]: original });
    if (first && next !== null) {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => go(next), ADVANCE_MS);
    }
  };
  const answered = Object.keys(answers).length;

  return (
    <>
      <div ref={box} key={current} className="q-step" tabIndex={-1}>
        <QuestionCard question={questions[current]} index={current} total={questions.length} order={orders[current] ?? []}
          picked={answers[current]} graded={undefined} onPick={pick} />
      </div>
      <nav className="q-nav" aria-label={tr("Pitanja", "Questions")}>
        <button type="button" className="btn" disabled={current === 0} onClick={() => go(current - 1)}>{tr("← Prethodno", "← Previous")}</button>
        <span className="q-nav-count">{tr(`Odgovoreno ${answered} od ${questions.length}`, `Answered ${answered} of ${questions.length}`)}</span>
        {answered === questions.length
          ? submit
          : <button type="button" className="btn" disabled={current === questions.length - 1} onClick={() => go(current + 1)}>{tr("Sledeće →", "Next →")}</button>}
      </nav>
    </>
  );
}
