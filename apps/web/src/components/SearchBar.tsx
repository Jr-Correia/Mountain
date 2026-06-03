import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { globalSearch, type GlobalSearchResult } from "../api";
import { eur, entityLabel } from "../format";

const EMPTY: GlobalSearchResult = { entities: [], contracts: [] };

export function SearchBar() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<GlobalSearchResult>(EMPTY);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // debounce 250ms
  useEffect(() => {
    if (q.trim().length < 2) { setRes(EMPTY); return; }
    let alive = true;
    setLoading(true);
    const t = setTimeout(() => {
      globalSearch(q)
        .then((r) => { if (alive) { setRes(r ?? EMPTY); setOpen(true); } })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q]);

  // fecha ao clicar fora
  useEffect(() => {
    const onClick = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const go = (path: string) => { setOpen(false); setQ(""); navigate(path); };
  const hasResults = res.entities.length > 0 || res.contracts.length > 0;

  return (
    <div ref={boxRef} className="relative w-44 sm:w-64">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => q.trim().length >= 2 && setOpen(true)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder="Procurar entidade, contrato…"
        className="w-full rounded-full border border-line bg-surface-2 px-3.5 py-1.5 text-sm text-text outline-none transition focus:border-gold/50"
      />
      {open && q.trim().length >= 2 && (
        <div className="absolute right-0 z-30 mt-2 max-h-[70vh] w-[22rem] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-line bg-surface/97 p-1.5 shadow-xl backdrop-blur">
          {!hasResults && (
            <div className="px-3 py-4 text-center text-xs text-faint">{loading ? "a procurar…" : "sem resultados"}</div>
          )}
          {res.entities.length > 0 && (
            <>
              <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-faint">Entidades</div>
              {res.entities.map((e) => (
                <button key={e.id} onClick={() => go(`/entidades/${encodeURIComponent(e.id)}`)}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition hover:bg-surface-2">
                  <span className="text-text">{entityLabel(e.name)}</span>
                  <span className="ml-2 font-mono text-[10px] text-faint tnum">{e.nif ?? ""} · {e.numContracts} contratos</span>
                </button>
              ))}
            </>
          )}
          {res.contracts.length > 0 && (
            <>
              <div className="mt-1 px-2.5 py-1 text-[10px] uppercase tracking-wider text-faint">Contratos</div>
              {res.contracts.map((c) => (
                <button key={c.id} onClick={() => go(`/contratos/${c.id}`)}
                  className="block w-full rounded-lg px-2.5 py-1.5 text-left text-sm transition hover:bg-surface-2">
                  <span className="block truncate text-text">{(c.object ?? "(sem objeto)").slice(0, 60)}</span>
                  <span className="font-mono text-[10px] text-faint">{eur(c.value)} · {entityLabel(c.contractor)?.slice(0, 28)}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
