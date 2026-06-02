/**
 * IntegridadePage — Cruzamentos de Integridade (/integridade)
 *
 * Mostra quatro ângulos de análise de risco:
 *  1. Hubs de poder — atores com maior centralidade na rede de contratação
 *  2. Porta giratória — possíveis passagens entre cargos públicos e empresas contratantes
 *  3. Adjudicatários offshore — empresas em jurisdições de risco
 *  4. Picos pré-eleitorais — adjudicações nos 90 dias antes de eleições
 *
 * Endpoints consumidos (degradam graciosamente — cada secção é independente):
 *   GET /centrality/hubs?limit=20
 *   GET /integrity/revolving-door
 *   GET /integrity/offshore
 *   GET /integrity/pre-election?windowDays=90
 */

import { useEffect, useState } from "react";
import { Header } from "../components/Header";

const BASE = "/api";

// ─── Helper fetch ─────────────────────────────────────────────────────────────

async function apiFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ─── Utilitários ──────────────────────────────────────────────────────────────

function formatEur(v: number): string {
  if (v >= 1_000_000_000) return `${(v / 1_000_000_000).toFixed(1)} Mil M€`;
  if (v >= 1_000_000) return `${(v / 1_000_000).toFixed(1)} M€`;
  if (v >= 1_000) return `${(v / 1_000).toFixed(0)} k€`;
  return `${v.toLocaleString("pt-PT")} €`;
}

// ─── Tipos de API ─────────────────────────────────────────────────────────────

interface Hub {
  id: string;
  label: string;
  type: "entidade" | "empresa";
  degree: number;
  value: number;
  count: number;
  flagged: boolean;
}

interface RevolvingDoorItem {
  person: string;
  office: string;
  party: string | null;
  company: string;
  contractCount: number;
  totalValue: number;
  note: string;
}

interface OffshoreItem {
  contractor: string;
  country: string;
  countryCode: string;
  contractCount: number;
  totalValue: number;
}

interface PreElectionItem {
  authority: string;
  electionDate: string;
  electionType: string;
  contractCount: number;
  totalValue: number;
}

// ─── Componentes partilhados ──────────────────────────────────────────────────

/** Skeleton genérico de linhas de tabela */
function SkeletonRows({ n = 5 }: { n?: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: n }).map((_, i) => (
        <div
          key={i}
          className="rounded-lg border border-line bg-surface/70 px-4 py-3 animate-pulse"
        >
          <div className="h-3 w-1/3 rounded bg-line" />
          <div className="mt-1.5 h-2 w-2/3 rounded bg-line" />
        </div>
      ))}
    </div>
  );
}

/** Mensagem de estado vazio */
function EmptyState({ msg, endpoint }: { msg: string; endpoint: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 px-5 py-10 text-center">
      <p className="text-sm text-muted">{msg}</p>
      <p className="mt-1 text-xs text-faint">
        Endpoint: <span className="font-mono">{endpoint}</span>
      </p>
    </div>
  );
}

/** Cabeçalho de secção */
function SectionHeader({
  title,
  subtitle,
  icon,
}: {
  title: string;
  subtitle: string;
  icon: string;
}) {
  return (
    <div className="mb-4">
      <h2 className="flex items-center gap-2 text-lg font-semibold text-text">
        <span>{icon}</span>
        {title}
      </h2>
      <p className="mt-0.5 text-sm text-muted">{subtitle}</p>
    </div>
  );
}

// ─── Secção 1: Hubs de poder ──────────────────────────────────────────────────

