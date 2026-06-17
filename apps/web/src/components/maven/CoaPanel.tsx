import { useCallback, useEffect, useState } from "react";
import { getAsk, startCoaJob, type CoaResult } from "../../api";
import { Panel } from "../system/Panel";
import type { QueueItem } from "../../types";

type CoaState = "idle" | "loading" | "done" | "error";

export function CoaPanel({ item }: { item: QueueItem }) {
  const [state, setState] = useState<CoaState>("idle");
  const [result, setResult] = useState<CoaResult | null>(null);
  const [errMsg, setErrMsg] = useState("");

  const pollCoa = useCallback(async (jobId: string) => {
    let tries = 0;
    const poll = async () => {
      try {
        const j = await getAsk(jobId);
        if (j.status === "done" && j.result && (j.result as CoaResult).capabilityId === "coa") {
          setResult(j.result as CoaResult);
          setState("done");
          return;
        }
        if (j.status === "failed") {
          setErrMsg(j.error ?? "falhou");
          setState("error");
          return;
        }
        if (++tries < 60) setTimeout(poll, 1000);
        else {
          setErrMsg("demorou demasiado");
          setState("error");
        }
      } catch (e) {
        setErrMsg(String(e));
        setState("error");
      }
    };
    setTimeout(poll, 1000);
  }, []);

  const generate = useCallback(async () => {
    setState("loading");
    setResult(null);
    setErrMsg("");
    try {
      const { jobId } = await startCoaJob(item.id);
      await pollCoa(jobId);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : String(e));
      setState("error");
    }
  }, [item.id, pollCoa]);

  useEffect(() => {
    setState("idle");
    setResult(null);
    setErrMsg("");
  }, [item.id]);

  return (
    <Panel
      title="Roteiro de investigação"
      pad
      right={
        <button
          type="button"
          className="kbtn primary"
          disabled={state === "loading"}
          onClick={() => void generate()}
        >
          {state === "loading" ? "A gerar…" : "Gerar roteiro"}
        </button>
      }
    >
      <div style={{ fontSize: 11, color: "var(--ink-3)", marginBottom: 10 }}>
        Pistas para verificação — não veredictos.
      </div>

      {state === "error" && (
        <div style={{ fontSize: 12, color: "var(--bad)", marginBottom: 8 }}>{errMsg}</div>
      )}

      {state === "loading" && (
        <div style={{ fontSize: 12, color: "var(--ink-3)" }}>A planear passos e cruzar fontes…</div>
      )}

      {state === "done" && result && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {result.narrative && (
            <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{result.narrative}</div>
          )}

          {result.steps.length > 0 && (
            <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12 }}>
              {result.steps.map((step, i) => (
                <li key={`${step.capabilityId}-${i}`} style={{ marginBottom: 8 }}>
                  <strong>{step.label}</strong>
                  <span style={{ color: "var(--ink-3)", marginLeft: 6 }}>({step.capabilityId})</span>
                </li>
              ))}
            </ol>
          )}

          {result.suggestedLinks.length > 0 && (
            <div>
              <div style={{ fontSize: 10, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>
                Links sugeridos
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {result.suggestedLinks.map((l) => (
                  <a key={l.href} href={l.href} style={{ fontSize: 12, color: "var(--accent)" }}>
                    {l.label}
                  </a>
                ))}
              </div>
            </div>
          )}

          {result.sources.length > 0 && (
            <div>
              <div style={{ fontSize: 10, color: "var(--ink-3)", textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>
                Fontes ({result.sources.length})
              </div>
              {result.sources.slice(0, 8).map((s) => (
                <div key={`${s.kind}-${s.id}`} style={{ fontSize: 11, marginBottom: 4 }}>
                  <span className="chip neutral" style={{ fontSize: 9, marginRight: 6 }}>{s.kind}</span>
                  {s.href ? (
                    <a href={s.href} style={{ color: "var(--accent)" }}>{s.label}</a>
                  ) : s.label}
                </div>
              ))}
            </div>
          )}

          {result.notes?.map((n) => (
            <div key={n} style={{ fontSize: 11, color: "var(--watch)" }}>{n}</div>
          ))}
        </div>
      )}

      {state === "idle" && (
        <div style={{ fontSize: 12, color: "var(--ink-3)" }}>
          Gera um roteiro com 2–4 passos de verificação adaptados a este item.
        </div>
      )}
    </Panel>
  );
}
