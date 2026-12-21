/**
 * Zvuk sistema (16. 12. 2026, artifact „Zvuci i animacije A/B”, izbor: uglavnom A „Kristal”, ponegde B „Puls”).
 * Svaki zvuk se pravi u pregledaču preko Web Audio API-ja (oscilatori, šum, filter, kratak odjek), pa nema
 * audio fajlova, licenci ni nove biblioteke. Zvuk je udobnost po uređaju (laptop ima zvučnike, telefon u
 * javnom prevozu nema), pa se podešavanje čuva u localStorage, kao keš teme za boot, a ne u bazi.
 * Podrazumevano je isključen, da nikoga ne iznenadi; pregledač ionako ne pušta zvuk pre prvog klika.
 */

export type SfxName =
  | "boot" | "authOk" | "authNo" | "notice" | "toastInfo" | "toastGold" | "toastBad"
  | "xp" | "level" | "gate" | "rank" | "boss" | "cleared" | "penalty" | "item" | "check"
  | "click" | "menuOpen" | "menuClose" | "nav" | "flip" | "timer"
  | "rateKnew" | "ratePartial" | "rateForgot" | "result" | "point" | "streak" | "title" | "stone" | "report";

/** Sitni zvuci interfejsa: čuju se često, pa imaju poseban prekidač. */
const UI_SOUNDS: ReadonlySet<SfxName> = new Set(["click", "menuOpen", "menuClose", "nav", "timer"]);

export interface SoundPrefs { on: boolean; ui: boolean; volume: number }
export const DEFAULT_SOUND: SoundPrefs = { on: false, ui: true, volume: 0.6 };
const KEY = "hunter.sound";

/** Čita sačuvano podešavanje; sve što nije ispravno pada na podrazumevano (localStorage je nepouzdan ulaz). */
export function parseSoundPrefs(raw: string | null): SoundPrefs {
  if (!raw) return DEFAULT_SOUND;
  try {
    const v = JSON.parse(raw) as Partial<SoundPrefs>;
    const volume = typeof v.volume === "number" && Number.isFinite(v.volume) ? Math.min(1, Math.max(0, v.volume)) : DEFAULT_SOUND.volume;
    return { on: v.on === true, ui: v.ui !== false, volume };
  } catch {
    return DEFAULT_SOUND;
  }
}

/** Da li se zvuk pušta uz ova podešavanja. */
export function shouldPlay(prefs: SoundPrefs, name: SfxName): boolean {
  return prefs.on && prefs.volume > 0 && (prefs.ui || !UI_SOUNDS.has(name));
}

// ---------- podešavanje (mala prodavnica van React-a, kao lib/toasts.ts) ----------

let prefs: SoundPrefs = (() => {
  try { return parseSoundPrefs(localStorage.getItem(KEY)); } catch { return DEFAULT_SOUND; }
})();
const listeners = new Set<() => void>();

export const getSoundPrefs = () => prefs;
export function subscribeSound(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function setSoundPrefs(next: Partial<SoundPrefs>) {
  prefs = { ...prefs, ...next };
  try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* važi do osvežavanja stranice */ }
  if (master) master.gain.value = prefs.volume * GAIN;
  listeners.forEach((l) => l());
}

// ---------- zvučni motor ----------

/** Ukupna jačina pri klizaču na 100%: zvuci su dodatak, ne smeju da nadjačaju muziku ili video. */
const GAIN = 0.65;
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let comp: DynamicsCompressorNode | null = null;
let reverb: ConvolverNode | null = null;

function engine(): AudioContext | null {
  if (ctx) return ctx;
  if (typeof AudioContext === "undefined") return null;
  ctx = new AudioContext();
  comp = ctx.createDynamicsCompressor();
  master = ctx.createGain();
  master.gain.value = prefs.volume * GAIN;
  comp.connect(master).connect(ctx.destination);
  // Kratak odjek (1,3 s) od šuma koji brzo opada: „holografski” prostor bez fajla sa impulsom.
  reverb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 1.3);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4.5);
  }
  reverb.buffer = buf;
  reverb.connect(comp);
  return ctx;
}

/** Šalje zvuk na izlaz i deo u odjek (`wet`). */
function out(node: AudioNode, wet = 0.22) {
  node.connect(comp!);
  if (wet > 0) {
    const g = ctx!.createGain();
    g.gain.value = wet;
    node.connect(g).connect(reverb!);
  }
}

function envelope(g: GainNode, t: number, peak: number, attack: number, end: number) {
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + end);
}