function HubsSection() {
  const [hubs, setHubs] = useState<Hub[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<Hub[]>("/centrality/hubs?limit=20").then((d) => {
      setHubs(Array.isArray(d) ? d : []);
      setLoading(false);
    });
  }, []);

  const maxDegree = hubs && hubs.length > 0 ? Math.max(...hubs.map((h) => h.degree)) : 1;

  return (
    <section className="rounded-xl border border-line bg-surface/70 p-5">
      <SectionHeader
        icon="◈"
        title="Hubs de Poder"
        subtitle="Atores com maior centralidade na rede de contratação pública — mais ligações = mais influência estrutural."
      />

      {loading && <SkeletonRows n={6} />}

      {!loading && (!hubs || hubs.length === 0) && (
        <EmptyState
          msg="Sem dados de centralidade disponíveis."
          endpoint="/api/centrality/hubs"
        />
      )}

      {!loading && hubs && hubs.length > 0 && (
        <div className="space-y-2">
          {hubs.map((hub) => {
            const barPct = Math.max(2, Math.round((hub.degree / maxDegree) * 100));
            return (
              <div
                key={hub.id}
                className={`rounded-lg border bg-surface/50 px-4 py-3 transition hover:border-line-soft ${
                  hub.flagged
                    ? "border-red-500/40"
                    : "border-line"
                }`}
              >
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0">
                    {/* Badge de tipo */}
                    <span
                      className={`shrink-0 inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-medium ${
                        hub.type === "empresa"
                          ? "border-blue-500/30 text-blue-400/80 bg-blue-500/5"
                          : "border-teal-500/30 text-teal-400/80 bg-teal-500/5"
                      }`}
                    >
                      {hub.type}
                    </span>
                    <span className="text-sm font-medium text-text truncate">{hub.label}</span>
                    {hub.flagged && (
                      <span className="shrink-0 inline-flex items-center rounded border border-red-500/40 bg-red-500/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider font-medium text-red-400">
                        Sinalizado
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <span className="text-xs text-faint font-mono">
                      {hub.count.toLocaleString("pt-PT")} contratos
                    </span>
                    <span className="text-xs text-gold font-mono font-medium">
                      {formatEur(hub.value)}
                    </span>
                  </div>
                </div>
                {/* Barra de grau */}
                <div className="mt-2.5 flex items-center gap-2">
                  <span className="text-[10px] text-faint w-14 shrink-0">
                    Grau: <span className="font-mono">{hub.degree}</span>
                  </span>
                  <div className="flex-1 h-1.5 rounded-full bg-line overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        hub.flagged ? "bg-red-500/70" : "bg-gold/60"
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

// ─── Secção 2: Porta giratória ────────────────────────────────────────────────

function RevolvingDoorSection() {
  const [items, setItems] = useState<RevolvingDoorItem[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<RevolvingDoorItem[]>("/integrity/revolving-door").then((d) => {
      setItems(Array.isArray(d) ? d : []);
      setLoading(false);
    });
  }, []);

  return (
    <section className="rounded-xl border border-line bg-surface/70 p-5">
      <SectionHeader
        icon="⟳"
        title="Porta Giratória"
        subtitle="Possíveis passagens entre cargos públicos e empresas contratantes — requer verificação manual."
      />

      {/* DISCLAIMER OBRIGATÓRIO E VISÍVEL */}
      <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/8 px-5 py-4">
        <p className="text-xs text-amber-300/90 leading-relaxed">
          <span className="font-semibold uppercase tracking-wider text-amber-400">
            Aviso importante —
          </span>{" "}
          Possíveis coincidências de nome — indício fraco que requer verificação manual.
          Não implica qualquer ligação real. Os resultados são obtidos por cruzamento
          automático de nomes em registos públicos distintos, sem confirmação de identidade.
          O risco de homonímia é elevado. Não tirar conclusões sem validação independente.
        </p>
      </div>

      {loading && <SkeletonRows n={4} />}

      {!loading && (!items || items.length === 0) && (
        <EmptyState
          msg="Sem indícios de porta giratória detectados."
          endpoint="/api/integrity/revolving-door"
        />
      )}

      {!loading && items && items.length > 0 && (
        <div className="space-y-3">
          {items.map((item, i) => (
            <div
              key={i}
              className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-4 py-3"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-medium text-text">{item.person}</p>
                  <p className="text-xs text-muted">
                    <span className="text-faint">Cargo público: </span>
                    <span className="text-amber-400/80">{item.office}</span>
                    {item.party && (
                      <>
                        <span className="text-faint"> · </span>
                        <span className="text-blue-400/70">{item.party}</span>
                      </>
                    )}
                  </p>
                  <p className="text-xs text-muted">
                    <span className="text-faint">Empresa: </span>
                    <span className="text-text/80">{item.company}</span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-xs text-gold font-mono font-medium">
                    {formatEur(item.totalValue)}
                  </p>
                  <p className="text-[10px] text-faint font-mono">
                    {item.contractCount} contrato{item.contractCount !== 1 ? "s" : ""}
                  </p>
                </div>
              </div>
              {/* Nota de cautela da API */}
              <p className="mt-2.5 text-[11px] text-amber-300/70 border-t border-amber-500/20 pt-2 leading-relaxed">
                <span className="font-medium">Nota: </span>
                {item.note}
              </p>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Secção 3: Adjudicatários offshore ───────────────────────────────────────

function OffshoreSection() {
  const [items, setItems] = useState<OffshoreItem[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<OffshoreItem[]>("/integrity/offshore").then((d) => {
      setItems(Array.isArray(d) ? d : []);
      setLoading(false);
    });
  }, []);

  return (
    <section className="rounded-xl border border-line bg-surface/70 p-5">
      <SectionHeader
        icon="⚑"
        title="Adjudicatários Offshore"
        subtitle="Empresas adjudicatárias registadas em jurisdições de risco ou paraísos fiscais."
      />

      {loading && <SkeletonRows n={4} />}

      {!loading && (!items || items.length === 0) && (
        <EmptyState
          msg="Sem adjudicatários offshore identificados."
          endpoint="/api/integrity/offshore"
        />
      )}

      {!loading && items && items.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wider text-faint">
                <th className="pb-2 text-left font-medium pr-4">Empresa</th>
                <th className="pb-2 text-left font-medium pr-4">País</th>
                <th className="pb-2 text-right font-medium pr-4">Contratos</th>
                <th className="pb-2 text-right font-medium">Valor Adjudicado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((item, i) => (
                <tr
                  key={i}
                  className="transition hover:bg-surface/50"
                >
                  <td className="py-2.5 pr-4 text-text font-medium max-w-[200px] truncate">
                    {item.contractor}
                  </td>
                  <td className="py-2.5 pr-4">
                    <div className="flex items-center gap-2">
                      <span className="text-base leading-none">{getFlagEmoji(item.countryCode)}</span>
                      <span className="text-muted">{item.country}</span>
                    </div>
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-faint text-xs">
                    {item.contractCount.toLocaleString("pt-PT")}
                  </td>
                  <td className="py-2.5 text-right font-mono text-gold font-medium">
                    {formatEur(item.totalValue)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Converte código ISO 2 em emoji de bandeira (funciona em todos os browsers modernos) */
function getFlagEmoji(countryCode: string): string {
  if (!countryCode || countryCode.length !== 2) return "🏳";
  const [a, b] = countryCode.toUpperCase().split("");
  return String.fromCodePoint(
    0x1f1e6 + a.charCodeAt(0) - 65,
    0x1f1e6 + b.charCodeAt(0) - 65,
  );
}

// ─── Secção 4: Picos pré-eleitorais ──────────────────────────────────────────

function PreElectionSection() {
  const [items, setItems] = useState<PreElectionItem[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<PreElectionItem[]>("/integrity/pre-election?windowDays=90").then((d) => {
      setItems(Array.isArray(d) ? d : []);
      setLoading(false);
    });
  }, []);

  return (
    <section className="rounded-xl border border-line bg-surface/70 p-5">
      <SectionHeader
        icon="↑"
        title="Picos Pré-Eleitorais"
        subtitle="Adjudicações nos 90 dias anteriores a cada eleição, por autoridade — padrão típico de despesa política."
      />

      {loading && <SkeletonRows n={4} />}

      {!loading && (!items || items.length === 0) && (
        <EmptyState
          msg="Sem dados de picos pré-eleitorais disponíveis."
          endpoint="/api/integrity/pre-election"
        />
      )}

      {!loading && items && items.length > 0 && (
        <div className="space-y-2">
          {items.map((item, i) => (
            <div
              key={i}
              className="rounded-lg border border-line bg-surface/50 px-4 py-3 transition hover:border-line-soft"
            >
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-medium text-text">{item.authority}</p>
                  <p className="text-xs text-muted">
                    <span className="text-faint">Eleição: </span>
                    <span className="text-text/80">
                      {new Date(item.electionDate).toLocaleDateString("pt-PT", {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </span>
                    <span className="text-faint"> · </span>
                    <span className="inline-flex items-center rounded border border-line px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-faint">
                      {item.electionType}
                    </span>
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm text-gold font-mono font-medium">
                    {formatEur(item.totalValue)}
                  </p>
                  <p className="text-[10px] text-faint font-mono">
                    {item.contractCount.toLocaleString("pt-PT")} contrato
                    {item.contractCount !== 1 ? "s" : ""} em 90d
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

export function IntegridadePage() {
  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Integridade
          </h1>
          <p className="mt-1 text-sm text-muted">
            Cruzamentos finos de risco —{" "}
            <span className="text-gold">hubs de poder, porta giratória, offshore e picos eleitorais</span>.
          </p>
        </div>

        {/* Disclaimer geral */}
        <div className="rounded-xl border border-line bg-surface/50 px-5 py-4">
          <p className="text-xs text-faint leading-relaxed">
            <span className="font-semibold text-muted uppercase tracking-wider">Metodologia.</span>{" "}
            Os cruzamentos são automáticos sobre dados públicos (BASE.gov, IMPIC, dados.gov.pt).
            Indicam padrões estatísticos, não conclusões jurídicas. Presunção de inocência em
            vigor. Qualquer indício deve ser verificado de forma independente antes de qualquer
            uso público.
          </p>
        </div>

        {/* ─── Quatro secções independentes ──────────────────────────────── */}
        <HubsSection />
        <RevolvingDoorSection />
        <OffshoreSection />
        <PreElectionSection />

        {/* Rodapé */}
        <p className="text-center text-[11px] text-faint leading-relaxed pt-2">
          Dados de fontes públicas — BASE.gov · IMPIC · dados.gov.pt. Plataforma de
          investigação cívica; não constitui acusação formal nem assessoria jurídica.
        </p>
      </div>
    </div>
  );
}
