import { useEffect, useState } from "react";
import { getPowerAt, type PowerAtResponse } from "../../api";

const ANO_MIN = 1974;
const ANO_MAX = 2026;
const DEBOUNCE_MS = 300;

const PARTY_COLOR: Record<string, string> = {
  PS: "#e5575b",
  PSD: "#d8a64a",
  "PPD/PSD": "#d8a64a",
  PPD: "#d8a64a",
  CDS: "#6ea8fe",
  "CDS-PP": "#6ea8fe",
  PCP: "#e5575b",
  BE: "#b07cff",
  PAN: "#4ec5b8",
  IL: "#7c9cff",
  CH: "#6ea8fe",
  AD: "#d8a64a",
};

function partyColor(p: string): string {
  return PARTY_COLOR[p] ?? "#9aa2b1";
}

export interface PoliticalScrubberProps {
  onDateRangeChange?: (from: string, to: string) => void;
}

export function PoliticalScrubber({ onDateRangeChange }: PoliticalScrubberProps) {
  const [year, setYear] = useState(ANO_MAX);
  const [power, setPower] = useState<PowerAtResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(false);

  useEffect(() => {
    const from = `${year}-01-01`;
    const to = `${year}-12-31`;
    onDateRangeChange?.(from, to);
  }, [year, onDateRangeChange]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setLoading(true);
      setErr(false);
      const date = `${year}-07-01`;
      getPowerAt(date)
        .then((data) => {
          if (!cancelled) setPower(data);
        })
        .catch(() => {
          if (!cancelled) {
            setPower(null);
            setErr(true);
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, DEBOUNCE_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [year]);

  const pct = ((year - ANO_MIN) / (ANO_MAX - ANO_MIN)) * 100;
  const gov = power?.government;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 11, color: "#9ca3af", textTransform: "uppercase", letterSpacing: 1 }}>
          Ano
        </span>
        <input
          type="number"
          min={ANO_MIN}
          max={ANO_MAX}
          value={year}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (!Number.isNaN(v) && v >= ANO_MIN && v <= ANO_MAX) setYear(v);
          }}
          style={{
            width: 72,
            textAlign: "center",
            fontSize: 13,
            fontFamily: "monospace",
            padding: "2px 6px",
            borderRadius: 4,
            border: "1px solid #374151",
            background: "#111827",
            color: "#d8a64a",
          }}
        />
      </div>

      <div style={{ position: "relative" }}>
        <input
          type="range"
          min={ANO_MIN}
          max={ANO_MAX}
          value={year}
          step={1}
          onChange={(e) => setYear(Number(e.target.value))}
          style={{ width: "100%", accentColor: "#d8a64a", cursor: "pointer" }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            left: `${pct}%`,
            width: 2,
            height: 8,
            background: "rgba(216,166,74,0.6)",
            borderRadius: 1,
            transform: "translateX(-50%)",
            pointerEvents: "none",
          }}
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#6b7280" }}>
        <span>{ANO_MIN}</span>
        <span>{ANO_MAX}</span>
      </div>

      <div style={{ borderTop: "1px solid #374151", paddingTop: 10 }}>
        {loading && (
          <div style={{ fontSize: 12, color: "#9ca3af" }}>A consultar contexto político…</div>
        )}
        {!loading && (err || !gov) && (
          <div style={{ fontSize: 12, color: "#9ca3af" }}>
            Sem dados políticos para {year}.
          </div>
        )}
        {!loading && gov && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 13, color: "#e5e7eb" }}>
              <span style={{ color: "#d8a64a", fontFamily: "monospace" }}>{year}</span>
              {" · "}
              <strong>{gov.pm}</strong>
              <span style={{ color: "#9ca3af", fontWeight: 400 }}> — {gov.name}</span>
            </div>
            {gov.parties.length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {gov.parties.map((p) => (
                  <span
                    key={p}
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: `${partyColor(p)}22`,
                      color: partyColor(p),
                      border: `1px solid ${partyColor(p)}55`,
                    }}
                  >
                    {p}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
