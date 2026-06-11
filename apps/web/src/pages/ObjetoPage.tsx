// Página universal de objeto (Foundry SP1) — /objeto/:type/:id
// Cabeçalho + propriedades declaradas + secções de ligações com a gramática de
// confiança da arquitetura: EXATO/DERIVADO/PROVÁVEL nunca somados, número sempre
// com denominador/cobertura, secção vazia explica-se ("fonte ainda não ingerida"),
// cores de alarme reservadas a factos por chave (PROVÁVEL = âmbar, nunca vermelho).
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getFoundryLinked, getFoundryObject } from "../api";
import type { FoundryLinkSection, FoundryObject, FoundryObjectDetail } from "../types";
import { PageHead, Panel } from "../components/system/Panel";
import { dateLabel, eur, num } from "../format";

const KIND_STYLE: Record<string, { label: string; style: React.CSSProperties }> = {
  exato:    { label: "EXATO",    style: { border: "1px solid #2dd4bf55", color: "#2dd4bf" } },
  derivado: { label: "DERIVADO", style: { border: "1px solid #6b7280",   color: "#9ca3af" } },
  provavel: { label: "PROVÁVEL", style: { border: "1px solid #f59e0b66", color: "#f59e0b" } },
};

function KindBadge({ kind }: { kind: string }) {
  const k = KIND_STYLE[kind] ?? KIND_STYLE.derivado!;
  return <span style={{ ...k.style, fontSize: 10, padding: "1px 6px", borderRadius: 999, letterSpacing: 1 }}>{k.label}</span>;
}

function fmtProp(value: unknown, type: string, unit?: string): string {
  if (value == null || value === "") return "—";
  if (type === "number") return unit === "€" ? eur(Number(value)) : num(Number(value));
  if (type === "date") return dateLabel(String(value));
  return String(value);
}

function Buckets({ buckets }: { buckets: { year: number; n: number }[] }) {
  const max = Math.max(...buckets.map((b) => b.n), 1);
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: 2, height: 42, marginTop: 8 }}>
      {buckets.map((b) => (
        <div key={b.year} title={`${b.year}: ${num(b.n)} contratos`} style={{ width: 14, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
          <div style={{ width: "100%", height: Math.max(2, Math.round((b.n / max) * 30)), background: "#2dd4bf66", borderRadius: 2 }} />
          <span style={{ fontSize: 8, color: "#6b7280" }}>{String(b.year).slice(2)}</span>
        </div>
      ))}
    </div>
  );
}

