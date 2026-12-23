import { useEffect } from "react";

/**
 * Test, boss i simulacija: glavni meni nestane, da ne prekriva odgovore i ne odvlači pažnju. Oznaka je na <html>
 * (`data-focus`), jer meni crta Layout, a kad fokus počinje i prestaje zna stranica. Izlaz je dugme na samoj strani.
 */
export function useFocusMode(on: boolean) {
  useEffect(() => {
    if (!on) return;
    document.documentElement.dataset.focus = "on";
    return () => { delete document.documentElement.dataset.focus; };
  }, [on]);
}

export const inFocusMode = () => document.documentElement.dataset.focus === "on";
