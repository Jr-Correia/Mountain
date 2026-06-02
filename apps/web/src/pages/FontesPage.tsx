/**
 * FontesPage — Fontes & Saúde (/fontes)
 *
 * Transparência sobre os dados da plataforma: de onde vêm, quantos registos
 * existem e quando foram atualizados pela última vez.
 *
 * Endpoint consumido (degrada graciosamente):
 *   GET /overview/sources-health → [{ source, recordCount, lastRun:{startedAt,finishedAt,status,recordsUpserted}|null }]
 */

import { useEffect, useState } from "react";
import { Header } from "../components/Header";

const BASE = "/api";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface LastRun {
  startedAt: string;
  finishedAt: string | null;
  status: "ok" | "error" | string;
  recordsUpserted: number | null;
}

interface SourceHealth {
  source: string;
  recordCount: number;
  lastRun: LastRun | null;
}

// ─── Helper fetch com degradação graciosamente ────────────────────────────────

async function apiFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ─── Catálogo estático de fontes ──────────────────────────────────────────────

type Maturidade = "estável" | "beta" | "experimental" | "previsto";

interface FonteCatalogo {
  /** Chave que corresponde ao campo `source` do endpoint */
  key: string;
  nome: string;
  descricao: string;
  acesso: "aberta" | "scraping" | "verificar";
  maturidade: Maturidade;
  url?: string;
}

const CATALOGO: FonteCatalogo[] = [
  {
    key: "base_gov",
    nome: "dados.gov.pt / BASE",
    descricao: "Contratos públicos adjudicados. Principal fonte de despesa pública contratual.",
    acesso: "aberta",
    maturidade: "estável",
    url: "https://dados.gov.pt",
  },
  {
    key: "impic",
    nome: "IMPIC — Entidades",
    descricao: "Registo de empresas e entidades licenciadas (IMPIC). Identifica contrapartes de contratos.",
    acesso: "aberta",
    maturidade: "estável",
    url: "https://www.impic.pt",
  },
  {
    key: "ipma_sismos",
    nome: "IPMA — Sismos",
    descricao: "Sismicidade registada em Portugal (IPMA). Integrada na camada de riscos naturais.",
    acesso: "aberta",
    maturidade: "estável",
    url: "https://www.ipma.pt",
  },
  {
    key: "fogos_pt",
    nome: "Fogos.pt",
    descricao: "Ocorrências de incêndio em tempo real e histórico. Fonte para risco de incêndio.",
    acesso: "aberta",
    maturidade: "estável",
    url: "https://fogos.pt",
  },
  {
    key: "gdacs",
    nome: "GDACS — Alertas Globais",
    descricao: "Sistema de alerta de catástrofes da ONU (GDACS). Cobre eventos globais com impacto em PT.",
    acesso: "aberta",
    maturidade: "beta",
    url: "https://www.gdacs.org",
  },
  {
    key: "noticias_rss",
    nome: "Notícias RSS",
    descricao: "Feeds RSS de media portuguesa (Público, Observador, etc.). Alimenta a camada noticiosa.",
    acesso: "aberta",
    maturidade: "beta",
  },
  {
    key: "parlamento_ar",
    nome: "Parlamento / AR",
    descricao: "Iniciativas legislativas e votações da Assembleia da República.",
    acesso: "verificar",
    maturidade: "experimental",
    url: "https://www.parlamento.pt",
  },
  {
    key: "dgsi_acordaos",
    nome: "DGSI — Acórdãos",
    descricao: "Jurisprudência dos tribunais superiores portugueses (DGSI). Integração via scraping.",
    acesso: "scraping",
    maturidade: "experimental",
    url: "https://www.dgsi.pt",
  },
  {
    key: "tribunal_contas",
    nome: "Tribunal de Contas",
    descricao: "Relatórios de auditoria e acórdãos do Tribunal de Contas. Integração via scraping.",
    acesso: "scraping",
    maturidade: "previsto",
    url: "https://www.tcontas.pt",
  },
];

