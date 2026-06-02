/**
 * PowerBar — mostra o governo, PR e ministros para o ano/data escolhido.
 * Consome /power/at?date=YYYY-MM-DD
 */

const BASE = "/api";

// Cores por família partidária
const PARTY_COLOR: Record<string, string> = {
  PS: "#e5575b",
  PSD: "#d8a64a",
  CDS: "#6ea8fe",
  "CDS-PP": "#6ea8fe",
  PCP: "#e5575b",
  BE: "#b07cff",
  PAN: "#4ec5b8",
  IL: "#7c9cff",
  CH: "#6ea8fe",
  PPD: "#d8a64a",
  "PPD/PSD": "#d8a64a",
  MDP: "#9aa2b1",
  PREC: "#9aa2b1",
  AD: "#d8a64a",
  PRD: "#9aa2b1",
};

function partyColor(p: string): string {
  return PARTY_COLOR[p] ?? "#9aa2b1";
}

export interface PowerAtResponse {
  date: string;
  government: {
    number: number;
    name: string;
    pm: string;
    parties: string[];
    startDate: string;
    endDate: string | null;
  } | null;
  president: { holder: string; party: string } | null;
  ministers: { office: string; holder: string; party: string }[];
}

interface Props {
  year: number;
  data: PowerAtResponse | null;
  loading: boolean;
  error: boolean;
}

export function PowerBar({ year, data, loading, error }: Props) {
  if (loading) {
    return (
      <div className="rounded-xl border border-line bg-surface/70 p-5">
        <div className="text-[11px] uppercase tracking-wider text-faint mb-2">Quem governava</div>
        <p className="text-sm text-muted animate-pulse">A consultar registos históricos…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-xl border border-line bg-surface/70 p-5">
        <div className="text-[11px] uppercase tracking-wider text-faint mb-2">Quem governava</div>
        <p className="text-sm text-muted">Sem dados políticos para {year}. Os registos desta época podem estar incompletos.</p>
      </div>
    );
  }

  const { government: gov, president, ministers } = data;

  return (
    <div className="rounded-xl border border-line bg-surface/70 p-5 space-y-4">
      <div className="text-[11px] uppercase tracking-wider text-faint">Quem governava em {year}</div>

      {/* Frase-resumo */}
      {gov && (
        <p className="text-sm text-text leading-relaxed">
          Em <span className="text-gold font-mono tnum">{year}</span>, governava o{" "}
          <span className="text-text font-medium">{gov.name}</span>{" "}
          (PM: <span className="text-text">{gov.pm}</span>
          {gov.parties.length > 0 && (
            <>
              , {gov.parties.map((p, i) => (
                <span key={p}>
                  {i > 0 && " · "}
                  <span style={{ color: partyColor(p) }}>{p}</span>
                </span>
              ))}
            </>
          )}
          ){president && <>, Presidente: <span className="text-text">{president.holder}</span></>}.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* Governo */}
        {gov ? (
          <div className="rounded-lg border border-line bg-ink/40 p-3">
            <div className="text-[10px] uppercase tracking-wider text-faint mb-1">Governo</div>
            <div className="text-xs text-text font-medium">{gov.number}º — {gov.name}</div>
            <div className="text-xs text-muted mt-0.5">PM: {gov.pm}</div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {gov.parties.map((p) => (
                <span
                  key={p}
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{ background: partyColor(p) + "22", color: partyColor(p), border: `1px solid ${partyColor(p)}44` }}
                >
                  {p}
                </span>
              ))}
            </div>
            {gov.startDate && (
              <div className="text-[10px] text-faint mt-1.5">
                {gov.startDate.slice(0, 10)} → {gov.endDate ? gov.endDate.slice(0, 10) : "presente"}
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-ink/40 p-3">
            <div className="text-[10px] uppercase tracking-wider text-faint mb-1">Governo</div>
            <div className="text-xs text-muted">Sem registo de governo para este período.</div>
          </div>
        )}

        {/* Presidente */}
        {president ? (
          <div className="rounded-lg border border-line bg-ink/40 p-3">
            <div className="text-[10px] uppercase tracking-wider text-faint mb-1">Presidente da República</div>
            <div className="text-xs text-text font-medium">{president.holder}</div>
            {president.party && (
              <span
                className="mt-1 inline-block rounded px-1.5 py-0.5 text-[10px]"
                style={{ background: partyColor(president.party) + "22", color: partyColor(president.party), border: `1px solid ${partyColor(president.party)}44` }}
              >
                {president.party}
              </span>
            )}
          </div>
        ) : (
          <div className="rounded-lg border border-line bg-ink/40 p-3">
            <div className="text-[10px] uppercase tracking-wider text-faint mb-1">Presidente da República</div>
            <div className="text-xs text-muted">Sem registo.</div>
          </div>
        )}
      </div>

      {/* Ministros */}
      {ministers && ministers.length > 0 && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-faint mb-2">Ministros</div>
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 lg:grid-cols-3">
            {ministers.slice(0, 12).map((m, i) => (
              <div key={i} className="flex items-start gap-2 rounded border border-line/50 bg-ink/20 px-2 py-1.5">
                <span
                  className="mt-0.5 h-2 w-2 shrink-0 rounded-full"
                  style={{ background: partyColor(m.party) }}
                />
                <div className="min-w-0">
                  <div className="truncate text-[10px] text-faint">{m.office}</div>
                  <div className="truncate text-[11px] text-text">{m.holder}</div>
                </div>
              </div>
            ))}
            {ministers.length > 12 && (
              <div className="flex items-center px-2 py-1.5 text-[11px] text-faint">
                +{ministers.length - 12} ministros
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
