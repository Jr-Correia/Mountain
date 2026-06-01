import { Link } from "react-router-dom";
import type { Contract } from "../types";

const eur = (v: number | null) =>
  v == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(v);

export function ContractTable({ rows }: { rows: Contract[] }) {
  if (rows.length === 0) return <p>Sem resultados.</p>;
  return (
    <table>
      <thead>
        <tr><th>Data</th><th>Procedimento</th><th>Adjudicante</th><th>Adjudicatário</th><th>Objeto</th><th>Valor</th></tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{r.publicationDate ?? "—"}</td>
            <td>{r.procedureType ?? "—"}</td>
            <td>{r.contractingAuthority ?? "—"}</td>
            <td>{r.contractor ?? "—"}</td>
            <td><Link to={`/contratos/${r.id}`}>{r.objectDescription ?? "(sem objeto)"}</Link></td>
            <td>{eur(r.valueEur)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
