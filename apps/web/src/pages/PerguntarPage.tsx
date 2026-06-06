import { useEffect, useState } from "react";
import { askQuestion, getAsk, getAskCapabilities, type AskResult, type AskCapability } from "../api";
import { PageHead } from "../components/system/Panel";
import { AnswerPanel } from "../components/AnswerPanel";

const STEPS = ["Interpretar a pergunta", "Escolher capacidades", "Cruzar a ontologia", "Compor o painel"];

export function PerguntarPage() {
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AskResult | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [examples, setExamples] = useState<string[]>([]);
  const [step, setStep] = useState(0);

  useEffect(() => {
    getAskCapabilities().then((caps: AskCapability[]) => setExamples(caps.flatMap((c) => c.examples).slice(0, 6))).catch(() => {});
  }, []);

  useEffect(() => {
    if (state !== "loading") { setStep(0); return; }
    const id = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 700);
    return () => clearInterval(id);
  }, [state]);

  async function ask(question: string, fresh = false) {
    setState("loading"); setResult(null); setErrMsg("");
    try {
      const job = await askQuestion(question, fresh);
      if (job.status === "done" && job.result) { setResult(job.result); setState("done"); return; }
      let tries = 0;
      const poll = async () => {
        try {
          const j = await getAsk(job.jobId);
          if (j.status === "done" && j.result) { setResult(j.result); setState("done"); }
          else if (j.status === "failed") { setErrMsg(j.error ?? "falhou"); setState("error"); }
          else if (++tries < 60) setTimeout(poll, 1000);
          else { setErrMsg("demorou demasiado"); setState("error"); }
        } catch (e) { setErrMsg(String(e)); setState("error"); }
      };
      setTimeout(poll, 1000);
    } catch (e) { setErrMsg(String(e)); setState("error"); }
  }

  return (
    <div className="work"><div className="work-pad" style={{ maxWidth: 1000, margin: "0 auto" }}>
      <PageHead crumb="Centro / Perguntar" title="Perguntar"
        desc="Pergunta em linguagem natural. A resposta vem com fontes verificáveis." />

      <div style={{ position: "relative" }}>
        <input className="ask-input" value={q} onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) ask(q.trim()); }}
          placeholder="ex.: que empresas ganham sobretudo por ajuste direto?" />
        <button className="kbtn on" style={{ position: "absolute", right: 8, top: 8, padding: "7px 14px" }}
          disabled={state === "loading"} onClick={() => q.trim() && ask(q.trim())}>
          {state === "loading" ? "A PENSAR…" : "EXECUTAR ▸"}
        </button>
      </div>

      {state === "idle" && examples.length > 0 && (
        <div className="sugg">
          {examples.map((ex) => <button key={ex} onClick={() => { setQ(ex); ask(ex); }}>{ex}</button>)}
        </div>
      )}

      {state === "loading" && (
        <div style={{ marginTop: 16 }}>
          <div className="panel">
            <div className="panel-h"><span className="dot" />PLANO DE EXECUÇÃO<div className="right"><span className="mono" style={{ fontSize: 9.5 }}>JOB · FILA ASSÍNCRONA</span></div></div>
            <div className="panel-b" style={{ padding: "4px 12px" }}>
              {STEPS.map((label, i) => (
                <div className="plan-step" key={label}>
                  {i === step ? <span className="spinner" /> : <span className="tdot" style={{ background: i < step ? "var(--good)" : "var(--ink-4)", width: 8, height: 8 }} />}
                  <span className="cap">{label}</span>
                  <span className="st" style={{ color: i < step ? "var(--good)" : i === step ? "var(--accent)" : "var(--ink-4)" }}>
                    {i < step ? "CONCLUÍDO" : i === step ? "A EXECUTAR" : "EM FILA"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {state === "error" && (
        <div style={{ marginTop: 16 }} className="panel"><div className="panel-b" style={{ padding: 14, fontSize: 13, color: "var(--hostile)" }}>Erro: {errMsg}</div></div>
      )}

      {state === "done" && result && (
        <div style={{ marginTop: 12 }}>
          <AnswerPanel result={result} onAsk={ask} />
          <button className="kbtn" style={{ marginTop: 10, padding: "6px 12px" }} onClick={() => ask(result.question, true)}>↻ Regenerar (ignora cache)</button>
        </div>
      )}
    </div></div>
  );
}
