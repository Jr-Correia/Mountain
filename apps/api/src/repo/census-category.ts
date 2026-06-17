/** Normaliza rótulos de categoria INE entre ondas de censos (2001/2011/2021). */

const CAE_SECTION_SYNONYMS: [RegExp, string][] = [
  [
    /administração pública,?\s*defesa e segurança social obrigatória/gi,
    "administração pública e defesa; segurança social obrigatória",
  ],
  [
    /administração pública e defesa;?\s*segurança social obrigatória/gi,
    "administração pública e defesa; segurança social obrigatória",
  ],
];

function dimensionPrefix(category: string): string {
  const i = category.indexOf("·");
  return (i >= 0 ? category.slice(0, i) : category).trim().toLowerCase();
}

function normalizeCaeSection(prefix: string): string {
  let s = prefix.trim().toLowerCase();
  for (const [re, rep] of CAE_SECTION_SYNONYMS) s = s.replace(re, rep);
  return s.replace(/\s+/g, " ").trim();
}

export function censusCategoryKey(category: string): string {
  if (!category || /^total$/i.test(category)) return "total";
  return category
    .toLowerCase()
    .replace(/^de\s+/i, "")
    .replace(/\s+ou\s+mais$/i, " +")
    .replace(/\s+euros$/i, "")
    .replace(/\ba\b/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseNumericBracket(category: string): { lo: number; hi: number } | null {
  const k = censusCategoryKey(category);
  if (k === "total") return { lo: -1, hi: -1 };
  if (k.includes("1000") && k.includes("+")) return { lo: 1000, hi: 1e9 };
  const m = k.match(/([\d]+(?:[,.]\d+)?)\s*-\s*([\d]+(?:[,.]\d+)?)/);
  if (!m) return null;
  return {
    lo: parseFloat(m[1]!.replace(",", ".")),
    hi: parseFloat(m[2]!.replace(",", ".")),
  };
}

/** Mesma faixa dimensional entre ondas (ex. renda 200–299 € com limites ligeiramente diferentes). */
export function censusCategoriesMatch(want: string, candidate: string): boolean {
  if (want === candidate) return true;
  if (censusCategoryKey(want) === censusCategoryKey(candidate)) return true;

  const wantDim = want.includes("·");
  const candDim = candidate.includes("·");
  if (wantDim && candDim) {
    const wantPrefix = normalizeCaeSection(dimensionPrefix(want));
    const candPrefix = normalizeCaeSection(dimensionPrefix(candidate));
    if (wantPrefix !== candPrefix) return false;
  }

  const a = parseNumericBracket(want);
  const b = parseNumericBracket(candidate);
  if (!a || !b) return wantDim && candDim ? false : censusCategoryKey(want) === censusCategoryKey(candidate);
  if (a.lo < 0 && b.lo < 0) return true;
  const overlap = Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo);
  if (overlap <= 0) return false;
  const w = Math.min(a.hi - a.lo, b.hi - b.lo);
  return w > 0 && overlap / w >= 0.45;
}