function osc(type: OscillatorType, f: number, t: number, dur: number, vol: number, wet = 0.22, lowpass?: number) {
  const a = ctx!;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.value = f;
  envelope(g, t, vol, 0.004, dur);
  let n: AudioNode = o;
  if (lowpass) {
    const fl = a.createBiquadFilter();
    fl.type = "lowpass";
    fl.frequency.value = lowpass;
    o.connect(fl);
    n = fl;
  }
  n.connect(g);
  out(g, wet);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A „Kristal”: osnovni ton + neharmonijski prizvuci (2,76× i 5,4×), pa zvuči kao staklo ili metal. */
function ping(f: number, t: number, dur = 1, vol = 0.15, type: OscillatorType = "sine", wet = 0.22) {
  for (const [m, a] of [[1, 1], [1.006, 0.6], [2.76, 0.3], [5.4, 0.12]]) osc(type, f * m, t, m > 2 ? dur / 2.5 : dur, vol * a, wet);
}

/** B „Puls”: kratak digitalni ton kroz lowpass, skoro bez odjeka. */
function blip(f: number, t: number, dur = 0.12, vol = 0.12, type: OscillatorType = "square") {
  osc(type, f, t, dur, vol, 0.06, 3200);
}

function noiseBuffer(dur: number): AudioBuffer {
  const a = ctx!;
  const b = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}

/** „Whoosh”: šum kroz bandpass filter koji klizi od `from` do `to` Hz. */
function whoosh(t: number, dur: number, vol: number, from: number, to: number, wet = 0.22) {
  const a = ctx!;
  const n = a.createBufferSource();
  n.buffer = noiseBuffer(dur);
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = 2.5;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  n.connect(f).connect(g);
  out(g, wet);
  n.start(t);
}

/** Kratak udarac šuma (pečat, klik). */
function hit(t: number, dur: number, vol: number, highpass = 3000) {
  const a = ctx!;
  const n = a.createBufferSource();
  const b = noiseBuffer(dur);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] *= 1 - i / d.length;
  n.buffer = b;
  const f = a.createBiquadFilter();
  f.type = "highpass";
  f.frequency.value = highpass;
  const g = a.createGain();
  g.gain.value = vol;
  n.connect(f).connect(g);
  out(g, 0.1);
  n.start(t);
}

/** Dubok „rise” pred veliki trenutak. */
function rise(t: number, dur: number, vol: number, from: number, to: number, type: OscillatorType = "sawtooth", wet = 0.22, lowpass = 1600) {
  const a = ctx!;
  const o = a.createOscillator();
  const g = a.createGain();
  const f = a.createBiquadFilter();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  f.type = "lowpass";
  f.frequency.value = lowpass;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + dur * 0.8);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.1);
  o.connect(f).connect(g);
  out(g, wet);
  o.start(t);
  o.stop(t + dur + 0.15);
}

/** Dubok udarac (sinus koji pada). */
function thud(t: number, vol = 0.4, f = 120) {
  const a = ctx!;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = "sine";
  o.frequency.setValueAtTime(f, t);
  o.frequency.exponentialRampToValueAtTime(f / 3, t + 0.3);
  envelope(g, t, vol, 0.005, 0.35);
  o.connect(g);
  out(g, 0.05);
  o.start(t);
  o.stop(t + 0.4);
}

