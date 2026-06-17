import { sevColor } from "../system/console-format";
import { SevChip } from "../system/rows";
import type { ConfidenceKind, QueueItem, QueueItemKind } from "../../types";

const KIND_LABEL: Record<QueueItemKind, string> = {
  signal: "Sinal",
  lead: "Lead",
  discovery: "Descoberta",
};
const KIND_CHIP: Record<QueueItemKind, string> = {
  signal: "hostile",
  lead: "watch",
  discovery: "neutral",
};
const CONF_STYLE: Record<ConfidenceKind, { label: string; style: React.CSSProperties }> = {
  exato: { label: "EXATO", style: { border: "1px solid #2dd4bf55", color: "#2dd4bf" } },
  derivado: { label: "DERIVADO", style: { border: "1px solid #6b7280", color: "#9ca3af" } },
  provavel: { label: "PROVÁVEL", style: { border: "1px solid #f59e0b66", color: "#f59e0b" } },
};

function ConfidenceBadge({ kind }: { kind: ConfidenceKind }) {
  const k = CONF_STYLE[kind];
  return (
    <span style={{ ...k.style, fontSize: 10, padding: "1px 6px", borderRadius: 999, letterSpacing: 1 }}>
      {k.label}
    </span>
  );
}

function ScoreBadge({ score }: { score: number }) {
  const c = score >= 70 ? "var(--hostile)" : score >= 40 ? "var(--watch)" : "var(--neutral)";
  return (
    <span
      className="mono"
      style={{
        flex: "none",
        fontSize: 11,
        fontWeight: 600,
        color: c,
        minWidth: 28,
        textAlign: "right",
      }}
    >
      {Math.round(score)}
    </span>
  );
}

export interface QueueItemRowProps {
  item: QueueItem;
  selected?: boolean;
  onSelect?: (id: string) => void;
}

export function QueueItemRow({ item, selected, onSelect }: QueueItemRowProps) {
  return (
    <div
      className={`row-card${selected ? " sel" : ""}`}
      onClick={() => onSelect?.(item.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect?.(item.id);
        }
      }}
    >
      <span className="tdot" style={{ background: sevColor(item.severity), width: 9, height: 9 }} />
      <ScoreBadge score={item.score} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {item.title}
          </span>
          <span className={`chip ${KIND_CHIP[item.kind]}`}>{KIND_LABEL[item.kind]}</span>
          <SevChip sev={item.severity} />
          {item.confidenceKind && <ConfidenceBadge kind={item.confidenceKind} />}
        </div>
        {item.summary && (
          <div className="mono" style={{ fontSize: 10, color: "var(--ink-3)", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {item.summary}
          </div>
        )}
      </div>
    </div>
  );
}
