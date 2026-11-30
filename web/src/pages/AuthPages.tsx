import { useState, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api";
import { Window } from "../components/Window";
import { authErrorMessage } from "../lib/authErrors";

/**
 * Prijava i Registracija (faza 3, stavka 2). Van Layout-a: bez menija, jer ništa drugo ne radi bez prijave.
 * Kolačić prijave postavlja API (HttpOnly), pa JavaScript nikad ne vidi token. Posle prijave se keš
 * upita prazni, da podaci prethodnog korisnika ne ostanu na ekranu.
 */
export function LoginPage() {
  return <AuthForm mode="login" />;
}

export function RegisterPage() {
  return <AuthForm mode="register" />;
}

function AuthForm({ mode }: { mode: "login" | "register" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const register = mode === "register";
  // Zaštićena ruta šalje ovde sa putanjom na kojoj je korisnik bio; posle prijave se vraća tamo.
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  async function handleSubmit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (register && password !== repeat) {
      setError("Lozinke se ne poklapaju.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (register) await api.register(email.trim(), password);
      await api.login(email.trim(), password);
      queryClient.clear();
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? authErrorMessage(err.status, err.codes) : authErrorMessage(0, []));
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="scene" aria-hidden="true">
        <div className="scene-grid" />
        <div className="scene-vignette" />
        <div className="scene-scan" />
      </div>
      <main className="auth-main" tabIndex={-1}>
        <div className="auth-brand" aria-hidden="true">
          <div className="brand-mark">H</div>
          <div className="brand-name">Hunter Roadmap</div>
        </div>
        <Window title={register ? "Registracija" : "Prijava"} level={1} glass>
          <p className="auth-lead">
            {register
              ? "Novi lovac. Napredak, niz dana i podešavanja su samo tvoji."
              : "Sistem čeka. Prijavi se da nastaviš gde si stao."}
          </p>
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <label className="field">
              <span className="win-label">Email</span>
              <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            {/* Napomena je van <label>-a, da ne uđe u ime polja; sa poljem je vezuje aria-describedby. */}
            <div className="field">
              <label className="field">
                <span className="win-label">Lozinka</span>
                <input type="password" autoComplete={register ? "new-password" : "current-password"} required minLength={register ? 8 : undefined}
                  value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby={register ? "pw-hint" : undefined} />
              </label>
              {register && <span id="pw-hint" className="field-hint">Bar 8 znakova.</span>}
            </div>
            {register && (
              <label className="field">
                <span className="win-label">Ponovi lozinku</span>
                <input type="password" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
              </label>
            )}
            {error && <p className="auth-error" role="alert">[ SISTEM ] {error}</p>}
            <button type="submit" className="btn primary" disabled={busy || !email || !password}>
              {busy ? "Provera…" : register ? "Napravi nalog" : "Prijavi se"}
            </button>
          </form>
          <p className="auth-switch">
            {register ? (
              <>Već imaš nalog? <Link to="/login" state={location.state}>Prijavi se</Link></>
            ) : (
              <>Nemaš nalog? <Link to="/register" state={location.state}>Registruj se</Link></>
            )}
          </p>
        </Window>
      </main>
    </div>
  );
}
