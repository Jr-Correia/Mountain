import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { getContract, getContractAmendments, getAnnouncementByNumber, type Amendment, type Announcement } from "../api";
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
  const [amendments, setAmendments] = useState<Amendment[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!id) return;
    getContract(id).then((x) => {
      setC(x); setLoading(false);
      const n = x?.raw && (x.raw as any).nAnuncio ? String((x.raw as any).nAnuncio) : "";
      if (n) getAnnouncementByNumber(n, x?.contractingAuthorityNif ?? undefined).then(setAnnouncements).catch(() => {});
    });
    getContractAmendments(id).then(setAmendments).catch(() => {});
  }, [id]);

  const proc = procedureStyle(c?.procedureType);
  const fin = c ? ((c as any).finalValueEur as number | null | undefined) : null;
  const overrun = fin && c?.valueEur && fin > c.valueEur ? Math.round((fin / c.valueEur - 1) * 100) : null;
  const ann = announcements[0];
  const minDeadline = announcements.length ? Math.min(...announcements.map((a) => a.submissionDeadlineDays ?? Infinity)) : null;
  const shortWindow = minDeadline != null && Number.isFinite(minDeadline) && minDeadline <= 3;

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

            {ann && (
              <div className="mt-6 rounded-lg border border-line bg-surface p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] uppercase tracking-wider text-faint">Anúncio do procedimento</span>
                  {ann.url && (
                    <a href={ann.url} target="_blank" rel="noopener noreferrer" className="text-[11px] text-muted underline-offset-2 transition hover:text-gold hover:underline">
                      Diário da República ↗
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-3">
                  <div><span className="text-faint">Modelo: </span><span className="text-text">{ann.procedureModel ?? "—"}</span></div>
                  <div><span className="text-faint">Preço base: </span><span className="text-text tnum">{ann.basePrice != null ? eur(ann.basePrice) : "—"}</span></div>
                  <div>
                    <span className="text-faint">Prazo de propostas: </span>
                    <span className={shortWindow ? "font-semibold text-flag" : "text-text"}>
                      {minDeadline != null && Number.isFinite(minDeadline) ? `${minDeadline} dia(s)` : "—"}{shortWindow ? " ⚠" : ""}
                    </span>
                  </div>
                </div>
                {shortWindow && (
                  <p className="mt-2 text-xs leading-snug text-flag/90">
                    Janela de submissão muito curta para um concurso — pouco tempo para concorrer. Indício a investigar.
                  </p>
                )}
              </div>
            )}

            {amendments.length > 0 && (
              <div className="mt-6">
                <h2 className="mb-2 text-[11px] uppercase tracking-wider text-faint">
                  Modificações contratuais ({amendments.length})
                </h2>
                <ol className="space-y-2">
                  {amendments.map((a) => {
                    const up = a.alteredPrice && c.valueEur && a.alteredPrice > c.valueEur
                      ? Math.round((a.alteredPrice / c.valueEur - 1) * 100) : null;
                    return (
                      <li key={a.id} className="rounded-lg border border-line bg-surface px-4 py-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="text-sm text-text">{a.actType ?? "Modificação"}</span>
                          <span className="font-mono text-xs text-faint">{dateLabel(a.amendmentDate)}</span>
                        </div>
                        {a.alteredPrice != null && (
                          <div className="mt-1 text-sm">
                            <span className="text-muted">Preço alterado: </span>
                            <span className={`font-mono tnum ${up ? "text-flag" : "text-text"}`}>
                              {eur(a.alteredPrice)}{up ? ` · +${up}%` : ""}
                            </span>
                          </div>
                        )}
                        {a.reason && <p className="mt-1 text-xs leading-snug text-faint">{a.reason}</p>}
                      </li>
                    );
                  })}
                </ol>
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