// ─── Utilitários ───────────────────────────────────────────────────────────────

function formatNum(n: number): string {
  return n.toLocaleString("pt-PT");
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("pt-PT", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

function getRunDate(run: LastRun | null): string {
  if (!run) return "—";
  return formatDate(run.finishedAt ?? run.startedAt);
}

// ─── Badge de estado da corrida ───────────────────────────────────────────────

function BadgeEstado({ run }: { run: LastRun | null }) {
  if (!run) {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-neutral-500/30 bg-neutral-600/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-neutral-400">
        <span className="h-1.5 w-1.5 rounded-full bg-neutral-500" />
        Sem dados
      </span>
    );
  }

  if (run.status === "ok") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-emerald-400">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        Ok
      </span>
    );
  }

  if (run.status === "error") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-red-400">
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" />
        Erro
      </span>
    );
  }

  // Estado desconhecido
  return (
    <span className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-400">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
      {run.status}
    </span>
  );
}

// ─── Badge de maturidade ──────────────────────────────────────────────────────

const MAT_CFG: Record<Maturidade, { label: string; cls: string }> = {
  estável: {
    label: "Estável",
    cls: "border-emerald-500/30 bg-emerald-500/8 text-emerald-400",
  },
  beta: {
    label: "Beta",
    cls: "border-blue-500/30 bg-blue-500/8 text-blue-400",
  },
  experimental: {
    label: "Experimental",
    cls: "border-amber-500/30 bg-amber-500/8 text-amber-400",
  },
  previsto: {
    label: "Previsto",
    cls: "border-neutral-500/30 bg-neutral-600/15 text-neutral-400",
  },
};

