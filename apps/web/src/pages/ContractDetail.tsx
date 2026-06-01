import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getContract } from "../api";
import type { Contract } from "../types";

export function ContractDetail() {
  const { id } = useParams();
  const [c, setC] = useState<Contract | null>(null);
  useEffect(() => { if (id) getContract(id).then(setC); }, [id]);
  if (!c) return <main style={{ padding: 24 }}>A carregar…</main>;
  return (
    <main style={{ fontFamily: "system-ui", padding: 24, maxWidth: 800, margin: "0 auto" }}>
      <Link to="/">← voltar</Link>
      <h1>{c.objectDescription ?? "(sem objeto)"}</h1>
      <ul>
        <li><b>Procedimento:</b> {c.procedureType ?? "—"}</li>
        <li><b>Adjudicante:</b> {c.contractingAuthority ?? "—"}</li>
        <li><b>Adjudicatário:</b> {c.contractor ?? "—"}</li>
        <li><b>Data:</b> {c.publicationDate ?? "—"}</li>
        <li><b>Valor:</b> {c.valueEur == null ? "—" : new Intl.NumberFormat("pt-PT", { style: "currency", currency: "EUR" }).format(c.valueEur)}</li>
      </ul>
    </main>
  );
}
