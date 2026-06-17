import type { WorkbenchFieldRef, WorkbenchSliceInfo } from "../types";
import { encodeFieldSlice } from "../lib/field-id";

const NATIONAL_CODES = ["PT", "1", "0", "00"];

function isMuniRegionCode(code: string): boolean {
  if (NATIONAL_CODES.includes(code)) return false;
  return /^\d{4}$/.test(code) || /\d{4}$/.test(code);
}

interface Props {
  field: WorkbenchFieldRef;
  info: WorkbenchSliceInfo;
  onPin: (fields: WorkbenchFieldRef[]) => void;
  onCancel: () => void;
  slotsLeft: number;
}

export function BancadaSlicePicker({ field, info, onPin, onCancel, slotsLeft }: Props) {
  const { slices, groups } = info;
  const primary = groups.primary ?? slices[0];
  const muniOnly = slices.length > 0 && slices.every((s) => isMuniRegionCode(s.region_code));

  function pinSlice(s: (typeof slices)[0]) {
    const id = encodeFieldSlice(field.id, s.region_code, s.category);
    onPin([{ ...field, id, label: `${field.label} (${s.label})`, sliceLabel: s.label, censusFamily: field.censusFamily, familySpan: field.familySpan }]);
  }

  function pinMany(list: typeof slices) {
    const take = list.slice(0, slotsLeft);
    onPin(take.map((s) => {
      const id = encodeFieldSlice(field.id, s.region_code, s.category);
      return { ...field, id, label: `${field.label} (${s.label})`, sliceLabel: s.label, censusFamily: field.censusFamily, familySpan: field.familySpan };
    }));
  }

  return (
    <div className="mb-3 rounded border border-gold/30 bg-gold/5 p-3">
      <div className="mb-2 text-xs font-medium text-gold">Escolhe o recorte dimensional</div>
      <p className="mb-2 line-clamp-2 text-[11px] text-faint">{field.label}</p>
      <p className="mb-2 text-[10px] text-faint">
        {field.censusFamily
          ? `Série histórica (vários anos numa métrica)${field.familySpan?.from != null && field.familySpan.to != null
            ? ` (${field.familySpan.from}–${field.familySpan.to}${field.familySpan.waves > 1 ? `, ${field.familySpan.waves} ondas` : ""})`
            : ""}. Escolhe o recorte geográfico/dimensional.`
          : muniOnly
            ? "Este indicador só tem dados por município — escolhe o concelho a fixar no painel."
            : "Cada linha é uma série no tempo. Podes fixar um recorte ou separar dimensões em campos distintos no painel."}
      </p>
      <div className="max-h-36 space-y-1 overflow-y-auto">
        {slices.map((s) => (
          <button
            key={`${s.label}:${s.from ?? ""}:${s.to ?? ""}`}
            type="button"
            onClick={() => pinSlice(s)}
            className="flex w-full items-center justify-between rounded border border-line/50 bg-surface/80 px-2 py-1.5 text-left text-xs hover:border-gold/40"
          >
            <span>{s.label}</span>
            <span className="text-faint">{s.from ?? "?"}–{s.to ?? "?"} · {s.years}a</span>
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {primary && (
          <button type="button" className="rounded border border-line px-2 py-1 text-[10px] hover:border-gold/40"
            onClick={() => pinSlice(primary)}>
            Melhor recorte
          </button>
        )}
        {groups.byCategory.length > 1 && (
          <button type="button" className="rounded border border-line px-2 py-1 text-[10px] hover:border-gold/40"
            onClick={() => pinMany(groups.byCategory)}
            title="Cada categoria fica numa série; o tempo (anos) mantém-se dentro de cada uma">
            Separar dimensões ({Math.min(groups.byCategory.length, slotsLeft)})
          </button>
        )}
        {groups.byRegion.length > 1 && groups.byRegion.length <= 6 && (
          <button type="button" className="rounded border border-line px-2 py-1 text-[10px] hover:border-gold/40"
            onClick={() => pinMany(groups.byRegion)}>
            Separar por região ({Math.min(groups.byRegion.length, slotsLeft)})
          </button>
        )}
        <button type="button" className="ml-auto text-[10px] text-faint hover:text-text" onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
}
