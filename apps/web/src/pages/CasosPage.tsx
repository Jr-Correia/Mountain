/**
 * CasosPage — Catálogo de Casos (/casos)
 *
 * Regista casos de corrupção/política com estado judicial, período, envolvidos,
 * e contexto político ("quem governava").
 *
 * Endpoints consumidos (degradam graciosamente):
 *   GET /cases          → lista de todos os casos
 *   GET /cases/:id      → detalhe de um caso
 *   GET /network/ego    → mini-rede de relações (opcional, por entidade)
 *
 * AVISO ÉTICO: Presunção de inocência em vigor. A plataforma regista apenas
 * o estado processual público. Linguagem: "alegado", "arguido", "em investigação".
 */

import { useEffect, useState, useMemo } from "react";
import { Header } from "../components/Header";

const BASE = "/api";

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface CaseSource {
  title: string;
  url: string;
}

interface GovernedBy {
  number: number;
  name: string;
  pm: string;
  parties: string[];
}

interface Case {
  id: string;
  name: string;
  summary: string;
  startDate: string | null;
  endDate: string | null;
  status: "investigação" | "julgamento" | "condenação" | "absolvição" | "arquivado" | string;
  tags: string[];
  entities: string[];
  politicians: string[];
  parties: string[];
  amountEur: number | null;
  sources: CaseSource[];
  governedBy: GovernedBy | null;
}

// ─── Helper fetch com degradação graciosamente ─────────────────────────────

async function apiFetch<T>(path: string): Promise<T | null> {
  try {
    const r = await fetch(`${BASE}${path}`);
    if (!r.ok) return null;
    return (await r.json()) as T;
  } catch {
    return null;
  }
}

// ─── Cores e labels de estado ─────────────────────────────────────────────────

const STATUS_CONFIG: Record<
  string,
  { label: string; bg: string; border: string; text: string }
> = {
  investigação: {
    label: "Em investigação",
    bg: "bg-amber-500/15",
    border: "border-amber-500/40",
    text: "text-amber-400",
  },
  julgamento: {
    label: "Em julgamento",
    bg: "bg-orange-500/15",
    border: "border-orange-500/40",
    text: "text-orange-400",
  },
  condenação: {
    label: "Condenado",
    bg: "bg-red-600/15",
    border: "border-red-600/40",
    text: "text-red-400",
  },
  absolvição: {
    label: "Absolvido",
    bg: "bg-neutral-600/20",
    border: "border-neutral-500/30",
    text: "text-neutral-400",
  },
  arquivado: {
    label: "Arquivado",
    bg: "bg-neutral-600/20",
    border: "border-neutral-500/30",
    text: "text-neutral-400",
  },
};

function getStatusConfig(status: string) {
  return (
    STATUS_CONFIG[status.toLowerCase()] ?? {
      label: status,
      bg: "bg-neutral-600/20",
      border: "border-neutral-500/30",
      text: "text-neutral-400",
    }
  );
}

// ─── Utilitários ─────────────────────────────────────────────────────────────

function formatPeriod(startDate: string | null, endDate: string | null): string {
  const s = startDate ? startDate.slice(0, 7) : "?";
  const e = endDate ? endDate.slice(0, 7) : "em curso";
  return `${s} — ${e}`;
}

function formatEur(v: number): string {
  if (v >= 1e9) return `${(v / 1e9).toFixed(1)} Mil M€`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)} M€`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(0)} k€`;
  return `${v.toLocaleString("pt-PT")} €`;
}

function sortByDate(cases: Case[]): Case[] {
  return [...cases].sort((a, b) => {
    const da = a.startDate ?? "";
    const db = b.startDate ?? "";
    return db.localeCompare(da); // mais recente primeiro
  });
}

// ─── Chips de chip (entidades/políticos/partidos) ─────────────────────────────

