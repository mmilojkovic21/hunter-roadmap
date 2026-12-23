import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, isUnauthorized } from "../api";
import { Loading } from "./common";
import { Toasts } from "./Toasts";
import { sfx } from "../lib/sfx";
import { Dock, Island, MoreSheet, SystemWindow, TabBar, TopBar, useMenuData, useSwipeNav, useSystemKey } from "./Menu";
import { tr } from "../lib/i18n";

export function Layout() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Ko je prijavljen. Bez prijave nijedan drugi upit nema smisla (API vraća 401), pa čekaju na ovaj.
  const me = useQuery({ queryKey: ["me"], queryFn: api.me });
  const settings = useQuery({ queryKey: ["settings"], queryFn: api.settings, enabled: me.isSuccess });
  const [sysOpen, setSysOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  useSystemKey(setSysOpen);
  const swipe = useSwipeNav();

  // Zvuk interfejsa: tihi klik na dugmad sistema i kratak zvuk pri prelazu na drugu stranu (lib/sfx.ts).
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest(".btn, .stat-add, .pill, [role=switch], [role=radio], .dock a, .bt, .tb-pill, .tabbar a, .tabbar button")) sfx("click");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);
  const lastPath = useRef(location.pathname);
  useEffect(() => {
    if (location.pathname === lastPath.current) return;
    lastPath.current = location.pathname;
    sfx("nav");
  }, [location.pathname]);

  // Tema i sjaj se primenjuju na <html>, pa ih koriste svi ekrani (styles.css).
  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    const root = document.documentElement;
    root.dataset.theme = s.theme;
    root.dataset.glow = s.glow ? "on" : "off";
    root.dataset.motion = s.reduceMotion ? "reduce" : "full";
    root.dataset.scan = s.scanLines ? "on" : "off";
    // Keš za boot ekran (index.html): pri sledećem učitavanju tema i animacije važe pre nego što API odgovori.
    try {
      localStorage.setItem("hunter.settings", JSON.stringify({ theme: s.theme, glow: s.glow, reduceMotion: s.reduceMotion, scanLines: s.scanLines }));
    } catch {
      /* bez keša boot koristi podrazumevanu temu */
    }
  }, [settings.data]);

  async function logout() {
    try {
      await api.logout();
    } finally {
      queryClient.clear();   // podaci ovog korisnika ne smeju da ostanu u kešu za sledećeg
      navigate("/login", { replace: true });
    }
  }

  // Zaštićene rute: bez prijave na Prijavu, uz putanju da se posle vrati ovde.
  if (isUnauthorized(me.error)) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (!me.data) return me.error ? <main className="main"><p role="alert">{tr("Sistem nedostupan.", "The system is unavailable.")}</p></main> : null;

  return (
    <div className="app">
      {/* Pozadina kao scena (Sistem 2.0): mreža koja klizi, vinjeta, scan linije. Samo dekor, ne prima klikove. */}
      <div className="scene" aria-hidden="true">
        <div className="scene-grid" />
        <div className="scene-vignette" />
        <div className="scene-scan" />
      </div>
      <SignedIn email={me.data.email} sysOpen={sysOpen} setSysOpen={setSysOpen} moreOpen={moreOpen} setMoreOpen={setMoreOpen} onLogout={logout}>
        {/* tabIndex -1: boot ekran posle nestanka prebacuje fokus ovde (programski, ne tabom). */}
        <main className="main" tabIndex={-1} {...swipe}>
          {/* Stranice su lazy: dok se deo bundle-a preuzima, meni ostaje, a umesto sadržaja ide Loading. */}
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
      </SignedIn>
      <Toasts />
    </div>
  );
}

/**
 * Meni prijavljenog korisnika (components/Menu.tsx): upiti za značke kreću tek posle prijave.
 * Uz aktivnu kaznu ide crvena vinjeta preko ekrana; strane ostaju otvorene.
 */
function SignedIn({ email, sysOpen, setSysOpen, moreOpen, setMoreOpen, onLogout, children }: {
  email: string; sysOpen: boolean; setSysOpen: (open: boolean) => void; moreOpen: boolean; setMoreOpen: (open: boolean) => void;
  onLogout: () => void; children: ReactNode;
}) {
  const data = useMenuData();
  return (
    <>
      {data.counts.penalty && <div className="penalty-vignette" aria-hidden="true" />}
      <TopBar data={data} sysOpen={sysOpen} onSystem={() => setSysOpen(true)} />
      <Island data={data} sysOpen={sysOpen} onSystem={() => setSysOpen(!sysOpen)} />
      {children}
      <Dock counts={data.counts} />
      <TabBar counts={data.counts} moreOpen={moreOpen} onMore={() => setMoreOpen(!moreOpen)} />
      <SystemWindow open={sysOpen} onClose={() => setSysOpen(false)} data={data} email={email} onLogout={onLogout} />
      <MoreSheet open={moreOpen} onClose={() => setMoreOpen(false)} counts={data.counts} email={email} onLogout={onLogout} />
    </>
  );
}
