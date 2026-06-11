// Lista genérica de objetos (Foundry SP1) — /objetos/:type
// Desenha-se a partir do GET /ontology (labels, contagens aproximadas) e lista
// com keyset ("carregar mais"). Filtros deep-link via querystring (f.<prop>[.op]).
import { useEffect, useMemo, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { getFoundryObjects, getOntologyInfo } from "../api";
import type { FoundryObject, Ontology, OntoTypeMeta } from "../types";
import { PageHead, Panel } from "../components/system/Panel";
import { num } from "../format";

export function ObjetosPage() {
  const { type = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [onto, setOnto] = useState<Ontology | null>(null);
  const [items, setItems] = useState<FoundryObject[]>([]);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const meta: OntoTypeMeta | undefined = useMemo(
    () => onto?.types.find((t) => t.id === type),
    [onto, type],
  );

  useEffect(() => {
    getOntologyInfo().then(setOnto).catch((e) => setErr(String(e)));
  }, []);

  // filtros deep-link (f.*) passam tal-qual para a API
  const filterParams = useMemo(() => {
    const out: Record<string, string> = {};
    for (const [k, v] of searchParams.entries()) if (k.startsWith("f.")) out[k] = v;
    return out;
  }, [searchParams]);

  async function load(reset: boolean) {
    setLoading(true); setErr(null);
    try {
      const r = await getFoundryObjects(type, {
        ...filterParams,
        q: searchParams.get("q") ?? "",
        cursor: reset ? "" : nextCursor ?? "",
      });
      setItems(reset ? r.items : [...items, ...r.items]);
      setNextCursor(r.nextCursor);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      if (reset) setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(true); /* eslint-disable-line */ }, [type, searchParams]);

  function submitSearch(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams(searchParams);
    if (q.trim()) next.set("q", q.trim()); else next.delete("q");
    setSearchParams(next, { replace: true });
  }

  const otherTypes = onto?.types.filter((t) => t.id !== type) ?? [];

  return (
    <div style={{ padding: 24, maxWidth: 980 }}>
      <PageHead
        crumb={<span>Objetos</span>}
        title={meta?.labelPlural ?? type}
        desc={
          meta
            ? <>Tipo da ontologia · {meta.approxRows != null ? `${num(meta.approxRows)} registos (estimado)` : "volumetria desconhecida"} · {otherTypes.map((t, i) => (
                <span key={t.id}>{i > 0 && " · "}<Link to={`/objetos/${t.id}`} style={{ color: "#60a5fa" }}>{t.labelPlural}</Link></span>
              ))}</>
            : "—"
        }
      />

      <form onSubmit={submitSearch} style={{ display: "flex", gap: 8, margin: "12px 0" }}>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Pesquisar ${meta?.labelPlural?.toLowerCase() ?? ""}…`}
          style={{ flex: 1, maxWidth: 420, padding: "8px 10px", border: "1px solid #374151", borderRadius: 8, background: "transparent", color: "inherit", fontSize: 13 }}
        />
        <button type="submit" disabled={loading} style={{ padding: "8px 14px", fontSize: 13 }}>Pesquisar</button>
      </form>

      {Object.keys(filterParams).length > 0 && (
        <div style={{ fontSize: 12, color: "#9ca3af", marginBottom: 8 }}>
          Filtros ativos: {Object.entries(filterParams).map(([k, v]) => `${k.slice(2)}=${v}`).join(" · ")}{" "}
          <button onClick={() => { const n = new URLSearchParams(); const qv = searchParams.get("q"); if (qv) n.set("q", qv); setSearchParams(n); }} style={{ fontSize: 11 }}>limpar</button>
        </div>
      )}

      {err && <div style={{ color: "#f87171", margin: "8px 0", fontSize: 13 }}>{err}</div>}

      <Panel title={`${num(items.length)} carregados`} pad>
        {items.length === 0 && !loading && !err && (
          <div style={{ color: "#9ca3af", fontSize: 13 }}>Sem resultados.</div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          {items.map((it) => (
            <Link
              key={it.id}
              to={`/objeto/${it.type}/${encodeURIComponent(it.id)}`}
              style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "8px 10px", borderRadius: 6, textDecoration: "none", color: "inherit", border: "1px solid transparent" }}
              onMouseEnter={(e) => (e.currentTarget.style.borderColor = "#374151")}
              onMouseLeave={(e) => (e.currentTarget.style.borderColor = "transparent")}
            >
              <span style={{ fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</span>
              <span style={{ fontSize: 12, color: "#9ca3af", flexShrink: 0 }}>{it.subtitle ?? ""}</span>
            </Link>
          ))}
        </div>
        {nextCursor && (
          <button onClick={() => void load(false)} disabled={loading} style={{ marginTop: 10, padding: "8px 14px", fontSize: 13 }}>
            {loading ? "A carregar…" : "Carregar mais"}
          </button>
        )}
      </Panel>
    </div>
  );
}
