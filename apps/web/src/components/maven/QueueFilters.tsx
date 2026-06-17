import { SegControl } from "../system/charts";
import type { QueueItemKind, QueueSeverity } from "../../types";

const KIND_OPTS: [string, string][] = [
  ["", "TODOS"],
  ["signal", "SINAIS"],
  ["lead", "LEADS"],
  ["discovery", "DESCOBERTAS"],
];
const SEV_OPTS: [string, string][] = [
  ["", "TODAS"],
  ["alto", "ALTO"],
  ["medio", "MÉDIO"],
  ["baixo", "BAIXO"],
];

export interface QueueFiltersProps {
  kind: QueueItemKind | "";
  severity: QueueSeverity | "";
  onKindChange: (kind: QueueItemKind | "") => void;
  onSeverityChange: (severity: QueueSeverity | "") => void;
}

export function QueueFilters({ kind, severity, onKindChange, onSeverityChange }: QueueFiltersProps) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <SegControl value={kind} options={KIND_OPTS} onChange={onKindChange} />
      <SegControl value={severity} options={SEV_OPTS} onChange={onSeverityChange} />
    </div>
  );
}