function Chip({
  label,
  color = "default",
}: {
  label: string;
  color?: "default" | "politician" | "party" | "tag";
}) {
  const cls = {
    default: "border-line text-faint",
    politician: "border-amber-500/30 text-amber-400/80",
    party: "border-blue-500/30 text-blue-400/80",
    tag: "border-teal-500/30 text-teal-400/80",
  }[color];

  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${cls}`}
    >
      {label}
    </span>
  );
}

// ─── Painel de detalhe de um caso ─────────────────────────────────────────────

function CaseDetail({
  c,
  onClose,
}: {
  c: Case;
  onClose: () => void;
}) {
  const status = getStatusConfig(c.status);

  return (
    <div className="mt-2 rounded-xl border border-line bg-surface/90 p-5 space-y-4">
      {/* Cabeçalho detalhe */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <span
            className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] uppercase tracking-wider font-medium ${status.bg} ${status.border} ${status.text}`}
          >
            {status.label}
          </span>
          <p className="text-[11px] font-mono text-faint">
            {formatPeriod(c.startDate, c.endDate)}
          </p>
        </div>
        <button
          onClick={onClose}
          className="text-faint hover:text-muted transition text-xs underline"
        >
          Fechar
        </button>
      </div>

      {/* Resumo */}
      <p className="text-sm text-muted leading-relaxed">{c.summary}</p>

      {/* Montante */}
      {c.amountEur !== null && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] uppercase tracking-wider text-faint">
            Valor alegado
          </span>
          <span className="font-mono text-sm text-flag">{formatEur(c.amountEur)}</span>
        </div>
      )}

      {/* Envolvidos */}
      <div className="space-y-2">
        {c.politicians.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-faint mb-1">
              Políticos alegadamente envolvidos
            </p>
            <div className="flex flex-wrap gap-1.5">
              {c.politicians.map((p) => (
                <Chip key={p} label={p} color="politician" />
              ))}
            </div>
          </div>
        )}
        {c.entities.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-faint mb-1">
              Entidades / arguidos
            </p>
            <div className="flex flex-wrap gap-1.5">
              {c.entities.map((e) => (
                <Chip key={e} label={e} color="default" />
              ))}
            </div>
          </div>
        )}
        {c.parties.length > 0 && (
          <div>
            <p className="text-[10px] uppercase tracking-wider text-faint mb-1">
              Partidos associados
            </p>
            <div className="flex flex-wrap gap-1.5">
              {c.parties.map((p) => (
                <Chip key={p} label={p} color="party" />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Governo no início do caso */}
      {c.governedBy && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-4 py-3">
          <p className="text-[10px] uppercase tracking-wider text-amber-400/70 mb-1">
            Governava na altura do início do caso
          </p>
          <p className="text-sm text-text font-medium">
            {c.governedBy.pm}{" "}
            <span className="text-faint font-normal text-xs">
              ({c.governedBy.parties.join(", ")}) — {c.governedBy.number}º Governo
            </span>
          </p>
          <p className="text-[10px] text-faint mt-0.5">{c.governedBy.name}</p>
        </div>
      )}

      {/* Fontes */}
      {c.sources.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-wider text-faint mb-1">Fontes</p>
          <ul className="space-y-1">
            {c.sources.map((s, i) => (
              <li key={i}>
                <a
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-400/80 hover:text-blue-300 transition underline underline-offset-2"
                >
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Disclaimer */}
      <p className="text-[10px] text-faint border-t border-line pt-3 leading-relaxed">
        Presunção de inocência. A plataforma regista o estado processual público;
        não emite juízos de culpa. Os dados referem-se ao estado público do processo
        judicial — "arguido" e "alegado" não significam culpa apurada.
      </p>
    </div>
  );
}

// ─── Card de caso ─────────────────────────────────────────────────────────────

function CaseCard({
  c,
  expanded,
  onToggle,
}: {
  c: Case;
  expanded: boolean;
  onToggle: () => void;
}) {
  const status = getStatusConfig(c.status);

  return (
    <div className="rounded-xl border border-line bg-surface/70 transition hover:border-line-soft">
      <button
        onClick={onToggle}
        className="w-full text-left px-5 py-4"
      >
        <div className="flex items-start gap-3 flex-wrap">
          {/* Badge de estado */}
          <span
            className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] uppercase tracking-wider font-medium shrink-0 ${status.bg} ${status.border} ${status.text}`}
          >
            {status.label}
          </span>

          {/* Nome */}
          <span className="text-sm font-medium text-text flex-1 min-w-0">
            {c.name}
          </span>

          {/* Seta */}
          <span className="text-faint text-xs ml-auto shrink-0 select-none">
            {expanded ? "▲" : "▼"}
          </span>
        </div>

        {/* Período */}
        <p className="mt-1.5 font-mono text-[10px] text-faint">
          {formatPeriod(c.startDate, c.endDate)}
        </p>

        {/* Linha "Governava" */}
        {c.governedBy && (
          <p className="mt-1 text-[11px] text-muted">
            <span className="text-faint">Governava: </span>
            <span className="text-amber-400/80">
              {c.governedBy.pm}
            </span>
            <span className="text-faint">
              {" "}({c.governedBy.parties.join(", ")})
            </span>
          </p>
        )}

        {/* Tags */}
        {c.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {c.tags.map((t) => (
              <Chip key={t} label={t} color="tag" />
            ))}
          </div>
        )}

        {/* Montante se existir */}
        {c.amountEur !== null && (
          <p className="mt-2 text-[11px] text-flag font-mono">
            Valor alegado: {formatEur(c.amountEur)}
          </p>
        )}
      </button>

      {/* Painel de detalhe expandível */}
      {expanded && (
        <div className="border-t border-line px-5 pb-5">
          <CaseDetail c={c} onClose={onToggle} />
        </div>
      )}
    </div>
  );
}

// ─── Filtros em memória ───────────────────────────────────────────────────────

const ALL_STATUS = "todos";

const STATUS_OPTIONS = [
  { value: ALL_STATUS, label: "Todos os estados" },
  { value: "investigação", label: "Em investigação" },
  { value: "julgamento", label: "Em julgamento" },
  { value: "condenação", label: "Condenação" },
  { value: "absolvição", label: "Absolvição" },
  { value: "arquivado", label: "Arquivado" },
];

// ─── Página principal ─────────────────────────────────────────────────────────

export function CasosPage() {
  const [cases, setCases] = useState<Case[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  // Filtros
  const [searchText, setSearchText] = useState("");
  const [filterStatus, setFilterStatus] = useState(ALL_STATUS);

  // Caso expandido
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // ── Carrega lista de casos ──────────────────────────────────────────────────
  useEffect(() => {
    setLoading(true);
    setError(false);
    apiFetch<Case[]>("/cases").then((d) => {
      if (Array.isArray(d)) {
        setCases(sortByDate(d));
      } else {
        setError(true);
      }
    }).finally(() => setLoading(false));
  }, []);

  // ── Filtros em memória ──────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = searchText.toLowerCase().trim();
    return cases.filter((c) => {
      // Filtro por estado
      if (filterStatus !== ALL_STATUS && c.status.toLowerCase() !== filterStatus) {
        return false;
      }
      // Filtro por texto (nome, resumo, entidades, políticos, tags)
      if (q) {
        const haystack = [
          c.name,
          c.summary,
          ...c.entities,
          ...c.politicians,
          ...c.parties,
          ...c.tags,
          c.governedBy?.pm ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [cases, searchText, filterStatus]);

  function toggleExpand(id: string) {
    setExpandedId((prev) => (prev === id ? null : id));
  }

  // ─── Contadores por estado (para badges nos filtros) ──────────────────────
  const countByStatus = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of cases) {
      const k = c.status.toLowerCase();
      counts[k] = (counts[k] ?? 0) + 1;
    }
    return counts;
  }, [cases]);

  return (
    <div className="min-h-screen">
      <Header />

      <div className="mx-auto max-w-4xl px-6 py-8 lg:px-8 space-y-6">

        {/* Cabeçalho */}
        <div className="rise">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-text">
            Casos
          </h1>
          <p className="mt-1 text-sm text-muted">
            Catálogo de alegados casos de corrupção e má gestão pública em Portugal —{" "}
            <span className="text-gold">cruzados com o contexto político</span>.
          </p>
        </div>

        {/* ─── DISCLAIMER DE PRESUNÇÃO DE INOCÊNCIA ─────────────────────── */}
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-5 py-4">
          <p className="text-xs text-amber-400/90 leading-relaxed">
            <span className="font-semibold uppercase tracking-wider">Presunção de inocência.</span>{" "}
            A plataforma regista exclusivamente o estado processual público de cada caso.
            Não emite juízos de culpa nem valorações morais. Os termos "arguido", "alegado"
            e "em investigação" referem-se ao estado formal dos processos judiciais e não
            implicam culpa apurada. Consulta as fontes indicadas para informação oficial.
          </p>
        </div>

        {/* ─── Barra de filtros ─────────────────────────────────────────── */}
        <div className="flex flex-col sm:flex-row gap-3">
          {/* Pesquisa por texto */}
          <input
            type="search"
            placeholder="Pesquisar por nome, pessoa, entidade, partido…"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="flex-1 rounded-lg border border-line bg-ink/60 px-4 py-2.5 text-sm text-text placeholder:text-faint outline-none focus:border-gold/50 transition"
          />

          {/* Filtro por estado */}
          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            className="rounded-lg border border-line bg-ink/60 px-3 py-2.5 text-sm text-text outline-none focus:border-gold/50 transition appearance-none cursor-pointer"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-surface">
                {opt.label}
                {opt.value !== ALL_STATUS && countByStatus[opt.value]
                  ? ` (${countByStatus[opt.value]})`
                  : ""}
              </option>
            ))}
          </select>
        </div>

        {/* ─── Contagem de resultados ───────────────────────────────────── */}
        {!loading && !error && (
          <p className="text-[11px] text-faint">
            {filtered.length} caso{filtered.length !== 1 ? "s" : ""} encontrado{filtered.length !== 1 ? "s" : ""}
            {filterStatus !== ALL_STATUS || searchText
              ? " (filtrado)"
              : ""}
          </p>
        )}

        {/* ─── Estados de loading / erro / vazio ───────────────────────── */}
        {loading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="rounded-xl border border-line bg-surface/70 px-5 py-4 animate-pulse"
              >
                <div className="h-3 w-1/3 rounded bg-line" />
                <div className="mt-2 h-2 w-2/3 rounded bg-line" />
                <div className="mt-1 h-2 w-1/2 rounded bg-line" />
              </div>
            ))}
          </div>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-line bg-surface/70 px-5 py-8 text-center">
            <p className="text-sm text-muted">
              Não foi possível carregar os casos. A API pode estar indisponível.
            </p>
            <p className="mt-1 text-xs text-faint">
              Endpoint: <span className="font-mono">/api/cases</span>
            </p>
          </div>
        )}

        {!loading && !error && filtered.length === 0 && (
          <div className="rounded-xl border border-line bg-surface/70 px-5 py-10 text-center">
            <p className="text-sm text-muted">
              {cases.length === 0
                ? "Nenhum caso registado ainda."
                : "Nenhum caso corresponde aos filtros selecionados."}
            </p>
            {(searchText || filterStatus !== ALL_STATUS) && (
              <button
                onClick={() => { setSearchText(""); setFilterStatus(ALL_STATUS); }}
                className="mt-2 text-xs text-gold hover:underline"
              >
                Limpar filtros
              </button>
            )}
          </div>
        )}

        {/* ─── Lista de casos ───────────────────────────────────────────── */}
        {!loading && !error && filtered.length > 0 && (
          <div className="space-y-3">
            {filtered.map((c) => (
              <CaseCard
                key={c.id}
                c={c}
                expanded={expandedId === c.id}
                onToggle={() => toggleExpand(c.id)}
              />
            ))}
          </div>
        )}

        {/* Rodapé */}
        <p className="text-center text-[11px] text-faint leading-relaxed pt-2">
          Dados de fontes públicas e registos judiciais. A plataforma não constitui
          assessoria jurídica nem meio de acusação. Estado processual sujeito a atualização.
        </p>
      </div>
    </div>
  );
}
