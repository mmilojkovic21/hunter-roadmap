import { useEffect, useRef, useState, type CSSProperties, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { pause, replayClass } from "../components/Fx";
import { Window } from "../components/Window";
import { authErrorMessage } from "../lib/authErrors";
import { sfx } from "../lib/sfx";
import { passwordRank, PASSWORD_RANKS } from "../lib/passwordRank";
import { bowPull } from "../lib/bowPull";
import { Logo } from "../components/Logo";
import { LangSwitch } from "../components/LangSwitch";
import { tr } from "../lib/i18n";

/**
 * Prijava i Registracija (faza 3, stavka 2). Van Layout-a: bez menija, jer ništa drugo ne radi bez prijave.
 * Kolačić prijave postavlja API (HttpOnly), pa JavaScript nikad ne vidi token. Posle prijave se keš
 * upita prazni, da podaci prethodnog korisnika ne ostanu na ekranu.
 *
 * Animacije („Animacije sistema”, styles.css „Prijava i registracija”): prozor se otvara iz linije, skener prelazi
 * preko forme dok traje provera, redovi „OK” se potvrđuju tek kad API zaista odgovori, pa „PRISTUP ODOBREN”
 * (ili buđenje igrača posle registracije) i prozor se sklopi. Greška trese prozor. Uz smanjene pokrete nema čekanja.
 * Logo je luk koji prati unos (lib/bowPull.ts): kucanje zateže tetivu, greška je popusti, uspešna prijava odapne strelu.
 */
export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

type Phase = "form" | "checking" | "granted" | "leaving";

function AuthForm({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("form");
  const [checks, setChecks] = useState<string[]>([]);
  // Broj grešaka: klasa auth-denied je u JSX-u (inače bi je React obrisao pri sledećem iscrtavanju),
  // a efekat ponovo pokreće animaciju za svaku novu grešku, ne samo prvu.
  const [denied, setDenied] = useState(0);
  const shell = useRef<HTMLDivElement>(null);
  const brand = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (denied === 0) return;
    replayClass(shell.current, "auth-denied");
    replayClass(brand.current, "bow-slack");
  }, [denied]);
  const register = mode === "register";
  const busy = phase !== "form";
  const pw = passwordRank(password);
  // Zaštićena ruta šalje ovde sa putanjom na kojoj je korisnik bio; posle prijave se vraća tamo.
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  function fail(message: string) {
    setPhase("form");
    setChecks([]);
    setError(message);
    setDenied((n) => n + 1);
    sfx("authNo");
  }

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (register && password !== repeat) {
      fail(tr("Lozinke se ne poklapaju.", "The passwords don't match."));
      return;
    }
    setPhase("checking");
    setDenied(0);
    setError(null);
    setChecks([]);
    const ok = (line: string) => setChecks((c) => [...c, line]);
    try {
      if (register) {
        await api.register(email.trim(), password);
        ok(tr("Nalog napravljen", "Account created"));
      }
      await api.login(email.trim(), password);
      ok(tr("Identitet potvrđen", "Identity confirmed"));
      queryClient.clear();
      // Isti upit koji Layout čita: sesija je stvarno otvorena, a Layout ga posle dobija iz keša.
      await queryClient.fetchQuery({ queryKey: ["me"], queryFn: api.me });
      ok(tr("Sesija otvorena", "Session opened"));
    } catch (err) {
      fail(err instanceof ApiError ? authErrorMessage(err.status, err.codes) : authErrorMessage(0, []));
      return;
    }
    setPhase("granted");
    sfx("authOk");
    await pause(register ? 1300 : 900);
    setPhase("leaving");
    await pause(450);
    navigate(from, { replace: true });
  }

  return (
    <div className="auth-page">
      <div className="scene" aria-hidden="true">
        <div className="scene-grid" />
        <div className="scene-vignette" />
        <div className="scene-scan" />
      </div>
      <main className="auth-main" tabIndex={-1}>
        <div ref={brand} className={`auth-brand${denied > 0 ? " bow-slack" : ""}${phase === "granted" || phase === "leaving" ? " bow-shot" : ""}`}
          style={{ "--pull": bowPull(email, password) } as CSSProperties} aria-hidden="true">
          <Logo size={112} />
          <div className="brand-name">Hunter Roadmap</div>
        </div>
        <div ref={shell} className={`auth-shell${denied > 0 ? " auth-denied" : ""}${phase === "checking" ? " auth-scanning" : ""}${phase === "leaving" ? " auth-leaving" : ""}`}>
          <i className="auth-beam" aria-hidden="true" />
          <Window title={register ? tr("Registracija", "Sign up") : tr("Prijava", "Sign in")} level={1} glass>
            <p className="auth-lead">
              {register
                ? tr("Novi lovac. Napredak, niz dana i podešavanja su samo tvoji.", "A new hunter. Your progress, streak and settings are yours alone.")
                : tr("Sistem čeka. Prijavi se da nastaviš gde si stao.", "The system is waiting. Sign in to pick up where you left off.")}
            </p>
            <form className="auth-form" onSubmit={handleSubmit} noValidate hidden={register && phase !== "form" && phase !== "checking"}>
              <label className="field">
                <span className="win-label">Email</span>
                <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>
              {/* Napomena je van <label>-a, da ne uđe u ime polja; sa poljem je vezuje aria-describedby. */}
              <div className="field">
                <label className="field">
                  <span className="win-label">{tr("Lozinka", "Password")}</span>
                  <input type="password" autoComplete={register ? "new-password" : "current-password"} required minLength={register ? 8 : undefined}
                    value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby={register ? "pw-hint pw-rank" : undefined} />
                </label>
                {register && (
                  <>
                    <div className="pw-segs" aria-hidden="true">
                      {PASSWORD_RANKS.map((r, i) => <i key={r} className={i < pw.segments ? "on" : ""} />)}
                    </div>
                    <div className="row between field-hint">
                      <span id="pw-hint">{tr("Bar 8 znakova.", "At least 8 characters.")}</span>
                      <span id="pw-rank" className="pw-rank">{pw.rank ? tr(`Rang lozinke: ${pw.rank}`, `Password rank: ${pw.rank}`) : password ? tr("Prekratka", "Too short") : ""}</span>
                    </div>
                  </>
                )}
              </div>
              {register && (
                <label className="field">
                  <span className="win-label">{tr("Ponovi lozinku", "Repeat password")}</span>
                  <input type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
                </label>
              )}
              {error && <p className="auth-error" role="alert">{tr("[ SISTEM ]", "[ SYSTEM ]")} {error}</p>}
              <button type="submit" className="btn primary" disabled={busy || !email || !password}>
                {busy ? tr("Provera…", "Checking…") : register ? tr("Napravi nalog", "Create account") : tr("Prijavi se", "Sign in")}
              </button>
            </form>

            {checks.length > 0 && (
              <ul className="auth-checks" aria-live="polite">
                {checks.map((c) => <li key={c}><span>{c}</span><em>OK</em></li>)}
              </ul>
            )}
            {(phase === "granted" || phase === "leaving") && (register ? <Awaken /> : <p className="auth-granted">{tr("PRISTUP ODOBREN", "ACCESS GRANTED")}</p>)}

            {phase === "form" && (
              <p className="auth-switch">
                {register ? (
                  <>{tr("Već imaš nalog?", "Already have an account?")} <Link to="/login" state={location.state}>{tr("Prijavi se", "Sign in")}</Link></>
                ) : (
                  <>{tr("Nemaš nalog?", "No account yet?")} <Link to="/register" state={location.state}>{tr("Registruj se", "Sign up")}</Link></>
                )}
              </p>
            )}
          </Window>
        </div>
        <LangSwitch />
      </main>
    </div>
  );
}

/** Buđenje igrača posle registracije: romb ranga se iscrta, slovo E iskoči, talas svetla. */
function Awaken() {
  return (
    <div className="awaken">
      <svg viewBox="0 0 96 96" aria-hidden="true">
        <circle className="awaken-wave" cx="48" cy="48" r="30" />
        <path className="awaken-rhomb" d="M48 4 92 48 48 92 4 48Z" />
        <text className="awaken-letter" x="48" y="63">E</text>
      </svg>
      <p className="auth-granted awaken-text">{tr("[ SISTEM ] Postao si igrač. Rang E, nivo 1.", "[ SYSTEM ] You have become a player. Rank E, level 1.")}</p>
    </div>
  );
}
