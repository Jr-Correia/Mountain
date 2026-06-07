// Resolve geocod DICOFRE (4 díg.) para contratos a partir de execution_location
// ("Portugal, Distrito, Município") ou autoridade "Município de X".
import type { MuniCrosswalk } from "../repo/muni-crosswalk";
import { concelhoFromAuthority } from "./municipal";

/** Normaliza HTML/multi-localização → primeira localização (como mv_geo_risk). */
export function firstExecutionLocationPart(raw: string): string {
  const noHtml = raw.replace(/<[^>]*>/gi, "\n");
  return (noHtml.split("\n").find((l) => l.trim()) ?? "").trim();
}

/** Extrai o município (3.º campo) de "Portugal, Distrito, Município". */
export function parseExecutionMunicipality(executionLocation: string | null): string | null {
  if (!executionLocation?.trim()) return null;
  const first = firstExecutionLocationPart(executionLocation);
  const parts = first.split(",").map((p) => p.trim().replace(/\s+/g, " "));
  if (parts.length < 3) return null;
  const district = parts[1] ?? "";
  const muni = parts[2] ?? "";
  if (!muni || district === "" || /^portugal$/i.test(muni)) return null;
  return muni;
}

/** Lookup em memória — replica byMunicipio (exacta + prefixo único). */
export function resolveGeocodFromLookup(municipio: string, lookup: MuniCrosswalk[]): string | null {
  const q = municipio.trim();
  if (!q) return null;
  const ql = q.toLowerCase();
  const exact = lookup.find((r) => r.municipio.toLowerCase() === ql);
  if (exact) return exact.geocod;
  const pref = lookup.filter((r) => r.municipio.toLowerCase().startsWith(ql));
  return pref.length === 1 ? pref[0]!.geocod : null;
}

export function geocodForContract(
  executionLocation: string | null,
  contractingAuthority: string | null,
  lookup: MuniCrosswalk[],
): string | null {
  const fromExec = parseExecutionMunicipality(executionLocation);
  if (fromExec) {
    const g = resolveGeocodFromLookup(fromExec, lookup);
    if (g) return g;
  }
  const fromAuth = concelhoFromAuthority(contractingAuthority ?? "");
  if (fromAuth) return resolveGeocodFromLookup(fromAuth, lookup);
  return null;
}
