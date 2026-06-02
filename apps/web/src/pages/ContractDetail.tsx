import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getContract } from "../api";
import { Header } from "../components/Header";
import { eurFull, eur, dateLabel, procedureStyle, entityLabel } from "../format";
import type { Contract } from "../types";

function Field({ label, value, sub }: { label: string; value: string | null | undefined; sub?: string | null }) {
  return (
    <div className="bg-surface px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className="mt-1 text-sm text-text">
        {value ?? "—"}
        {sub ? <span className="ml-2 font-mono text-[10px] text-faint">{sub}</span> : null}
      </div>
    </div>
  );
}

function PartyField({ label, name, nif, role }: { label: string; name: string | null; nif?: string | null; role: "authority" | "contractor" }) {
  const clean = entityLabel(name);
  return (
    <div className="bg-surface px-4 py-3">
      <div className="text-[11px] uppercase tracking-wider text-faint">{label}</div>
      <div className="mt-1 text-sm">
        {name ? (
          <Link to={`/explorar?${role}=${encodeURIComponent(clean)}`} className="text-text underline-offset-2 transition hover:text-gold hover:underline">
            {clean}
          </Link>
        ) : "—"}
        {nif ? <span className="ml-2 font-mono text-[10px] text-faint">NIF {nif}</span> : null}
      </div>
    </div>
  );
}

export function ContractDetail() {
  const { id } = useParams();
  const [c, setC] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (id) getContract(id).then((x) => { setC(x); setLoading(false); });
  }, [id]);

  const proc = procedureStyle(c?.procedureType);
  const fin = c ? ((c as any).finalValueEur as number | null | undefined) : null;
  const overrun = fin && c?.valueEur && fin > c.valueEur ? Math.round((fin / c.valueEur - 1) * 100) : null;

  return (
    <div className="min-h-screen">
      <Header />
      <div className="mx-auto max-w-3xl px-6 py-8 lg:px-8">
        <Link to="/explorar" className="text-sm text-muted transition hover:text-gold">← voltar ao explorador</Link>
        {loading || !c ? (
          <div className="mt-8 text-sm text-muted">A carregar…</div>
        ) : (
          <article className="rise mt-5 rounded-xl border border-line bg-surface/70 p-7">
            <div className="mb-4 flex items-center gap-3">
              <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] ${proc.cls}`}>{proc.label}</span>
              <span className="font-mono text-xs text-faint">#{c.id}</span>
            </div>
            <h1 className="font-display text-2xl font-semibold leading-tight text-text">{c.objectDescription ?? "(sem objeto)"}</h1>

            <div className="mt-6 grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
              <PartyField label="Adjudicante" name={c.contractingAuthority} nif={c.contractingAuthorityNif} role="authority" />
              <PartyField label="Adjudicatário" name={c.contractor} nif={c.contractorNif} role="contractor" />
              <Field label="Data de publicação" value={dateLabel(c.publicationDate)} />
              <Field label="Data de celebração" value={dateLabel((c as any).signingDate)} />
              <Field label="CPV" value={c.cpv ?? "—"} />
              <Field label="Local de execução" value={(c as any).executionLocation ?? "—"} />
            </div>

            <div className="mt-6 flex items-end justify-between rounded-lg border border-gold/30 bg-gold-soft/40 px-5 py-4">
              <span className="text-[11px] uppercase tracking-wider text-gold/80">Valor contratual</span>
              <span className="font-mono text-2xl text-gold tnum">{eurFull(c.valueEur)}</span>
            </div>

            {fin && fin > 0 && (
              <div className={`mt-3 flex items-end justify-between rounded-lg border px-5 py-3 ${overrun ? "border-flag/40 bg-flag-soft/40" : "border-line bg-surface"}`}>
                <span className="text-[11px] uppercase tracking-wider text-faint">
                  Preço final {overrun ? <span className="text-flag">· derrapagem +{overrun}%</span> : null}
                </span>
                <span className={`font-mono text-lg tnum ${overrun ? "text-flag" : "text-text"}`}>{eur(fin)}</span>
              </div>
            )}

            {c.raw != null && (
              <details className="mt-6">
                <summary className="cursor-pointer text-xs uppercase tracking-wider text-faint transition hover:text-muted">
                  Registo original (bronze)
                </summary>
                <pre className="mt-2 overflow-auto rounded-lg border border-line bg-ink-2 p-4 font-mono text-xs text-muted">
                  {JSON.stringify(c.raw, null, 2)}
                </pre>
              </details>
            )}
          </article>
        )}
      </div>
    </div>
  );
}
