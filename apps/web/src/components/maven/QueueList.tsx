import { QueueItemRow } from "./QueueItemRow";
import type { QueueItem } from "../../types";

export interface QueueListProps {
  items: QueueItem[];
  selectedId?: string | null;
  onSelect: (id: string) => void;
  loading?: boolean;
}

export function QueueList({ items, selectedId, onSelect, loading }: QueueListProps) {
  if (loading) {
    return <div style={{ padding: 14, fontSize: 12, color: "var(--ink-3)" }}>a carregar fila…</div>;
  }
  if (!items.length) {
    return <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>Sem itens para este filtro.</div>;
  }
  return (
    <div>
      {items.map((item) => (
        <QueueItemRow
          key={item.id}
          item={item}
          selected={selectedId === item.id}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
