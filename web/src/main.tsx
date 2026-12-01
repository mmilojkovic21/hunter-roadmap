import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, RouterProvider } from "react-router";
import { Layout } from "./components/Layout";
import { runBoot } from "./boot";
import { isUnauthorized } from "./api";
// Svaka stranica je poseban deo bundle-a i preuzima se tek kad se prvi put otvori (vodič, pogl. 28).
// Stranice izvoze imenovane komponente, a React.lazy traži default, pa se mapira ovde.
const StatusPage = lazy(() => import("./pages/StatusPage").then((m) => ({ default: m.StatusPage })));
const MapPage = lazy(() => import("./pages/MapPage").then((m) => ({ default: m.MapPage })));
const ChapterPage = lazy(() => import("./pages/ChapterPage").then((m) => ({ default: m.ChapterPage })));
const TestPage = lazy(() => import("./pages/TestPage").then((m) => ({ default: m.TestPage })));
const BossPage = lazy(() => import("./pages/BossPage").then((m) => ({ default: m.BossPage })));
const LibraryPage = lazy(() => import("./pages/LibraryPage").then((m) => ({ default: m.LibraryPage })));
const SettingsPage = lazy(() => import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })));
const ArenaPage = lazy(() => import("./pages/ArenaPage").then((m) => ({ default: m.ArenaPage })));
const SimulationPage = lazy(() => import("./pages/SimulationPage").then((m) => ({ default: m.SimulationPage })));
const InventoryPage = lazy(() => import("./pages/InventoryPage").then((m) => ({ default: m.InventoryPage })));
const ShadowsPage = lazy(() => import("./pages/ShadowsPage").then((m) => ({ default: m.ShadowsPage })));
const LoginPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import("./pages/AuthPages").then((m) => ({ default: m.RegisterPage })));
import "./styles.css";

const queryClient = new QueryClient({
  // Istekla sesija (401 na bilo kom upitu): ponovo se pita ko je prijavljen, a Layout tada šalje na Prijavu.
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (isUnauthorized(error) && query.queryKey[0] !== "me") void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
  }),
  defaultOptions: {
    // 401 se ne ponavlja: ponovni pokušaj ne može da prijavi korisnika.
    queries: { staleTime: 10_000, retry: (count, error) => !isUnauthorized(error) && count < 1, refetchOnWindowFocus: false },
  },
});

const router = createBrowserRouter([
  // Prijava i Registracija su van Layout-a (bez menija); Suspense jer su lazy.
  { path: "/login", element: <Suspense fallback={null}><LoginPage /></Suspense> },
  { path: "/register", element: <Suspense fallback={null}><RegisterPage /></Suspense> },
  {
    element: <Layout />,
    children: [
      { path: "/", element: <StatusPage /> },
      { path: "/map", element: <MapPage /> },
      { path: "/chapters/:id", element: <ChapterPage /> },
      { path: "/chapters/:id/test", element: <TestPage /> },
      { path: "/boss/:code", element: <BossPage /> },
      { path: "/arena", element: <ArenaPage /> },
      { path: "/simulation", element: <SimulationPage /> },
      { path: "/inventory", element: <InventoryPage /> },
      { path: "/shadows", element: <ShadowsPage /> },
      { path: "/library", element: <LibraryPage /> },
      { path: "/settings", element: <SettingsPage /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);

// Boot ekran iz index.html: podaci za „OK” redove idu kroz isti QueryClient, pa ostaju u kešu za prvu stranicu.
runBoot(queryClient);
