import { useEffect, useState } from "react";
import { askQuestion, getAsk, getAskCapabilities, type AskResult, type AskCapability } from "../api";
import { AnswerPanel } from "../components/AnswerPanel";

export function PerguntarPage() {
  const [q, setQ] = useState("");
  const [state, setState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [result, setResult] = useState<AskResult | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [examples, setExamples] = useState<string[]>([]);

  useEffect(() => {
    getAskCapabilities().then((caps: AskCapability[]) => setExamples(caps.flatMap((c) => c.examples).slice(0, 6))).catch(() => {});
  }, []);

  async function ask(question: string) {
    setState("loading"); setResult(null); setErrMsg("");
    try {
      const job = await askQuestion(question);
      if (job.status === "done" && job.result) { setResult(job.result); setState("done"); return; }
      // polling
      let tries = 0;
      const poll = async () => {
        const j = await getAsk(job.jobId);
        if (j.status === "done" && j.result) { setResult(j.result); setState("done"); }
        else if (j.status === "failed") { setErrMsg(j.error ?? "falhou"); setState("error"); }
        else if (++tries < 60) setTimeout(poll, 1000);
        else { setErrMsg("demorou demasiado"); setState("error"); }
      };
      setTimeout(poll, 1000);
    } catch (e) { setErrMsg(String(e)); setState("error"); }
  }

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Perguntar aos dados</h1>
      <p className="mt-1 text-sm text-muted">Escreve uma pergunta sobre contratação ou política. A resposta vem com fontes verificáveis.</p>

      <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ex.: que anéis cresceram sob o governo de 2018?"
          className="flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-accent" />
        <button type="submit" disabled={state === "loading"} className="rounded-lg bg-accent px-4 py-2 text-sm font-medium disabled:opacity-50">
          {state === "loading" ? "A pensar…" : "Perguntar"}
        </button>
      </form>

      {state === "idle" && examples.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {examples.map((ex) => (
            <button key={ex} onClick={() => { setQ(ex); ask(ex); }} className="rounded-full border border-white/10 px-3 py-1 text-xs text-muted hover:border-accent hover:text-fg">{ex}</button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {state === "loading" && <p className="text-sm text-muted">A interpretar a pergunta e a cruzar os dados…</p>}
        {state === "error" && <p className="text-sm text-red-400">Erro: {errMsg}</p>}
        {state === "done" && result && <AnswerPanel result={result} />}
      </div>
    </div>
  );
}
