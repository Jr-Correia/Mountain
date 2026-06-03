import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Panel, PageHead } from "../components/system/Panel";
import { searchEntities } from "../api";
import { eur, num, entityLabel } from "../format";
import type { Entity } from "../types";

type Sort = "contracts" | "contractorValue" | "authorityValue";
type Role = "" | "contractor" | "authority";

export function EntitiesPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role>("");
  const [sort, setSort] = useState<Sort>("contractorValue");
  const [rows, setRows] = useState<Entity[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  async function run() {
    setLoading(true);
    try { const res = await searchEntities({ q, role, sort, limit: "100" }); setRows(res.items); setTotal(res.total); }
    finally { setLoading(false); }
  }
  useEffect(() => { run(); /* eslint-disable-next-line */ }, [role, sort]);

  const selStyle = { background: "var(--panel)", color: "var(--ink)", border: "1px solid var(--line)", font: "12px var(--sans)", padding: "6px 8px" };

  return (
    <div className="work"><div className="work-pad">
      <PageHead crumb="Investigar / Entidades" title="Entidades"
        desc="Cada entidade é um nó com vizinhança, contratos e exposição — adjudicantes e adjudicatários (BASE/IMPIC)."
        right={<span className="mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>{loading ? "…" : `${num(total)} entidades`}</span>} />

      <Panel title={`Entidades · ${num(total)}`} bodyStyle={{ padding: 0 }}
        right={<form onSubmit={(e) => { e.preventDefault(); run(); }} style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)} style={selStyle}>
            <option value="">Todos os papéis</option><option value="contractor">Adjudicatários</option><option value="authority">Adjudicantes</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} style={selStyle}>
            <option value="contractorValue">Valor (adjudicatário)</option><option value="authorityValue">Valor (adjudicante)</option><option value="contracts">Nº de contratos</option>
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="nome ou NIF…"
            style={{ background: "var(--bg)", border: "1px solid var(--line)", color: "var(--ink)", font: "11px var(--mono)", padding: "5px 8px", width: 150 }} />
        </form>}>
        <table className="dt">
          <thead><tr><th>ENTIDADE</th><th>NIF</th><th>PAÍS</th><th style={{ textAlign: "right" }}>CONTRATOS</th><th style={{ textAlign: "right" }}>€ ADJ.ATÁRIO</th><th style={{ textAlign: "right" }}>€ ADJ.ANTE</th></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id} onClick={() => navigate(`/entidades/${encodeURIComponent(e.id)}`)}>
                <td style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis" }}>{entityLabel(e.name) || "—"}</td>
                <td className="m muted">{e.nif ?? "—"}</td>
                <td className="muted">{e.countryCode ?? "—"}</td>
                <td className="m" style={{ textAlign: "right" }}>{num(e.numContracts)}</td>
                <td className="m" style={{ textAlign: "right" }}>{e.asContractorValue ? eur(e.asContractorValue) : "—"}</td>
                <td className="m" style={{ textAlign: "right" }}>{e.asAuthorityValue ? eur(e.asAuthorityValue) : "—"}</td>
              </tr>
            ))}
            {loading && rows.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "var(--ink-3)" }}>a carregar…</td></tr>}
            {!loading && rows.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "var(--ink-3)" }}>Sem resultados.</td></tr>}
          </tbody>
        </table>
      </Panel>
    </div></div>
  );
}
