import { useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Settings, type Theme } from "../api";
import { ErrorBox, Loading } from "../components/common";
import { LangSwitch } from "../components/LangSwitch";
import { getSoundPrefs, setSoundPrefs, sfx, subscribeSound } from "../lib/sfx";
import { tr } from "../lib/i18n";

const THEMES: { key: Theme; name: string; desc: string; accent: string; bg: string; border: string }[] = [
  { key: "sistem", name: tr("Sistem", "System"), desc: tr("Plavi prozor sistema.", "The blue system window."), accent: "#4da3ff", bg: "#0b0f1a", border: "#2a4a78" },
  { key: "monarh", name: tr("Monarh", "Monarch"), desc: tr("Ljubičasta senka Monarha.", "The Monarch's purple shadow."), accent: "#a78bfa", bg: "#0c0a16", border: "#4a3a7a" },
  { key: "crveni", name: tr("Crveni gate", "Red gate"), desc: tr("Crvena za opasne dungeone.", "Red, for dangerous dungeons."), accent: "#ff6b81", bg: "#120a0d", border: "#7a2e40" },
  { key: "zlatni", name: tr("S-rang", "S-rank"), desc: tr("Zlatna.", "Gold."), accent: "#ffc34d", bg: "#0f0d08", border: "#6b5420" },
];
const GOALS = [30, 60, 90, 120];

