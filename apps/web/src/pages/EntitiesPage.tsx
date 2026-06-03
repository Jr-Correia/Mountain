import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Header } from "../components/Header";
import { SkeletonRows } from "../components/Skeleton";
import { searchEntities } from "../api";
import { eur, num } from "../format";
import type { Entity } from "../types";

type Sort = "contracts" | "contractorValue" | "authorityValue";
type Role = "" | "contractor" | "authority";

export function EntitiesPage() {
  const [q, setQ] = useState("");
  const [role, setRole] = useState<Role>("");
  const [sort, setSort] = useState<Sort>("contractorValue");
  const [rows, setRows] = useState<Entity[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  async function run() {
    setLoading(true);
    try {
      const res = await searchEntities({ q, role, sort, limit: "100" });
      setRows(res.items); setTotal(res.total);
    } finally { setLoading(false); }
  }
  useEffect(() => { run(); /* eslint-disable-next-line */ }, [role, sort]);

  return (
    <div className="min-h-screen">
      <Header right={<span className="font-mono text-xs tnum">{loading ? "…" : `${num(total)} entidades`}</span>} />
      <div className="mx-auto max-w-[1400px] space-y-6 px-6 py-8 lg:px-8">
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">Entidades</h1>
          <p className="mt-1 text-sm text-muted">
            Registo do Portal BASE (IMPIC) — adjudicantes e adjudicatários, com volume e valor contratado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <form
            onSubmit={(e) => { e.preventDefault(); run(); }}
            className="flex flex-1 min-w-[240px] items-center gap-2"
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Procurar por nome ou NIF…"
              className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-text outline-none focus:border-gold/50"
            />
          </form>
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-muted">
            <option value="">Todos os papéis</option>
            <option value="contractor">Adjudicatários</option>
            <option value="authority">Adjudicantes</option>
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}
            className="rounded-lg border border-line bg-surface-2 px-3 py-2 text-sm text-muted">
            <option value="contractorValue">Valor (adjudicatário)</option>
            <option value="authorityValue">Valor (adjudicante)</option>
            <option value="contracts">Nº de contratos</option>
          </select>
        </div>

        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-sm">
            <thead className="border-b border-line bg-surface-2/50 text-left text-xs uppercase tracking-wide text-faint">
              <tr>
                <th className="px-4 py-3 font-medium">Entidade</th>
                <th className="px-4 py-3 font-medium">NIF</th>
                <th className="px-4 py-3 font-medium">País</th>
                <th className="px-4 py-3 text-right font-medium">Contratos</th>
                <th className="px-4 py-3 text-right font-medium">€ adjudicatário</th>
                <th className="px-4 py-3 text-right font-medium">€ adjudicante</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 && <SkeletonRows rows={10} cols={6} />}
              {rows.map((e) => (
                <tr key={e.id} className="border-b border-line/60 last:border-0 hover:bg-surface-2/40">
                  <td className="px-4 py-3">
                    <Link to={`/entidades/${encodeURIComponent(e.id)}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">
                      {e.name || "—"}
                    </Link>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-muted tnum">{e.nif ?? "—"}</td>
                  <td className="px-4 py-3 text-muted">{e.countryCode ?? "—"}</td>
                  <td className="px-4 py-3 text-right tnum text-muted">{num(e.numContracts)}</td>
                  <td className="px-4 py-3 text-right tnum text-text">{e.asContractorValue ? eur(e.asContractorValue) : "—"}</td>
                  <td className="px-4 py-3 text-right tnum text-text">{e.asAuthorityValue ? eur(e.asAuthorityValue) : "—"}</td>
                </tr>
              ))}
              {!loading && rows.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-10 text-center text-muted">Sem resultados.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
