import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Density = "compact" | "regular" | "comfy";
export interface Tweaks {
  accent: string;
  density: Density;
  scanlines: boolean;
}

export const DEFAULT_TWEAKS: Tweaks = { accent: "#5cc7e0", density: "regular", scanlines: true };
export const ACCENTS = ["#5cc7e0", "#e0a23a", "#5fcf8e", "#9b8cff", "#e8704f"];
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

/** Painel flutuante de Tweaks (canto inferior-direito). */
export function TweaksPanel() {
  const { tweaks, setTweak } = useTweaks();
  const [open, setOpen] = useState(false);
  return (
    <div style={{ position: "fixed", right: 14, bottom: 34, zIndex: 120 }}>
      {open && (
        <div className="panel" style={{ width: 210, marginBottom: 8 }}>
          <div className="panel-h"><span className="dot" />APARÊNCIA</div>
          <div className="panel-b" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 12 }}>
            <div>
              <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)", letterSpacing: "0.12em", marginBottom: 6 }}>ACENTO</div>
              <div style={{ display: "flex", gap: 6 }}>
                {ACCENTS.map((c) => (
                  <button key={c} onClick={() => setTweak("accent", c)} title={c}
                    style={{ width: 22, height: 22, background: c, border: tweaks.accent === c ? "2px solid var(--ink)" : "1px solid var(--line)", cursor: "pointer" }} />
                ))}
              </div>
            </div>
            <div>
              <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)", letterSpacing: "0.12em", marginBottom: 6 }}>DENSIDADE</div>
              <div className="seg-ctrl">
                {DENSITIES.map((d) => (
                  <button key={d} className={tweaks.density === d ? "on" : ""} onClick={() => setTweak("density", d)}>{d}</button>
                ))}
              </div>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "var(--ink-2)", cursor: "pointer" }}>
              <input type="checkbox" checked={tweaks.scanlines} onChange={(e) => setTweak("scanlines", e.target.checked)} />
              Linhas de varredura
            </label>
          </div>
        </div>
      )}
      <button className="kbtn" onClick={() => setOpen((o) => !o)} style={{ float: "right" }}>⚙ TWEAKS</button>
    </div>
  );
}
