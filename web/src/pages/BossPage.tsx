import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { Icon } from "../components/Icon";
import { AnswerPips } from "../components/QuestionCard";
import { QuestionRun } from "../components/QuestionRun";
import { useFocusMode } from "../components/focusMode";
import { LevelUp, RegionCleared, useSfx } from "../components/Fx";
import { shuffledOrder } from "../lib/quiz";
import { tr } from "../lib/i18n";

/**
 * Boss test regiona: „BOSS GATE” ekran, pa pitanja koja je izabrao server (POST /regions/{code}/boss),
 * pa ocena (POST /boss/{attemptId}). Svaki novi pokušaj donosi nova nasumična pitanja.
 */
export function BossPage() {
  const { code = "" } = useParams();
  const qc = useQueryClient();
  const map = useQuery({ queryKey: ["map"], queryFn: api.map });
  const [answers, setAnswers] = useState<Record<number, number>>({});

  const start = useMutation({ mutationFn: () => api.startBoss(code) });
  const boss = start.data;
  const submit = useMutation({
    mutationFn: () => api.submitBoss(boss!.attemptId, boss!.questions.map((_, i) => answers[i] ?? -1)),
    onSuccess: () => {
      window.scrollTo(0, 0);   // ocena i traka rezultata su na vrhu
      qc.invalidateQueries({ queryKey: ["map"] });
      qc.invalidateQueries({ queryKey: ["status"] });
    },
  });

  // Opcije se mešaju jednom po pokušaju; server i dalje dobija indekse u originalnom redosledu.
  const orders = useMemo(() => (boss?.questions ?? []).map((q) => shuffledOrder(q.options.length)), [boss]);

  // Meni nestaje tek kad borba počne; ekran „BOSS GATE” ga još ima.
  useFocusMode(!!boss && !submit.isSuccess);

  if (map.isPending) return <Loading />;
  if (map.isError) return <ErrorBox error={map.error} query={map} />;
  const region = map.data.regions.find((r) => r.code === code);
  if (!region) return <div className="empty">{tr("Region ne postoji.", "This region doesn't exist.")} <Link to="/map">{tr("Nazad na mapu", "Back to the map")}</Link></div>;

  const result = submit.data;
  const again = () => { setAnswers({}); submit.reset(); start.reset(); window.scrollTo(0, 0); };

  return (
    <>
      <div className="row between">
        <Link className="btn" to={`/map?r=${encodeURIComponent(code)}`}><Icon name="back" /> {tr("Napusti boss gate", "Leave the boss gate")}</Link>
        <span className="kicker">boss · region {region.code}</span>
      </div>

      {!boss && (
        <section className="boss-gate" aria-labelledby="gate-h">
          <BossAlarm />
          <i className="boss-band t" aria-hidden="true" />
          <i className="boss-band b" aria-hidden="true" />
          <span className="boss-warn">{tr("[ UPOZORENJE ] BOSS GATE", "[ WARNING ] BOSS GATE")}</span>
          <h1 id="gate-h" className="boss-name">{region.title}</h1>
          <div className="boss-hp" aria-hidden="true"><span /></div>
          <span className="boss-meta">
            {tr(`${region.bossQuestions} pitanja iz svih poglavlja · prolaz ${map.data.bossPassPct}% · nagrada +${map.data.bossXp} XP`, `${region.bossQuestions} questions from every chapter · pass mark ${map.data.bossPassPct}% · reward +${map.data.bossXp} XP`)}
          </span>
          {region.boss === "Locked"
            ? <span className="boss-meta">{tr("Gate je zatvoren: prvo očisti sva poglavlja regiona.", "The gate is closed: clear every chapter in the region first.")}</span>
            : (
              <button type="button" className="btn boss-btn" disabled={start.isPending} onClick={() => start.mutate()}>
                {start.isPending ? tr("Gate se otvara…", "The gate is opening…") : region.boss === "Cleared" ? tr("Izazovi bossa ponovo", "Challenge the boss again") : tr("Uđi u boss gate", "Enter the boss gate")}
              </button>
            )}
          {start.isError && <ErrorBox error={start.error} />}
        </section>
      )}

      {boss && (
        <>
          <header style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <h1 className="title">Boss: {boss.regionTitle}</h1>
            <span className="muted">{tr(`${boss.questions.length} pitanja · prolaz ${boss.passPct}% · prvi prolaz +${boss.xpReward} XP`, `${boss.questions.length} questions · pass mark ${boss.passPct}% · first clear +${boss.xpReward} XP`)}</span>
            <AnswerPips total={boss.questions.length} answers={answers} graded={result?.grade.questions} />
          </header>

          {result?.firstClear && (
            <RegionCleared title={boss.regionTitle} mark={boss.regionCode}
              rewards={[`+${result.xp.xpAwarded} XP`, `Region ${boss.regionCode} ✓`, ...(result.xp.levelUp ? [tr(`Nivo ${result.xp.level.level}`, `Level ${result.xp.level.level}`)] : [])]} />
          )}
          {result?.xp.levelUp && <LevelUp level={result.xp.level.level} percent={result.xp.level.percent} />}
          {result && (
            <section className={`sys${result.grade.passed ? "" : " boss-lost"}`} role="status" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span className="kicker">{result.grade.passed ? tr("[ sistem ] dungeon cleared · boss poražen", "[ system ] dungeon cleared · boss defeated") : tr("[ sistem ] boss je preživeo", "[ system ] the boss survived")}</span>
              <h2 style={{ fontSize: 28 }}>{result.grade.percent}% · {result.grade.correctCount} / {result.grade.total} {tr("tačno", "correct")}</h2>
              <span>
                {result.firstClear ? tr(`+${result.xp.xpAwarded} XP. Region je očišćen.`, `+${result.xp.xpAwarded} XP. The region is cleared.`)
                  : result.grade.passed ? tr("Boss je ponovo poražen; XP za ovaj region je već osvojen.", "The boss is defeated again; this region's XP was already earned.")
                  : tr(`Za prolaz treba ${boss.passPct}%. Novi pokušaj donosi nova pitanja.`, `You need ${boss.passPct}% to pass. A new attempt brings new questions.`)}
              </span>
              <div className="row">
                <button type="button" className="btn" onClick={again}>{tr("Novi pokušaj", "New attempt")}</button>
                <Link className="btn primary" to={`/map?r=${encodeURIComponent(code)}`}>{tr("Nazad na mapu", "Back to the map")}</Link>
              </div>
            </section>
          )}

          <QuestionRun key={boss.attemptId} questions={boss.questions} orders={orders} answers={answers} graded={result?.grade.questions}
            onAnswer={(qi, orig) => setAnswers((a) => ({ ...a, [qi]: orig }))}
            submit={(
              <button type="button" className="btn primary" disabled={submit.isPending} onClick={() => submit.mutate()}>
                {submit.isPending ? tr("Sistem ocenjuje…", "The system is grading…") : tr("Predaj boss test", "Submit boss test")}
              </button>
            )} />

          {submit.isError && <ErrorBox error={submit.error} />}
        </>
      )}
    </>
  );
}

/** Crvena vinjeta boss gate-a; pri pojavi pušta i zvuk (otkucaji srca). */
function BossAlarm() {
  useSfx("boss");
  return <i className="boss-alarm" aria-hidden="true" />;
}