function LinkSection({ type, id, section }: { type: string; id: string; section: FoundryLinkSection }) {
  const [items, setItems] = useState<FoundryObject[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const isMany = section.direction === "one→many";

  async function loadMore(reset: boolean) {
    setLoading(true); setErr(null);
    try {
      const r = await getFoundryLinked(type, id, section.id, {
        limit: "10",
        cursor: reset ? "" : nextCursor ?? "",
      });
      setItems(reset ? r.items : [...(items ?? []), ...r.items]);
      setNextCursor(r.nextCursor);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Panel
      title={
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
          {section.label} <KindBadge kind={section.kind} />
          {isMany && section.count != null && <span style={{ color: "#9ca3af", fontWeight: 400 }}>{num(section.count)}</span>}
        </span>
      }
      pad
    >
      {section.state === "experimental" && (
        <div style={{ fontSize: 12, color: "#f59e0b", marginBottom: 8 }}>
          ⚠ ligação experimental — a fonte de um dos lados ainda não foi ingerida (0 registos); um resultado vazio aqui não é prova de ausência.
        </div>
      )}
      {section.coverage && (
        <div style={{ fontSize: 11, color: "#6b7280", marginBottom: 8 }}>Cobertura: {section.coverage}</div>
      )}

      {/* toOne: cartão(ões) do objeto do outro lado */}
      {!isMany && (
        section.preview?.length
          ? section.preview.map((p) => (
              <Link key={`${p.type}:${p.id}`} to={`/objeto/${p.type}/${encodeURIComponent(p.id)}`}
                style={{ display: "block", padding: "10px 12px", border: "1px solid #374151", borderRadius: 8, textDecoration: "none", color: "inherit" }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{p.title}</div>
                {p.subtitle && <div style={{ fontSize: 12, color: "#9ca3af" }}>{p.subtitle}</div>}
              </Link>
            ))
          : <div style={{ fontSize: 12, color: "#9ca3af" }}>sem correspondência pela chave de junção (ex.: registo sem NIF/geocódigo) — não é prova de ausência.</div>
      )}

      {/* toMany: buckets + lista lazy */}
      {isMany && (
        <>
          {section.buckets && section.buckets.length > 0 && <Buckets buckets={section.buckets} />}
          {items === null
            ? <button onClick={() => void loadMore(true)} disabled={loading} style={{ marginTop: 8, padding: "6px 12px", fontSize: 12 }}>
                {loading ? "A carregar…" : "Ver lista"}
              </button>
            : (
              <div style={{ marginTop: 8 }}>
                {items.map((it) => (
                  <Link key={it.id} to={`/objeto/${it.type}/${encodeURIComponent(it.id)}`}
                    style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 8px", borderRadius: 6, textDecoration: "none", color: "inherit", fontSize: 12 }}>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.title}</span>
                    <span style={{ color: "#9ca3af", flexShrink: 0 }}>
                      {it.props["publicationDate"] ? dateLabel(String(it.props["publicationDate"])) : ""}
                      {it.props["valueEur"] != null ? ` · ${eur(Number(it.props["valueEur"]))}` : ""}
                    </span>
                  </Link>
                ))}
                {nextCursor && (
                  <button onClick={() => void loadMore(false)} disabled={loading} style={{ marginTop: 6, padding: "6px 12px", fontSize: 12 }}>
                    {loading ? "A carregar…" : "Mais"}
                  </button>
                )}
              </div>
            )}
        </>
      )}
      {err && <div style={{ color: "#f87171", fontSize: 12, marginTop: 6 }}>{err}</div>}
    </Panel>
  );
}

export function ObjetoPage() {
  const { type = "", id = "" } = useParams();
  const [data, setData] = useState<FoundryObjectDetail | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setData(null); setErr(null);
    getFoundryObject(type, decodeURIComponent(id))
      .then(setData)
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, [type, id]);

  if (err) return <div style={{ padding: 24, color: "#f87171", fontSize: 13 }}>{err}</div>;
  if (!data) return <div style={{ padding: 24, color: "#9ca3af", fontSize: 13 }}>A carregar…</div>;

  const { object, links } = data;
  const jsonProps = object.propsMeta.filter((p) => p.type === "json");
  const scalarProps = object.propsMeta.filter((p) => p.type !== "json");

  return (
    <div style={{ padding: 24, maxWidth: 980 }}>
      <PageHead
        crumb={<Link to={`/objetos/${type}`} style={{ color: "#60a5fa" }}>Objetos</Link>}
        title={object.title}
        desc={object.subtitle ?? undefined}
      />

      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14, marginTop: 8 }}>
        <Panel title="Propriedades" pad>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "8px 18px" }}>
            {scalarProps.map((p) => (
              <div key={p.name} style={{ fontSize: 13 }}>
                <div style={{ fontSize: 10, color: "#6b7280", textTransform: "uppercase", letterSpacing: 1 }}>{p.label}</div>
                <div>{fmtProp(object.props[p.name], p.type, p.unit)}</div>
              </div>
            ))}
          </div>
          {jsonProps.map((p) => (
            <details key={p.name} style={{ marginTop: 12 }}>
              <summary style={{ cursor: "pointer", fontSize: 12, color: "#9ca3af" }}>{p.label} (fonte)</summary>
              <pre style={{ fontSize: 11, overflow: "auto", maxHeight: 320, background: "#11151c", padding: 10, borderRadius: 8 }}>
                {JSON.stringify(object.props[p.name], null, 2)}
              </pre>
            </details>
          ))}
        </Panel>

        {links.map((l) => (
          <LinkSection key={l.id} type={type} id={decodeURIComponent(id)} section={l} />
        ))}

        <div style={{ fontSize: 11, color: "#6b7280" }}>
          Ligações EXATAS são junções por chave (NIF/geocódigo); PROVÁVEL seria correspondência fuzzy com veredicto do juiz-IA (chega no SP2).
          Cruzamento é indício, nunca veredicto.
        </div>
      </div>
    </div>
  );
}
