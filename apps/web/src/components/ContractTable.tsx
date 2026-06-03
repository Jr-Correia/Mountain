import { Link } from "react-router-dom";
import type { Contract } from "../types";
import { eur, dateLabel, procedureStyle } from "../format";

function entityName(s: string | null) {
  if (!s) return { name: "—", nif: null as string | null };
  const m = s.match(/^(\d{9})\s*-\s*(.+)$/);
  return m ? { nif: m[1], name: m[2] } : { name: s, nif: null };
}

export function ContractTable({ rows }: { rows: Contract[] }) {
  if (rows.length === 0)
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface/40 p-12 text-center text-sm text-muted">
        Sem resultados para os filtros atuais.
      </div>
    );
  return (
    <div className="overflow-x-auto rounded-xl border border-line">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line bg-surface text-left text-[11px] uppercase tracking-wider text-faint">
            <th className="px-4 py-3 font-medium">Data</th>
            <th className="px-4 py-3 font-medium">Procedimento</th>
            <th className="px-4 py-3 font-medium">Adjudicante</th>
            <th className="px-4 py-3 font-medium">Adjudicatário</th>
            <th className="px-4 py-3 font-medium">Objeto</th>
            <th className="px-4 py-3 text-right font-medium">Valor</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const a = entityName(r.contractingAuthority);
            const b = entityName(r.contractor);
            const proc = procedureStyle(r.procedureType);
            return (
              <tr key={r.id} className="border-b border-line-soft transition last:border-0 hover:bg-surface-2/50">
                <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted tnum">{dateLabel(r.publicationDate)}</td>
                <td className="px-4 py-3">
                  <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] ${proc.cls}`}>{proc.label}</span>
                </td>
                <td className="px-4 py-3 text-text">
                  {a.name}
                  {a.nif && <span className="ml-1 font-mono text-[10px] text-faint">{a.nif}</span>}
                </td>
                <td className="px-4 py-3 text-muted">{b.name}</td>
                <td className="max-w-[280px] px-4 py-3">
                  <Link to={`/contratos/${r.id}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">
                    {r.objectDescription ?? "(sem objeto)"}
                  </Link>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-text tnum">{eur(r.valueEur)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
