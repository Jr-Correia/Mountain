import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Density = "compact" | "regular" | "comfy";
export interface Tweaks {
  accent: string;
  density: Density;
  scanlines: boolean;
}

export const DEFAULT_TWEAKS: Tweaks = { accent: "#5cc7e0", density: "regular", scanlines: true };
const DENSITIES: Density[] = ["compact", "regular", "comfy"];
const STORAGE_KEY = "mtn.tweaks";

/** Faz merge seguro do JSON guardado com os defaults; ignora chaves/valores inválidos. */
export function parseTweaks(raw: string | null): Tweaks {
  if (!raw) return { ...DEFAULT_TWEAKS };
  let obj: Record<string, unknown>;
  try { obj = JSON.parse(raw) as Record<string, unknown>; } catch { return { ...DEFAULT_TWEAKS }; }
  const out: Tweaks = { ...DEFAULT_TWEAKS };
  if (typeof obj.accent === "string") out.accent = obj.accent;
  if (typeof obj.density === "string" && DENSITIES.includes(obj.density as Density)) out.density = obj.density as Density;
  if (typeof obj.scanlines === "boolean") out.scanlines = obj.scanlines;
  return out;
}

/** Aplica os tweaks ao <html> (efeito). */
export function applyTweaks(t: Tweaks): void {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  el.style.setProperty("--accent", t.accent);
  el.setAttribute("data-density", t.density);
}

interface Ctx { tweaks: Tweaks; setTweak: <K extends keyof Tweaks>(k: K, v: Tweaks[K]) => void; }
const TweaksContext = createContext<Ctx>({ tweaks: DEFAULT_TWEAKS, setTweak: () => {} });
export const useTweaks = () => useContext(TweaksContext);

export function TweaksProvider({ children }: { children: ReactNode }) {
  const [tweaks, setTweaks] = useState<Tweaks>(() =>
    parseTweaks(typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null),
  );
  useEffect(() => {
    applyTweaks(tweaks);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tweaks)); } catch { /* ignora */ }
  }, [tweaks]);
  const setTweak: Ctx["setTweak"] = (k, v) => setTweaks((s) => ({ ...s, [k]: v }));
  return <TweaksContext.Provider value={{ tweaks, setTweak }}>{children}</TweaksContext.Provider>;
}
