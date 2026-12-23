import { useMemo, useState, type CSSProperties } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { Icon } from "../components/Icon";
import { QuestCompletedNotice } from "../components/SystemNotice";
import { DungeonGate, LevelUp, useSfx } from "../components/Fx";
import { AnswerPips } from "../components/QuestionCard";
import { QuestionRun } from "../components/QuestionRun";
import { useFocusMode } from "../components/focusMode";
import { Window } from "../components/Window";
import { shuffledOrder } from "../lib/quiz";
import { tr } from "../lib/i18n";

export function TestPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["chapter", id], queryFn: () => api.chapter(id) });
  const [attempt, setAttempt] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});

  // Novi redosled opcija za svaki pokušaj (attempt).
  const orders = useMemo(
    () => (q.data?.test ?? []).map((t) => shuffledOrder(t.options.length)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q.data?.id, attempt],
  );

  const submit = useMutation({
    mutationFn: () => api.submitTest(id, q.data!.test.map((_, i) => answers[i] ?? -1)),
    onSuccess: () => {
      window.scrollTo(0, 0);   // ocena i traka rezultata su na vrhu
      qc.invalidateQueries({ queryKey: ["chapter", id] });
      qc.invalidateQueries({ queryKey: ["status"] });
      qc.invalidateQueries({ queryKey: ["map"] });
    },
  });

  // Zvuk rezultata posle predaje, kad skener otkrije poslednji odgovor (nove animacije, rezultat testa: A).
  useSfx("result", submit.isSuccess);
  // Dok se odgovara nema menija; posle ocene se vraća.
  useFocusMode((q.data?.test.length ?? 0) > 0 && !submit.isSuccess);

  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorBox error={q.error} query={q} />;
  const c = q.data;
  if (c.test.length === 0) return <div className="empty">{tr("Ovo poglavlje nema test.", "This chapter has no test.")} <Link to={`/chapters/${encodeURIComponent(id)}`}>{tr("Nazad", "Back")}</Link></div>;

  const result = submit.data;
  const answered = Object.keys(answers).length;
  const retry = () => { setAnswers({}); setAttempt((a) => a + 1); submit.reset(); window.scrollTo(0, 0); };

  return (
    <>
      <DungeonGate key={attempt} label={tr(`[ DUNGEON ] POGLAVLJE ${c.id}`, `[ DUNGEON ] CHAPTER ${c.id}`)} />
      <div className="row">
        <Link className="btn" to={`/chapters/${encodeURIComponent(id)}`}><Icon name="back" /> {tr("Napusti dungeon", "Leave the dungeon")}</Link>
      </div>
      {/* Gornji prozor (kanvas „11 · Dungeon test”). Vreme se ne prikazuje: test nema tajmer. */}
      <Window title={tr(`Dungeon · poglavlje ${c.id}`, `Dungeon · chapter ${c.id}`)} level={1} glass className="dungeon-win">
        <div className="dungeon-head">
          <div className="dungeon-id">
            <span className="win-label">{c.regionTitle}</span>
            <h2 className="dungeon-name">{c.title}</h2>
          </div>
          <div className="dungeon-stats">
            <div><span className="win-label">{tr("Odgovoreno", "Answered")}</span><strong>{answered} / {c.test.length}</strong></div>
            <div><span className="win-label">{tr("Prolaz", "Pass mark")}</span><strong>{c.passPct}%</strong></div>
            {c.bestPercent !== null && <div><span className="win-label">{tr("Najbolje", "Best")}</span><strong>{c.bestPercent}%</strong></div>}
          </div>
        </div>
        <AnswerPips total={c.test.length} answers={answers} graded={result?.grade.questions} />
      </Window>

      {result && (
        <section className="sys test-result" role="status" style={{ display: "flex", flexDirection: "column", gap: 10, "--n": c.test.length } as CSSProperties}>
          <span className="kicker">{result.grade.passed ? tr("[ sistem ] dungeon očišćen", "[ system ] dungeon cleared") : tr("[ sistem ] dungeon nije očišćen", "[ system ] dungeon not cleared")}</span>
          <h2 style={{ fontSize: 28 }}>{result.grade.percent}% · {result.grade.correctCount} / {result.grade.total} {tr("tačno", "correct")}</h2>
          <span>
            {result.firstPass ? `+${result.xp.xpAwarded} XP` : result.grade.passed ? tr("Već položeno ranije, bez novog XP-a.", "Already passed before, no new XP.") : tr(`Za prolaz treba ${c.passPct}%.`, `You need ${c.passPct}% to pass.`)}
          </span>
          <div className="row">
            <button type="button" className="btn" onClick={retry}>{tr("Ponovi test", "Retake test")}</button>
            {c.nextId && <Link className="btn primary" to={`/chapters/${encodeURIComponent(c.nextId)}`}>{tr("Sledeće poglavlje →", "Next chapter →")}</Link>}
          </div>
        </section>
      )}
      {result?.xp.levelUp && <LevelUp level={result.xp.level.level} percent={result.xp.level.percent} />}
      {result?.xp.questCompleted && <QuestCompletedNotice />}

      <QuestionRun key={attempt} questions={c.test} orders={orders} answers={answers} graded={result?.grade.questions}
        onAnswer={(qi, orig) => setAnswers((a) => ({ ...a, [qi]: orig }))}
        submit={(
          <button type="button" className="btn primary" disabled={submit.isPending} onClick={() => submit.mutate()}>
            {submit.isPending ? tr("Sistem ocenjuje…", "The system is grading…") : tr("Predaj test", "Submit test")}
          </button>
        )} />

      {submit.isError && <ErrorBox error={submit.error} />}
      {!result && <span className="muted q-note">{tr(`Prolaz je ${c.passPct}%. Odgovor možeš da promeniš do predaje, a netačni idu u slabe tačke.`, `The pass mark is ${c.passPct}%. You can change answers until you submit; wrong ones go to your weak points.`)}</span>}
    </>
  );
}
