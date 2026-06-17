import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { globalSearch, type GlobalSearchResult } from "../../api";
import { eur, entityLabel } from "../../format";
import { DEFAULT_ACTIONS, filterActions, type CommandAction } from "./command-actions";

const EMPTY_SEARCH: GlobalSearchResult = { entities: [], contracts: [] };
const SEARCH_TOP = 5;

type PaletteRow =
  | { kind: "action"; key: string; label: string; subtitle?: string; to: string }
  | { kind: "entity"; key: string; label: string; subtitle: string; to: string }
  | { kind: "contract"; key: string; label: string; subtitle: string; to: string };

function searchRows(res: GlobalSearchResult): PaletteRow[] {
  const rows: PaletteRow[] = [];
  for (const e of res.entities.slice(0, SEARCH_TOP)) {
    rows.push({
      kind: "entity",
      key: `e:${e.id}`,
      label: entityLabel(e.name),
      subtitle: [e.nif, `${e.numContracts} contratos`].filter(Boolean).join(" · "),
      to: `/entidades/${encodeURIComponent(e.id)}`,
    });
  }
  for (const c of res.contracts.slice(0, SEARCH_TOP)) {
    rows.push({
      kind: "contract",
      key: `c:${c.id}`,
      label: (c.object ?? "(sem objeto)").slice(0, 80),
      subtitle: [eur(c.value), entityLabel(c.contractor), c.authority].filter(Boolean).join(" · "),
      to: `/contratos/${c.id}`,
    });
  }
  return rows;
}

function groupLabel(kind: PaletteRow["kind"]): string | null {
  if (kind === "entity") return "Entidades";
  if (kind === "contract") return "Contratos";
  return null;
}

export function CommandPalette({
  open,
  onClose,
  actions = DEFAULT_ACTIONS,
}: {
  open: boolean;
  onClose: () => void;
  actions?: CommandAction[];
}) {
  const [q, setQ] = useState("");
  const [searchRes, setSearchRes] = useState<GlobalSearchResult>(EMPTY_SEARCH);
  const [searching, setSearching] = useState(false);
  const navigate = useNavigate();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const trimmed = q.trim();
  const searchMode = trimmed.length >= 2;

  const navResults = useMemo(() => filterActions(actions, q), [actions, q]);
  const searchRowsList = useMemo(() => searchRows(searchRes), [searchRes]);

  const rows: PaletteRow[] = searchMode
    ? searchRowsList
    : navResults.map((a) => ({
        kind: "action" as const,
        key: a.id,
        label: a.label,
        to: a.to,
      }));

  useEffect(() => {
    if (open) {
      setQ("");
      setSearchRes(EMPTY_SEARCH);
      setSearching(false);
    }
  }, [open]);

  useEffect(() => {
    if (!searchMode) {
      setSearchRes(EMPTY_SEARCH);
      setSearching(false);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      return;
    }
    setSearching(true);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      globalSearch(trimmed)
        .then((r) => setSearchRes(r ?? EMPTY_SEARCH))
        .catch(() => setSearchRes(EMPTY_SEARCH))
        .finally(() => setSearching(false));
    }, 300);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [trimmed, searchMode]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function pick(to: string) {
    onClose();
    navigate(to);
  }

  let lastGroup: string | null = null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/70 pt-[12vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Paleta de comandos"
        className="w-full max-w-lg overflow-hidden rounded-xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && rows[0]) pick(rows[0].to);
          }}
          placeholder="Pesquisar ou saltar para…"
          aria-label="Pesquisar ou saltar para"
          className="w-full border-b border-line bg-transparent px-4 py-3 font-mono text-sm text-text outline-none placeholder:text-faint"
        />
        <ul className="max-h-80 overflow-auto py-1">
          {searchMode && searching && rows.length === 0 && (
            <li className="px-4 py-3 text-sm text-faint">a procurar…</li>
          )}
          {!searching && rows.length === 0 && (
            <li className="px-4 py-3 text-sm text-faint">Sem resultados</li>
          )}
          {rows.map((row) => {
            const gl = searchMode ? groupLabel(row.kind) : null;
            const showHeader = gl && gl !== lastGroup;
            if (showHeader) lastGroup = gl;
            return (
              <li key={row.key}>
                {showHeader && (
                  <div className="px-4 pb-1 pt-2 text-[10px] uppercase tracking-wider text-faint">{gl}</div>
                )}
                <button
                  onClick={() => pick(row.to)}
                  className="flex w-full flex-col gap-0.5 px-4 py-2 text-left hover:bg-surface-2"
                >
                  <span className="text-sm text-muted hover:text-text">{row.label}</span>
                  {row.subtitle && (
                    <span className="truncate font-mono text-[10px] text-faint">{row.subtitle}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
