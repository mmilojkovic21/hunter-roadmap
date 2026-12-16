/**
 * Poruke sistema u uglu ekrana (kratka obaveštenja: nova titula, izvučena senka, level up iz arene).
 * Mala prodavnica van React-a, da svaka stranica može da pošalje poruku bez konteksta i bez nove biblioteke;
 * komponenta Toasts je čita preko useSyncExternalStore. Poruke nestaju same; najviše 3 odjednom.
 */
import { sfx } from "./sfx";

export type ToastTone = "info" | "gold" | "bad";
export interface Toast { id: number; text: string; tone: ToastTone; leaving: boolean }

export const TOAST_MS = 3500;
/** Trajanje izlazne animacije (styles.css, toast-out). */
export const TOAST_OUT_MS = 350;
const MAX = 3;

let items: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: readonly Toast[]) {
  items = next;
  listeners.forEach((l) => l());
}

/** `silent`: stranica pušta svoj zvuk za isti događaj (npr. nov predmet), pa poruka ne dodaje još jedan. */
export function pushToast(text: string, tone: ToastTone = "info", silent = false): number {
  const id = nextId++;
  set([...items, { id, text, tone, leaving: false }].slice(-MAX));
  if (!silent) sfx(tone === "gold" ? "toastGold" : tone === "bad" ? "toastBad" : "toastInfo");
  setTimeout(() => dismissToast(id), TOAST_MS);
  return id;
}

/** Prvo izlazna animacija, pa uklanjanje. */
export function dismissToast(id: number) {
  if (!items.some((t) => t.id === id && !t.leaving)) return;
  set(items.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
  setTimeout(() => set(items.filter((t) => t.id !== id)), TOAST_OUT_MS);
}

export function subscribeToasts(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const getToasts = () => items;
