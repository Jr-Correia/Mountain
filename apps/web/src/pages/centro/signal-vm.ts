import type { Signal } from "../../types";
import type { SignalRowVM } from "../../components/system/rows";
import { signalTypeLabel, entityLabel } from "../../format";

/** Mapeia um Signal da API para o view-model da SignalRow.
 *  `entidade` carrega a query de navegação para /explorar (contractor|authority). */
export function signalToRow(s: Signal): SignalRowVM {
  const nome = entityLabel(s.contractor ?? s.authority ?? "") || undefined;
  const entidade = s.contractor
    ? `contractor=${encodeURIComponent(entityLabel(s.contractor))}`
    : s.authority
      ? `authority=${encodeURIComponent(entityLabel(s.authority))}`
      : undefined;
  return {
    id: s.id,
    sev: s.severity,
    tipo: signalTypeLabel[s.type] ?? s.type,
    txt: s.title,
    entidadeNome: nome,
    valor: s.totalValue,
    entidade,
  };
}

/** Contagem de sinais por tipo, ordenada desc, com label legível. */
export function signalsByType(signals: Signal[]): { type: string; label: string; count: number }[] {
  const m = new Map<string, number>();
  for (const s of signals) m.set(s.type, (m.get(s.type) ?? 0) + 1);
  return [...m.entries()]
    .map(([type, count]) => ({ type, label: signalTypeLabel[type] ?? type, count }))
    .sort((a, b) => b.count - a.count);
}

/** Distribuição por tipo a partir do /signals/summary (já agregado pelo servidor)
 *  — evita ter de carregar todos os sinais só para os contar por tipo. */
export function signalsByTypeFromSummary(
  summary: { type: string; count: number }[],
): { type: string; label: string; count: number }[] {
  return summary
    .map((r) => ({ type: r.type, label: signalTypeLabel[r.type] ?? r.type, count: r.count }))
    .sort((a, b) => b.count - a.count);
}
