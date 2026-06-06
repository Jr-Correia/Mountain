import { useEffect, useRef, useState } from "react";
import type { AskResult } from "../api";
import { Panel } from "./system/Panel";
import { VizRenderer } from "./VizRenderer";
import { SourceList } from "./SourceList";

/** Valida uma mensagem de resize vinda do iframe e devolve a altura clampada, ou null. SEGURANÇA. */
export function resizeHeightFromMessage(e: MessageEvent, iframeWindow: Window | null | undefined): number | null {
  if (!iframeWindow || e.source !== iframeWindow) return null;        // só ESTE iframe
  if (!e.data || (e.data as any).type !== "mtn-resize") return null;
  const h = Number((e.data as any).height);
  if (!Number.isFinite(h)) return null;
  return Math.min(2000, Math.max(120, Math.ceil(h) + 8));              // clampa 120..2000
}

export function AnswerPanel({ result, onAsk }: { result: AskResult; onAsk?: (q: string) => void }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [frameH, setFrameH] = useState(320);
  useEffect(() => {
    function onMsg(e: MessageEvent) {
      const h = resizeHeightFromMessage(e, iframeRef.current?.contentWindow);
      if (h !== null) setFrameH(h);
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const sqlSource = result.sources?.find((s) => s.kind === "query");
  const suggestions = result.suggestions ?? [];

  if (result.unanswerable) {
    return (
      <Panel title="Sem resposta" dot={false} bodyStyle={{ padding: 14 }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: "var(--watch)" }}>Ainda não consigo responder a isto.</p>
        <p style={{ marginTop: 4, fontSize: 12, color: "var(--ink-3)" }}>{result.unanswerable.reason}</p>
        {suggestions.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <p className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)", marginBottom: 6 }}>EXPERIMENTA ANTES:</p>
            <div className="sugg">
              {suggestions.map((s) => <button key={s} onClick={() => onAsk?.(s)}>{s}</button>)}
            </div>
          </div>
        )}
      </Panel>
    );
  }
  return (
    <Panel title="Resposta" right={result.capabilityId ? <span className="mono" style={{ fontSize: 9.5 }}>{result.capabilityId}</span> : undefined} bodyStyle={{ padding: 14 }}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: "var(--ink)" }}>{result.narrative}</p>
      {result.presentation?.html ? (
        <iframe
          ref={iframeRef}
          title="Apresentação gerada"
          sandbox="allow-scripts"
          srcDoc={result.presentation.html}
          style={{ width: "100%", height: frameH, border: "1px solid var(--ink-7, #1b2333)", borderRadius: 6, marginTop: 12, background: "#0b0f17" }}
        />
      ) : null}
      <div style={{ marginTop: 14 }}><VizRenderer viz={result.viz} /></div>
      {result.notes?.length ? (
        <ul style={{ marginTop: 12, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}>
          {result.notes.map((n, i) => <li key={i} className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)" }}>⚠ {n}</li>)}
        </ul>
      ) : null}
      {sqlSource?.meta?.sql ? (
        <details style={{ marginTop: 12 }}>
          <summary className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)", cursor: "pointer" }}>VER SQL EXECUTADA</summary>
          <pre className="mono" style={{ marginTop: 6, fontSize: 11, whiteSpace: "pre-wrap", color: "var(--ink-3)", background: "rgba(255,255,255,0.05)", padding: 10, borderRadius: 4 }}>{String(sqlSource.meta.sql)}</pre>
        </details>
      ) : null}
      {result.presentation?.html ? (
        <details style={{ marginTop: 8 }}>
          <summary className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)", cursor: "pointer" }}>VER CÓDIGO DA APRESENTAÇÃO</summary>
          <pre className="mono" style={{ marginTop: 6, fontSize: 11, whiteSpace: "pre-wrap", color: "var(--ink-3)", background: "rgba(255,255,255,0.05)", padding: 10, borderRadius: 4, maxHeight: 240, overflow: "auto" }}>{result.presentation.html}</pre>
        </details>
      ) : null}
      <div style={{ marginTop: 12 }}><SourceList sources={result.sources} /></div>
    </Panel>
  );
}
