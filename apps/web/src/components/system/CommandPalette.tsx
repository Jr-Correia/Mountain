import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { DEFAULT_ACTIONS, filterActions, type CommandAction } from "./command-actions";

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
  const navigate = useNavigate();
  const results = useMemo(() => filterActions(actions, q), [actions, q]);

  useEffect(() => {
    if (open) setQ("");
  }, [open]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    if (open) document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  function pick(a: CommandAction) {
    onClose();
    navigate(a.to);
  }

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
            if (e.key === "Enter" && results[0]) pick(results[0]);
          }}
          placeholder="Pesquisar ou saltar para…"
          aria-label="Pesquisar ou saltar para"
          className="w-full border-b border-line bg-transparent px-4 py-3 font-mono text-sm text-text outline-none placeholder:text-faint"
        />
        <ul className="max-h-80 overflow-auto py-1">
          {results.length === 0 && <li className="px-4 py-3 text-sm text-faint">Sem resultados</li>}
          {results.map((a) => (
            <li key={a.id}>
              <button
                onClick={() => pick(a)}
                className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-muted hover:bg-surface-2 hover:text-text"
              >
                {a.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