export function SettingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  // Zvuk je podešavanje uređaja (lib/sfx.ts, localStorage), ne naloga: zato nije u api.saveSettings.
  const sound = useSyncExternalStore(subscribeSound, getSoundPrefs);
  const save = useMutation({
    mutationFn: api.saveSettings,
    // Optimistično: tema se menja odmah, pa se potvrdi sa servera.
    onMutate: (s) => qc.setQueryData(["settings"], s),
    onSettled: () => qc.invalidateQueries({ queryKey: ["settings"] }),
  });

  if (q.isPending) return <Loading />;
  if (q.isError) return <ErrorBox error={q.error} query={q} />;
  const s = q.data;
  const set = (patch: Partial<Settings>) => save.mutate({ ...s, ...patch });

  const Switch = ({ on, label, hint, onToggle }: { on: boolean; label: string; hint: string; onToggle: () => void }) => (
    <button type="button" role="switch" aria-checked={on} onClick={onToggle} className="list-row"
      style={{ width: "100%", background: "transparent", border: "none", borderTop: "1px solid var(--track)", cursor: "pointer", textAlign: "left" }}>
      <span style={{ flex: 1, display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        <span className="muted" style={{ fontSize: 13 }}>{hint}</span>
      </span>
      <span style={{ width: 42, height: 24, borderRadius: 12, padding: 3, display: "flex", justifyContent: on ? "flex-end" : "flex-start", background: on ? "var(--accent)" : "#2a3350" }}>
        <span style={{ width: 18, height: 18, borderRadius: 9, background: "#0b0f1a" }} />
      </span>
    </button>
  );

  return (
    <>
      <header style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="kicker">{tr("[ sistem ] podešavanja", "[ system ] settings")}</span>
        <h1 className="title">{tr("Podešavanja", "Settings")}</h1>
        <span className="muted">{tr("Čuvaju se odmah i važe na svim ekranima.", "Saved right away and applied on every screen.")}</span>
      </header>
      {save.isError && <ErrorBox error={save.error} />}

      <section className="card" aria-labelledby="lang-h">
        <h2 id="lang-h" style={{ fontSize: 20 }}>Jezik · Language</h2>
        <span className="muted" style={{ fontSize: 13 }}>
          {tr("Važi na ovom uređaju. Lekcije, testovi i kartice su za sada na srpskom.", "Applies to this device. Lessons, tests and cards are in Serbian for now.")}
        </span>
        <LangSwitch full />
      </section>

      <section className="card" aria-labelledby="theme-h">
        <h2 id="theme-h" style={{ fontSize: 20 }}>{tr("Tema sistema", "System theme")}</h2>
        <div className="grid" role="radiogroup" aria-labelledby="theme-h" style={{ ["--min" as string]: "200px" }}>
          {THEMES.map((t) => {
            const sel = s.theme === t.key;
            return (
              <button key={t.key} type="button" role="radio" aria-checked={sel} onClick={() => set({ theme: t.key })}
                style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 10, padding: 14, cursor: "pointer", textAlign: "left",
                  border: `1.5px solid ${sel ? t.accent : "var(--line)"}`, background: sel ? "var(--soft)" : "#0f1424", color: "var(--text)" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 14, width: "100%", height: 60, padding: "0 14px", border: `1px solid ${t.border}`, background: t.bg }}>
                  <span style={{ width: 20, height: 20, transform: "rotate(45deg)", border: `2px solid ${t.accent}` }} />
                  <span style={{ flex: 1, height: 6, borderRadius: 2, background: t.accent }} />
                </span>
                <strong>{t.name}{sel ? tr(" · aktivna", " · active") : ""}</strong>
                <span className="muted" style={{ fontSize: 13 }}>{t.desc}</span>
              </button>
            );
          })}
        </div>
        <div>
          <Switch on={s.glow} label={tr("Sjaj prozora", "Window glow")} hint={tr("Svetlucanje oko prozora sistema, ranga i dugmadi.", "A glow around system windows, your rank and buttons.")} onToggle={() => set({ glow: !s.glow })} />
          <Switch on={s.reduceMotion} label={tr("Smanji animacije", "Reduce animations")} hint={tr("Bez prelaza i animacija.", "No transitions or animations.")} onToggle={() => set({ reduceMotion: !s.reduceMotion })} />
          <Switch on={s.scanLines} label={tr("Scan linije", "Scan lines")} hint={tr("Tanke horizontalne linije preko ekrana, kao na monitoru sistema.", "Thin horizontal lines across the screen, like on the system's monitor.")}
            onToggle={() => set({ scanLines: !s.scanLines })} />
        </div>
      </section>

      <section className="card" aria-labelledby="el-h">
        <h2 id="el-h" style={{ fontSize: 20 }}>{tr("Elementi sistema", "System elements")}</h2>
        <div>
          <Switch on={s.penaltyEnabled} label={tr("Kazneni zadatak", "Penalty quest")} hint={tr("Ako propustiš dnevni zadatak, sutra prvo ide 20 min ponavljanja.", "If you miss a daily quest, the next day starts with 20 minutes of review.")}
            onToggle={() => set({ penaltyEnabled: !s.penaltyEnabled })} />
        </div>
      </section>

      <section className="card" aria-labelledby="sound-h">
        <h2 id="sound-h" style={{ fontSize: 20 }}>{tr("Zvuk", "Sound")}</h2>
        <span className="muted" style={{ fontSize: 13 }}>{tr("Važi samo na ovom uređaju. Zvuci se prave u pregledaču, bez preuzimanja fajlova.", "Applies to this device only. Sounds are generated in the browser, with nothing to download.")}</span>
        <div>
          <Switch on={sound.on} label={tr("Zvuk sistema", "System sound")} hint={tr("Level up, kapija, poruke sistema, rang, boss i ostali trenuci.", "Level up, the gate, system messages, rank, bosses and other moments.")}
            onToggle={() => { setSoundPrefs({ on: !sound.on }); if (!sound.on) sfx("notice"); }} />
          <Switch on={sound.ui} label={tr("Zvuk interfejsa", "Interface sound")} hint={tr("Tihi klik na dugmad, otvaranje menija, prelaz strane i tajmer simulacije.", "A soft click on buttons, opening the menu, changing pages and the simulation timer.")}
            onToggle={() => setSoundPrefs({ ui: !sound.ui })} />
        </div>
        <label className="sound-volume">
          <span className="win-label">{tr(`Jačina · ${Math.round(sound.volume * 100)}%`, `Volume · ${Math.round(sound.volume * 100)}%`)}</span>
          <input type="range" min={0} max={100} step={5} value={Math.round(sound.volume * 100)} disabled={!sound.on}
            onChange={(e) => setSoundPrefs({ volume: Number(e.target.value) / 100 })} />
        </label>
        <div><button type="button" className="btn" disabled={!sound.on} onClick={() => sfx("level")}>{tr("Probaj zvuk", "Test sound")}</button></div>
      </section>

      <section className="card" aria-labelledby="goal-h">
        <h2 id="goal-h" style={{ fontSize: 20 }}>{tr("Dnevni cilj", "Daily goal")}</h2>
        <div className="tabs" role="radiogroup" aria-labelledby="goal-h">
          {GOALS.map((g) => (
            <button key={g} type="button" role="radio" className="pill" aria-checked={s.dailyGoalMinutes === g} onClick={() => set({ dailyGoalMinutes: g })}>
              {g < 60 ? `${g} min` : `${g / 60} h`}
            </button>
          ))}
        </div>
      </section>
    </>
  );
}
