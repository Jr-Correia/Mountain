import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { createBoard, getBoard, listBoards, updateBoardItem } from "../api";
import { PageHead, Panel } from "../components/system/Panel";
import { SevChip } from "../components/system/rows";
import { num } from "../format";
import type { BoardDecision, BoardItem, InvestigationBoard, InvestigationBoardDetail } from "../types";

const DECISION_OPTS: { value: BoardDecision | ""; label: string }[] = [
  { value: "", label: "— sem decisão —" },
  { value: "reviewing", label: "Em revisão" },
  { value: "deeper", label: "Aprofundar" },
  { value: "dismissed", label: "Descartado" },
  { value: "exported", label: "Exportado" },
];

const KIND_LABEL = { signal: "Sinal", lead: "Lead", discovery: "Descoberta" } as const;

function BoardItemRow({
  boardId,
  item,
  onUpdated,
}: {
  boardId: string;
  item: BoardItem;
  onUpdated: (updated: BoardItem) => void;
}) {
  const snap = item.snapshot;
  const [saving, setSaving] = useState(false);

  const handleDecision = useCallback(async (decision: BoardDecision | "") => {
    setSaving(true);
    try {
      const updated = await updateBoardItem(boardId, item.queueItemId, {
        decision: decision || null,
      });
      onUpdated(updated);
    } finally {
      setSaving(false);
    }
  }, [boardId, item.queueItemId, onUpdated]);

  return (
    <div className="row-card" style={{ cursor: "default", flexDirection: "column", alignItems: "stretch", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <span className="chip neutral" style={{ fontSize: 9, flex: "none" }}>
          {KIND_LABEL[snap.kind]}
        </span>
        <SevChip sev={snap.severity} />
        <span className="mono" style={{ fontSize: 11, color: "var(--watch)", flex: "none" }}>
          {num(snap.score)}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 500 }}>{snap.title}</div>
          {snap.summary && (
            <div style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis" }}>
              {snap.summary}
            </div>
          )}
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11 }}>
        <label style={{ color: "var(--ink-3)", flex: "none" }}>Decisão</label>
        <select
          value={item.decision ?? ""}
          disabled={saving}
          onChange={(e) => handleDecision(e.target.value as BoardDecision | "")}
          style={{
            flex: 1,
            fontSize: 11,
            padding: "4px 8px",
            borderRadius: 4,
            border: "1px solid var(--line)",
            background: "var(--surface)",
            color: "var(--text)",
          }}
        >
          {DECISION_OPTS.map((o) => (
            <option key={o.value || "none"} value={o.value}>{o.label}</option>
          ))}
        </select>
        {item.decidedAt && (
          <span style={{ color: "var(--ink-3)", flex: "none" }}>
            {new Date(item.decidedAt).toLocaleDateString("pt-PT")}
          </span>
        )}
      </div>
    </div>
  );
}

