import { useEffect, useState } from "react";

const SEQ = [
  "MOUNTAIN OS — núcleo de inteligência",
  "Conectando Postgres · Redis · fila de trabalho … [OK]",
  "Montando conectores: BASE.gov · dados.gov · DGSI · T. Contas … [OK]",
  "Resolvendo ontologia: entidades → contratos → decisores → território",
  "Varrendo red flags na contratação …",
  "Verificando credenciais do analista … [OK]",
  "Consola pronta.",
];

export function Boot({ onDone }: { onDone: () => void }) {
  const [lines, setLines] = useState<string[]>([]);
  const [w, setW] = useState(0);
  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      const line = SEQ[i]; // captura ANTES de incrementar (o updater corre diferido)
      i++;
      if (line !== undefined) {
        setLines((l) => [...l, line]);
        setW((i / SEQ.length) * 100);
      }
      if (i >= SEQ.length) { clearInterval(id); setTimeout(onDone, 480); }
    }, 220);
    return () => clearInterval(id);
  }, [onDone]);
  return (
    <div className="boot" onClick={onDone}>
      <div className="bmark" />
      <div className="bname">MOUNTAIN<span style={{ color: "var(--accent)" }}> OS</span></div>
      <div className="mono" style={{ fontSize: 10, letterSpacing: "0.26em", color: "var(--ink-3)", marginTop: -6 }}>INTELIGÊNCIA PARA A INTEGRIDADE DO ESTADO</div>
      <div className="bbar"><i style={{ width: `${w}%`, transition: "width 0.2s" }} /></div>
      <div className="blog mono">{lines.map((l, i) => <div key={i} className={l?.includes("[OK]") || l?.includes("pronta") ? "ok" : ""}>{`> ${l}`}</div>)}</div>
    </div>
  );
}