/** Zvuci po događaju. Vremena prate animacije u styles.css („Animacije sistema 3”). */
const SOUNDS: Record<SfxName, (t: number) => void> = {
  boot: (t) => { whoosh(t, 0.25, 0.12, 700, 7000); ping(1568, t + 0.2, 1.4, 0.15); ping(2093, t + 0.28, 1.6, 0.11); },
  authOk: (t) => { whoosh(t, 0.2, 0.1, 800, 6000); ping(1760, t + 0.15, 1.2, 0.14); ping(2349, t + 0.23, 1.3, 0.1); },
  authNo: (t) => { ping(622, t, 0.6, 0.16, "triangle"); ping(554, t + 0.2, 0.9, 0.16, "triangle"); },
  notice: (t) => { whoosh(t, 0.2, 0.13, 700, 7000); ping(1568, t + 0.34, 1.4, 0.15); ping(2093, t + 0.42, 1.6, 0.11); },
  toastInfo: (t) => { blip(1175, t, 0.05, 0.07); blip(1760, t + 0.06, 0.1, 0.07); },
  toastGold: (t) => { [988, 1319, 1760].forEach((f, i) => blip(f, t + i * 0.05, 0.08, 0.07)); },
  toastBad: (t) => { blip(220, t, 0.12, 0.1); blip(165, t + 0.12, 0.2, 0.1); },
  xp: (t) => { ping(1319, t, 0.5, 0.1); ping(1760, t + 0.06, 0.7, 0.08); },
  level: (t) => {
    rise(t + 0.1, 0.4, 0.1, 55, 600);
    whoosh(t + 0.1, 0.4, 0.2, 150, 9000);
    ping(1047, t + 0.45, 2.2, 0.18);
    ping(1568, t + 0.45, 2.2, 0.12);
    [1319, 1568, 2093, 2637].forEach((f, i) => ping(f, t + 0.8 + i * 0.1, 1.6, 0.08));
  },
  gate: (t) => {
    whoosh(t + 0.2, 1.2, 0.18, 150, 1400, 0.35);
    ping(196, t + 0.3, 1.8, 0.15, "sine", 0.3);
    ping(147, t + 0.3, 1.8, 0.1, "sine", 0.3);
    [1568, 2093].forEach((f, i) => ping(f, t + 1.3 + i * 0.1, 1.2, 0.07));
  },
  rank: (t) => { whoosh(t, 0.5, 0.15, 300, 6000); [784, 988, 1175].forEach((f, i) => ping(f, t + 1 + i * 0.07, 1.3, 0.13)); ping(2349, t + 1.15, 1.5, 0.06); },
  boss: (t) => {
    [0, 0.5, 1].forEach((d) => { ping(98, t + d, 0.6, 0.25, "triangle", 0.3); ping(82, t + d + 0.12, 0.5, 0.18, "triangle", 0.3); });
    whoosh(t + 1.4, 0.6, 0.15, 200, 1200, 0.3);
  },
  cleared: (t) => {
    whoosh(t, 0.5, 0.15, 300, 8000);
    [523, 659, 784, 1047].forEach((f) => ping(f, t + 0.45, 2.6, 0.08));
    [1568, 2093, 2637, 3136].forEach((f, i) => ping(f, t + 0.8 + i * 0.15, 1.2, 0.06));
  },
  penalty: (t) => { [0, 0.45, 0.9].forEach((d) => { ping(659, t + d, 0.4, 0.14, "triangle"); ping(587, t + d + 0.2, 0.4, 0.14, "triangle"); }); },
  item: (t) => { blip(988, t, 0.07, 0.08); blip(1319, t + 0.07, 0.3, 0.08); },
  check: (t) => { blip(1200, t, 0.04, 0.06); blip(1600, t + 0.04, 0.06, 0.06); },
  click: (t) => { blip(1800, t, 0.02, 0.05); },
  menuOpen: (t) => { blip(660, t, 0.04, 0.06); blip(990, t + 0.05, 0.06, 0.06); },
  menuClose: (t) => { blip(990, t, 0.04, 0.05); blip(660, t + 0.05, 0.06, 0.05); },
  nav: (t) => { blip(1320, t, 0.025, 0.04); },
  flip: (t) => { whoosh(t, 0.22, 0.09, 1200, 6000); ping(2093, t + 0.2, 0.4, 0.04); },
  timer: (t) => { blip(1000, t, 0.03, 0.07); },
  rateKnew: (t) => { blip(880, t, 0.05, 0.07); blip(1320, t + 0.06, 0.12, 0.07); hit(t + 0.1, 0.08, 0.08); },
  ratePartial: (t) => { blip(660, t, 0.06, 0.06); blip(880, t + 0.08, 0.12, 0.06); hit(t + 0.1, 0.08, 0.06); },
  rateForgot: (t) => { blip(196, t, 0.12, 0.09, "sawtooth"); thud(t, 0.25, 90); },
  result: (t) => { ping(1568, t + 0.6, 1.4, 0.13); ping(2093, t + 0.68, 1.5, 0.09); },
  point: (t) => { blip(700, t, 0.04, 0.06); blip(1050, t + 0.15, 0.12, 0.08); thud(t + 0.15, 0.2, 180); },
  streak: (t) => { whoosh(t, 0.6, 0.12, 200, 3000, 0.25); ping(1175, t + 0.4, 1, 0.09); ping(1568, t + 0.5, 1.1, 0.07); },
  title: (t) => { for (let i = 0; i < 10; i++) ping(2400 + (i % 3) * 120, t + 0.1 + i * 0.05, 0.08, 0.02, "sine", 0.05); ping(1568, t + 0.7, 1.2, 0.1); },
  stone: (t) => { [0, 1].forEach((d) => ping(784, t + d, 0.9, 0.07)); rise(t + 1, 0.9, 0.06, 400, 1600, "sine", 0.3, 4000); ping(1568, t + 1.9, 1.4, 0.13); ping(2349, t + 1.95, 1.4, 0.08); },
  report: (t) => { [0, 1, 2, 3].forEach((i) => { whoosh(t + 0.1 + i * 0.25, 0.25, 0.05, 800, 4000); ping(1175 + i * 120, t + 0.5 + i * 0.25, 0.4, 0.06); }); },
};

/** Pušta zvuk događaja ako je zvuk uključen. Greške (nema Web Audio, pregledač ga blokira) se tiho preskaču. */
export function sfx(name: SfxName) {
  if (!shouldPlay(prefs, name)) return;
  try {
    const a = engine();
    if (!a) return;
    if (a.state === "suspended") void a.resume();
    SOUNDS[name](a.currentTime + 0.03);
  } catch {
    /* zvuk je dodatak: aplikacija radi i bez njega */
  }
}
