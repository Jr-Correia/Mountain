import { useCallback, useEffect, useState } from "react";
import { addBoardItem, createBoard, listBoards } from "../../api";
import type { InvestigationBoard, QueueItem } from "../../types";

interface BoardPickerProps {
  queueItem: QueueItem;
  onClose: () => void;
  onSaved: (boardTitle: string) => void;
}

export function BoardPicker({ queueItem, onClose, onSaved }: BoardPickerProps) {
  const [boards, setBoards] = useState<InvestigationBoard[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let alive = true;
    listBoards()
      .then((b) => { if (alive) setBoards(b); })
      .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const saveToBoard = useCallback(async (board: InvestigationBoard) => {
    setSaving(true);
    setErr(null);
    try {
      await addBoardItem(board.id, queueItem.id);
      onSaved(board.title);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [queueItem.id, onClose, onSaved]);

  const handleCreate = useCallback(async () => {
    const title = newTitle.trim();
    if (!title) return;
    setCreating(true);
    setErr(null);
    try {
      const board = await createBoard(title);
      setBoards((prev) => [board, ...prev]);
      setNewTitle("");
      await addBoardItem(board.id, queueItem.id);
      onSaved(board.title);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  }, [newTitle, queueItem.id, onClose, onSaved]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-ink/70 pt-[18vh] backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Guardar na pasta"
        className="w-full max-w-md overflow-hidden rounded-xl border border-line bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-line px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-faint">Guardar na pasta</div>
          <div className="mt-1 text-sm font-medium text-text">{queueItem.title}</div>
          <div className="mt-0.5 text-xs text-faint">Snapshot congelado — não reflecte alterações futuras na fila.</div>
        </div>

        <div className="max-h-64 overflow-auto py-1">
          {loading && <div className="px-4 py-3 text-sm text-faint">A carregar pastas…</div>}
          {!loading && boards.length === 0 && (
            <div className="px-4 py-3 text-sm text-faint">Ainda não há pastas. Cria uma abaixo.</div>
          )}
          {boards.map((b) => (
            <button
              key={b.id}
              type="button"
              disabled={saving || creating}
              onClick={() => saveToBoard(b)}
              className="flex w-full flex-col gap-0.5 px-4 py-2.5 text-left hover:bg-surface-2 disabled:opacity-50"
            >
              <span className="text-sm text-text">{b.title}</span>
              <span className="text-[10px] text-faint">
                Actualizada {new Date(b.updatedAt).toLocaleDateString("pt-PT")}
              </span>
            </button>
          ))}
        </div>

        <div className="border-t border-line px-4 py-3">
          <div className="text-[10px] uppercase tracking-wider text-faint mb-2">Nova pasta</div>
          <div className="flex gap-2">
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }}
              placeholder="Nome da pasta…"
              className="flex-1 rounded border border-line bg-transparent px-3 py-2 text-sm text-text outline-none placeholder:text-faint"
              disabled={creating || saving}
            />
            <button
              type="button"
              className="kbtn primary"
              disabled={!newTitle.trim() || creating || saving}
              onClick={handleCreate}
            >
              Criar
            </button>
          </div>
        </div>

        {err && (
          <div className="border-t border-line px-4 py-2 text-xs text-bad">{err}</div>
        )}

        <div className="border-t border-line px-4 py-2 text-right">
          <button type="button" className="kbtn" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}