function BadgeMaturidade({ m }: { m: Maturidade }) {
  const cfg = MAT_CFG[m];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

// ─── Badge de acesso ──────────────────────────────────────────────────────────

const ACESSO_CFG: Record<FonteCatalogo["acesso"], { label: string; cls: string }> = {
  aberta: {
    label: "Aberta",
    cls: "border-teal-500/30 text-teal-400",
  },
  scraping: {
    label: "Scraping",
    cls: "border-purple-500/30 text-purple-400",
  },
  verificar: {
    label: "Verificar",
    cls: "border-amber-500/30 text-amber-400",
  },
};

function BadgeAcesso({ a }: { a: FonteCatalogo["acesso"] }) {
  const cfg = ACESSO_CFG[a];
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[9px] uppercase tracking-wider ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

// ─── Linha da tabela de saúde ─────────────────────────────────────────────────

function LinhaHealth({
  health,
  fonte,
}: {
  health: SourceHealth;
  fonte: FonteCatalogo | undefined;
}) {
  const nome = fonte?.nome ?? health.source;

  return (
    <tr className="border-b border-line last:border-0 hover:bg-ink/30 transition-colors">
      {/* Nome */}
      <td className="py-3 pl-5 pr-4 text-sm text-text font-medium">
        {nome}
        {fonte?.url && (
          <a
            href={fonte.url}
            target="_blank"
            rel="noopener noreferrer"
            className="ml-1.5 text-[10px] text-faint hover:text-blue-400 transition"
            title={fonte.url}
          >
            ↗
          </a>
        )}
      </td>

      {/* Registos */}
      <td className="py-3 px-4 text-right font-mono text-sm text-gold tnum whitespace-nowrap">
        {formatNum(health.recordCount)}
      </td>

      {/* Estado */}
      <td className="py-3 px-4 whitespace-nowrap">
        <BadgeEstado run={health.lastRun} />
      </td>

      {/* Última atualização */}
      <td className="py-3 pl-4 pr-5 font-mono text-[11px] text-faint whitespace-nowrap">
        {getRunDate(health.lastRun)}
      </td>
    </tr>
  );
}

// ─── Secção de catálogo estático ──────────────────────────────────────────────

function LinhasCatalogo({ healthMap }: { healthMap: Map<string, SourceHealth> }) {
  // Mostra fontes do catálogo que NÃO têm dados de health (ou seja, não aparecem na tabela dinâmica)
  const fontesSemHealth = CATALOGO.filter((f) => !healthMap.has(f.key));

  if (!fontesSemHealth.length) return null;

  return (
    <>
      {fontesSemHealth.map((f) => (
        <tr
          key={f.key}
          className="border-b border-line last:border-0 opacity-70 hover:opacity-90 transition-opacity"
        >
          {/* Nome */}
          <td className="py-3 pl-5 pr-4 text-sm text-muted">
            {f.url ? (
              <a
                href={f.url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-text transition"
              >
                {f.nome}
              </a>
            ) : (
              f.nome
            )}
          </td>

          {/* Registos — n/d */}
          <td className="py-3 px-4 text-right font-mono text-[11px] text-faint">
            —
          </td>

          {/* Estado — sem corridas */}
          <td className="py-3 px-4 whitespace-nowrap">
            <BadgeEstado run={null} />
          </td>

          {/* Última atualização */}
          <td className="py-3 pl-4 pr-5 font-mono text-[11px] text-faint">
            —
          </td>
        </tr>
      ))}
    </>
  );
}

// ─── Painel de detalhe de fonte (catálogo) ────────────────────────────────────

function CartaoCatalogo({ f, health }: { f: FonteCatalogo; health: SourceHealth | undefined }) {
  return (
    <div className="rounded-xl border border-line bg-surface/70 px-5 py-4 space-y-2">
      {/* Cabeçalho */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {f.url ? (
            <a
              href={f.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm font-medium text-text hover:text-gold transition"
            >
              {f.nome}
            </a>
          ) : (
            <span className="text-sm font-medium text-text">{f.nome}</span>
          )}
          <BadgeMaturidade m={f.maturidade} />
          <BadgeAcesso a={f.acesso} />
        </div>

        {/* Estado de saúde inline se disponível */}
        {health && (
          <div className="flex items-center gap-3 shrink-0">
            <BadgeEstado run={health.lastRun} />
            <span className="font-mono text-xs text-gold tnum">
              {formatNum(health.recordCount)} reg.
            </span>
          </div>
        )}
      </div>

      {/* Descrição */}
      <p className="text-xs text-muted leading-relaxed">{f.descricao}</p>

      {/* Data de última corrida se disponível */}
      {health?.lastRun && (
        <p className="text-[10px] font-mono text-faint">
          Última corrida: {getRunDate(health.lastRun)}
          {health.lastRun.recordsUpserted !== null && (
            <span className="ml-2 text-emerald-400/80">
              +{formatNum(health.lastRun.recordsUpserted)} upserted
            </span>
          )}
        </p>
      )}
    </div>
  );
}

// ─── Página principal ─────────────────────────────────────────────────────────

export function FontesPage() {
  const [health, setHealth] = useState<SourceHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [apiOk, setApiOk] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<SourceHealth[]>("/overview/sources-health")
      .then((d) => {
        if (Array.isArray(d)) {
          setHealth(d);
          setApiOk(true);
        } else {
          setApiOk(false);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  // Mapa source → SourceHealth para cruzamento com catálogo
  const healthMap = new Map<string, SourceHealth>(health.map((h) => [h.source, h]));

  // Fontes do catálogo que têm dados de health
  const fontesCatalogComHealth = CATALOGO.filter((f) => healthMap.has(f.key));

  // Total de registos conhecidos
  const totalRegistos = health.reduce((s, h) => s + h.recordCount, 0);
  const fontesOk = health.filter((h) => h.lastRun?.status === "ok").length;
  const fontesErro = health.filter((h) => h.lastRun?.status === "error").length;

  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8 space-y-8">

        {/* ─── Cabeçalho ─────────────────────────────────────────────────── */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Fontes &amp; Saúde
          </h1>
          <p className="mt-1 text-sm text-muted">
            Toda a informação vem de{" "}
            <span className="text-gold">fontes públicas abertas</span>. Aqui vês
            o estado de cada uma — quantos registos existem e quando foram
            atualizados pela última vez.
          </p>
        </div>

        {/* ─── Princípio editorial ───────────────────────────────────────── */}
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 px-5 py-4">
          <p className="text-xs text-amber-400/90 leading-relaxed">
            <span className="font-semibold uppercase tracking-wider">Indício, não veredicto.</span>{" "}
            A plataforma cruza dados públicos para identificar padrões e gerar pistas
            de investigação — não emite juízos de culpa nem acusações. Toda a análise
            deve ser verificada nas fontes primárias indicadas.
          </p>
        </div>

        {/* ─── Sumário de saúde (quando a API responde) ─────────────────── */}
        {!loading && apiOk && health.length > 0 && (
          <div className="grid grid-cols-3 gap-3">
            {[
              {
                label: "Total de registos",
                value: formatNum(totalRegistos),
                accent: false,
              },
              {
                label: "Fontes activas",
                value: String(fontesOk),
                accent: false,
              },
              {
                label: "Fontes com erro",
                value: String(fontesErro),
                accent: fontesErro > 0,
              },
            ].map((s) => (
              <div
                key={s.label}
                className="rounded-xl border border-line bg-surface/70 p-3 text-center"
              >
                <div className="text-[10px] uppercase tracking-wider text-faint">
                  {s.label}
                </div>
                <div
                  className={`mt-1 font-mono text-base font-medium tnum ${
                    s.accent ? "text-red-400" : "text-gold"
                  }`}
                >
                  {s.value}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ─── Tabela de saúde dinâmica ──────────────────────────────────── */}
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-text">Estado das corridas de ingestão</h2>
            <p className="mt-0.5 text-xs text-faint">
              Dados em tempo real do endpoint{" "}
              <span className="font-mono">/overview/sources-health</span>. Atualizado a
              cada corrida de ingestão.
            </p>
          </div>

          {/* Loading */}
          {loading && (
            <div className="rounded-xl border border-line bg-surface/70 overflow-hidden animate-pulse">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="flex gap-4 px-5 py-3 border-b border-line last:border-0"
                >
                  <div className="h-3 w-40 rounded bg-line" />
                  <div className="h-3 w-16 rounded bg-line ml-auto" />
                  <div className="h-3 w-20 rounded bg-line" />
                  <div className="h-3 w-28 rounded bg-line" />
                </div>
              ))}
            </div>
          )}

          {/* API indisponível */}
          {!loading && !apiOk && (
            <div className="rounded-xl border border-line bg-surface/70 px-5 py-6 text-center">
              <p className="text-sm text-muted">
                Não foi possível obter dados de saúde das fontes.
              </p>
              <p className="mt-1 text-xs text-faint">
                A API pode estar indisponível ou o endpoint ainda não implementado.
                O catálogo estático abaixo mantém-se disponível.
              </p>
            </div>
          )}

          {/* Tabela quando há dados */}
          {!loading && apiOk && (
            <div className="rounded-xl border border-line bg-surface/70 overflow-hidden">
              {health.length === 0 ? (
                <div className="px-5 py-8 text-center">
                  <p className="text-sm text-muted">
                    Nenhuma corrida de ingestão registada ainda.
                  </p>
                  <p className="mt-1 text-xs text-faint">
                    Executa as tarefas de ingestão para ver dados aqui.
                  </p>
                </div>
              ) : (
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-line bg-ink/40">
                      <th className="py-2.5 pl-5 pr-4 text-[10px] uppercase tracking-wider text-faint font-medium">
                        Fonte
                      </th>
                      <th className="py-2.5 px-4 text-right text-[10px] uppercase tracking-wider text-faint font-medium">
                        Registos
                      </th>
                      <th className="py-2.5 px-4 text-[10px] uppercase tracking-wider text-faint font-medium">
                        Estado
                      </th>
                      <th className="py-2.5 pl-4 pr-5 text-[10px] uppercase tracking-wider text-faint font-medium">
                        Última atualização
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {health.map((h) => (
                      <LinhaHealth
                        key={h.source}
                        health={h}
                        fonte={CATALOGO.find((f) => f.key === h.source)}
                      />
                    ))}
                    {/* Fontes do catálogo sem corridas registadas */}
                    <LinhasCatalogo healthMap={healthMap} />
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* Quando a API falha mas temos catálogo — mostrar tabela com colunas vazias */}
          {!loading && !apiOk && (
            <div className="rounded-xl border border-line bg-surface/70 overflow-hidden">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-line bg-ink/40">
                    <th className="py-2.5 pl-5 pr-4 text-[10px] uppercase tracking-wider text-faint font-medium">
                      Fonte
                    </th>
                    <th className="py-2.5 px-4 text-right text-[10px] uppercase tracking-wider text-faint font-medium">
                      Registos
                    </th>
                    <th className="py-2.5 px-4 text-[10px] uppercase tracking-wider text-faint font-medium">
                      Estado
                    </th>
                    <th className="py-2.5 pl-4 pr-5 text-[10px] uppercase tracking-wider text-faint font-medium">
                      Última atualização
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {CATALOGO.map((f) => (
                    <tr
                      key={f.key}
                      className="border-b border-line last:border-0 opacity-60"
                    >
                      <td className="py-3 pl-5 pr-4 text-sm text-muted">{f.nome}</td>
                      <td className="py-3 px-4 text-right font-mono text-[11px] text-faint">—</td>
                      <td className="py-3 px-4"><BadgeEstado run={null} /></td>
                      <td className="py-3 pl-4 pr-5 font-mono text-[11px] text-faint">—</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ─── Catálogo informativo das fontes ──────────────────────────── */}
        <section className="space-y-3">
          <div>
            <h2 className="text-sm font-semibold text-text">Catálogo de fontes integradas</h2>
            <p className="mt-0.5 text-xs text-faint">
              Mapa completo das fontes — integradas, em desenvolvimento e previstas. Maturidade
              e método de acesso indicados.
            </p>
          </div>

          {/* Legenda de maturidade */}
          <div className="flex flex-wrap gap-3">
            {(Object.entries(MAT_CFG) as [Maturidade, typeof MAT_CFG[Maturidade]][]).map(
              ([k, cfg]) => (
                <span
                  key={k}
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-[9px] uppercase tracking-wider ${cfg.cls}`}
                >
                  {cfg.label}
                </span>
              )
            )}
            <span className="inline-flex items-center gap-1 text-[9px] text-faint">
              — acesso:{" "}
            </span>
            {(Object.entries(ACESSO_CFG) as [FonteCatalogo["acesso"], typeof ACESSO_CFG[FonteCatalogo["acesso"]]][]).map(
              ([k, cfg]) => (
                <span
                  key={k}
                  className={`inline-flex items-center rounded border px-2 py-0.5 text-[9px] uppercase tracking-wider ${cfg.cls}`}
                >
                  {cfg.label}
                </span>
              )
            )}
          </div>

          {/* Cards do catálogo — fontes com health primeiro */}
          <div className="space-y-2">
            {/* Fontes com health (cruzadas) */}
            {fontesCatalogComHealth.map((f) => (
              <CartaoCatalogo key={f.key} f={f} health={healthMap.get(f.key)} />
            ))}

            {/* Fontes sem health */}
            {CATALOGO.filter((f) => !healthMap.has(f.key)).map((f) => (
              <CartaoCatalogo key={f.key} f={f} health={undefined} />
            ))}
          </div>
        </section>

        {/* ─── Rodapé ────────────────────────────────────────────────────── */}
        <p className="text-center text-[11px] text-faint leading-relaxed pt-2 border-t border-line">
          Todos os dados são obtidos de fontes públicas e utilizados exclusivamente para fins de
          interesse cívico. A plataforma não altera nem republica dados — apenas os cruza para
          identificar padrões. Metodologia e código disponíveis no repositório.
        </p>
      </div>
    </div>
  );
}
