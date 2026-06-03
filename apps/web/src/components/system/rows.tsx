import { riscoColor, sevColor, daysAgo } from "./console-format";
import { Meter } from "./charts";
import { eur } from "../../format";

export type EntKind = "empresa" | "organismo" | "pessoa";

export function EntAvatar({ kind, nome }: { kind: EntKind; nome: string }) {
  const init = kind === "pessoa" ? nome.replace(/[^A-ZÁÉ]/g, "").slice(0, 2) : nome.slice(0, 2).toUpperCase();
  return <span className={`avatar ${kind}`}>{init}</span>;
}

export function KindTag({ kind }: { kind: EntKind }) {
  const m: Record<EntKind, string> = { empresa: "EMPRESA", organismo: "ORGANISMO", pessoa: "PESSOA" };
  return <span className="tag">{m[kind]}</span>;
}

export function RiscoChip({ r }: { r: number }) {
  const lvl = r > 0.66 ? "ALTO" : r > 0.4 ? "MÉDIO" : "BAIXO";
  const c = riscoColor(r);
  return <span className="chip" style={{ color: c, borderColor: `color-mix(in oklch, ${c}, transparent 55%)` }}>RISCO {lvl}</span>;
}

export function SevChip({ sev }: { sev: "alto" | "medio" | "baixo" }) {
  const m = { alto: "ALTO", medio: "MÉDIO", baixo: "BAIXO" } as const;
  const c = sevColor(sev);
  return <span className="chip" style={{ color: c, borderColor: `color-mix(in oklch, ${c}, transparent 50%)` }}>{m[sev]}</span>;
}

export interface SignalRowVM {
  id: string; sev: "alto" | "medio" | "baixo"; tipo: string; txt: string;
  entidade?: string; entidadeNome?: string; contrato?: string; valor?: number; confianca?: number; data?: number;
}

export function SignalRow({ s, onEntity, compact }: { s: SignalRowVM; onEntity?: (id: string) => void; compact?: boolean }) {
  return (
    <div className="row-card" onClick={() => s.entidade && onEntity?.(s.entidade)}>
      <span className="tdot" style={{ background: sevColor(s.sev), width: 9, height: 9 }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
          <span className="mono" style={{ fontSize: 9.5, color: sevColor(s.sev), letterSpacing: "0.08em" }}>{s.tipo}</span>
          <span style={{ fontSize: 12.5, fontWeight: 500 }}>{s.txt}</span>
          {s.data != null && <span className="mono" style={{ marginLeft: "auto", fontSize: 10, color: "var(--ink-3)" }}>{daysAgo(s.data)}</span>}
        </div>
        {!compact && (s.entidadeNome || s.contrato) && (
          <div className="mono" style={{ fontSize: 10, color: "var(--ink-3)", marginTop: 2 }}>
            {[s.entidadeNome, s.contrato, s.valor != null ? eur(s.valor) : null, s.confianca != null ? `conf ${(s.confianca * 100).toFixed(0)}%` : null].filter(Boolean).join(" · ")}
          </div>
        )}
      </div>
    </div>
  );
}

export interface EntityRowVM {
  id: string; nome: string; kind: EntKind; risco: number;
  distritoNome?: string; setorNome?: string; sinaisN?: number;
}

export function EntityRow({ e, onPick, selected }: { e: EntityRowVM; onPick?: (id: string) => void; selected?: string }) {
  return (
    <div className={`row-card${selected === e.id ? " sel" : ""}`} onClick={() => onPick?.(e.id)}>
      <EntAvatar kind={e.kind} nome={e.nome} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "baseline" }}>
          <span style={{ fontSize: 13, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{e.nome}</span>
          {!!e.sinaisN && <span className="mono" style={{ fontSize: 9, color: "var(--hostile)" }}>⚑{e.sinaisN}</span>}
        </div>
        <div className="mono" style={{ fontSize: 9.5, color: "var(--ink-3)" }}>{[e.id, e.distritoNome, e.setorNome].filter(Boolean).join(" · ")}</div>
      </div>
      <div style={{ width: 64, flex: "none" }}>
        <Meter v={e.risco} />
        <div className="mono" style={{ fontSize: 9, color: "var(--ink-3)", textAlign: "right", marginTop: 2 }}>{(e.risco * 100).toFixed(0)}%</div>
      </div>
    </div>
  );
}
