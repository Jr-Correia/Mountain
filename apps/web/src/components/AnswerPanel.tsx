import type { AskResult } from "../api";
import { Panel } from "./system/Panel";
import { VizRenderer } from "./VizRenderer";
import { SourceList } from "./SourceList";

export function AnswerPanel({ result }: { result: AskResult }) {
  if (result.unanswerable) {
    return (
      <Panel title="Sem resposta" dot={false} bodyStyle={{ padding: 14 }}>
        <p style={{ fontSize: 13, fontWeight: 600, color: "var(--watch)" }}>Ainda não consigo responder a isto.</p>
        <p style={{ marginTop: 4, fontSize: 12, color: "var(--ink-3)" }}>{result.unanswerable.reason}</p>
      </Panel>
    );
  }
  return (
    <Panel title="Resposta" right={result.capabilityId ? <span className="mono" style={{ fontSize: 9.5 }}>{result.capabilityId}</span> : undefined} bodyStyle={{ padding: 14 }}>
      <p style={{ fontSize: 14, lineHeight: 1.6, color: "var(--ink)" }}>{result.narrative}</p>
      <div style={{ marginTop: 14 }}><VizRenderer viz={result.viz} /></div>
      {result.notes?.length ? (
        <ul style={{ marginTop: 12, paddingLeft: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 2 }}>
          {result.notes.map((n, i) => <li key={i} className="mono" style={{ fontSize: 10.5, color: "var(--ink-3)" }}>⚠ {n}</li>)}
        </ul>
      ) : null}
      <div style={{ marginTop: 12 }}><SourceList sources={result.sources} /></div>
    </Panel>
  );
}