export function PastasPage() {
  const [boards, setBoards] = useState<InvestigationBoard[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<InvestigationBoardDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [creating, setCreating] = useState(false);

  const loadBoards = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const list = await listBoards();
      setBoards(list);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadBoards(); }, [loadBoards]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let alive = true;
    setDetailLoading(true);
    getBoard(selectedId)
      .then((d) => { if (alive) setDetail(d); })
      .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (alive) setDetailLoading(false); });
    return () => { alive = false; };
  }, [selectedId]);

  const handleCreate = useCallback(async () => {
    const title = newTitle.trim();
    if (!title) return;
    setCreating(true);
    try {
      const board = await createBoard(title);
      setBoards((prev) => [board, ...prev]);
      setNewTitle("");
      setSelectedId(board.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setCreating(false);
    }
  }, [newTitle]);

  const handleItemUpdated = useCallback((updated: BoardItem) => {
    setDetail((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        items: prev.items.map((i) =>
          i.queueItemId === updated.queueItemId ? updated : i,
        ),
      };
    });
  }, []);

  return (
    <div className="work" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, minHeight: 0 }}>
      <PageHead
        crumb="Centro / Pastas"
        title="Pastas de Investigação"
        desc="Pastas privadas de trabalho — distinto de Casos judiciais (/casos). Itens guardados são snapshots congelados da fila."
      />

      <div
        style={{
          fontSize: 12,
          color: "var(--ink-3)",
          padding: "8px 12px",
          borderRadius: 6,
          border: "1px solid var(--line)",
          background: "var(--surface-2)",
        }}
      >
        Pastas privadas de trabalho — distinto de{" "}
        <Link to="/casos" style={{ color: "var(--accent)" }}>Casos judiciais</Link>.
        Os scores e títulos reflectem o momento em que o item foi guardado, não o estado actual da fila.
      </div>

      {err && <div style={{ fontSize: 12, color: "var(--bad)" }}>{err}</div>}

      <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 12, flex: 1, minHeight: 0 }}>
        <Panel
          title="Pastas"
          right={
            <span className="kbtn" onClick={loadBoards} title="Actualizar">↻</span>
          }
          bodyStyle={{ padding: 0, display: "flex", flexDirection: "column", minHeight: 0 }}
          style={{ minHeight: 0, display: "flex", flexDirection: "column" }}
        >
          <div style={{ padding: "8px 10px", borderBottom: "1px solid var(--line)", display: "flex", gap: 6 }}>
            <input
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleCreate(); }}
              placeholder="Nova pasta…"
              className="flex-1 rounded border border-line bg-transparent px-2 py-1.5 text-xs outline-none"
              disabled={creating}
            />
            <button type="button" className="kbtn primary" disabled={!newTitle.trim() || creating} onClick={handleCreate}>
              +
            </button>
          </div>
          <div style={{ flex: 1, overflow: "auto", minHeight: 0 }}>
            {loading && <div style={{ padding: 12, fontSize: 12, color: "var(--ink-3)" }}>A carregar…</div>}
            {!loading && boards.length === 0 && (
              <div style={{ padding: 12, fontSize: 12, color: "var(--ink-3)" }}>
                Sem pastas. Guarda um item na <Link to="/sala" style={{ color: "var(--accent)" }}>Sala</Link>.
              </div>
            )}
            {boards.map((b) => (
              <div
                key={b.id}
                className="row-card"
                style={{
                  cursor: "pointer",
                  background: selectedId === b.id ? "var(--surface-2)" : undefined,
                }}
                onClick={() => setSelectedId(b.id)}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: selectedId === b.id ? 600 : 400 }}>{b.title}</div>
                  <div style={{ fontSize: 10, color: "var(--ink-3)", marginTop: 2 }}>
                    {new Date(b.updatedAt).toLocaleString("pt-PT")}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Panel>

        <Panel
          title={detail ? detail.title : "Itens guardados"}
          bodyStyle={{ padding: 0, minHeight: 0, overflow: "auto" }}
          style={{ minHeight: 0, display: "flex", flexDirection: "column" }}
        >
          {!selectedId && (
            <div style={{ padding: 16, fontSize: 12, color: "var(--ink-3)" }}>
              Selecciona uma pasta para ver os itens guardados.
            </div>
          )}
          {selectedId && detailLoading && (
            <div style={{ padding: 16, fontSize: 12, color: "var(--ink-3)" }}>A carregar itens…</div>
          )}
          {detail && !detailLoading && detail.items.length === 0 && (
            <div style={{ padding: 16, fontSize: 12, color: "var(--ink-3)" }}>
              Pasta vazia. Usa &quot;Guardar na pasta&quot; na Sala para adicionar itens.
            </div>
          )}
          {detail && detail.items.map((item) => (
            <BoardItemRow
              key={item.queueItemId}
              boardId={detail.id}
              item={item}
              onUpdated={handleItemUpdated}
            />
          ))}
        </Panel>
      </div>
    </div>
  );
}
