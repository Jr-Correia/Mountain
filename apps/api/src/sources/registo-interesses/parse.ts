/**
 * Parser PURO do "Registo de Interesses dos Deputados" da Assembleia da República.
 *
 * SEM imports, SEM rede, SEM DB — testável de forma determinística.
 *
 * Entrada: o JSON descarregado de RegistoInteressesXX_json.txt — um array em que
 * cada elemento representa um Deputado com até cinco modelos de declaração
 * (RegistoInteressesV1 … V5). Na prática, os ficheiros publicados usam:
 *   - V3 → cabeçalho biográfico apenas (sem line-items de interesses);
 *   - V5 → modelo detalhado (legislatura XV em diante) com arrays Gen*:
 *       GenCargosMaisTresAnos / GenCargosMenosTresAnos  → cargos/funções
 *       GenSociedade                                    → participações sociais
 *       GenServicoPrestado                              → serviços/atividades
 *       GenApoios                                       → apoios/benefícios
 *       GenOutraSituacao                                → outras situações
 *
 * Saída: uma linha por interesse declarado (line-item), com categoria normalizada.
 * Itens "Nada a declarar" (e variantes) são filtrados — não são interesses reais.
 */

export interface ParsedMpInterest {
  id: string;
  deputyName: string | null;
  legislatura: string | null;
  category: "cargo" | "participacao-social" | "atividade" | "apoio" | "outro";
  description: string | null;
  entityName: string | null;
  entityNif: string | null;
  role: string | null;
  period: string | null;
  url: string | null;
  raw: Record<string, unknown>;
}

export interface ParseOptions {
  legislatura: string;
  sourceUrl: string;
}

// ── helpers puros ─────────────────────────────────────────────────────────────

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/** Verdadeiro se o valor é (efetivamente) "Nada a declarar" / vazio / não aplicável. */
function isNada(v: string | null): boolean {
  if (v == null) return true;
  const s = v.toLowerCase().replace(/[.\s]+$/g, "").trim();
  return (
    s === "" ||
    s === "nada a declarar" ||
    s === "n/a" ||
    s === "na" ||
    s === "não aplicável" ||
    s === "nao aplicavel" ||
    s === "sem" ||
    s === "-"
  );
}

/** Extrai um NIF/NIPC (9 dígitos, não começando por 0) do texto livre, se existir. */
function extractNif(...parts: (string | null)[]): string | null {
  for (const p of parts) {
    if (!p) continue;
    const m = p.match(/\b([1-9]\d{8})\b/);
    if (m) return m[1];
  }
  return null;
}

/** Normaliza uma data ISO com hora ("2013-11-03T00:00:00") para "YYYY-MM-DD". */
function isoDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  // datas pt soltas tipo "26/9/2021"
  const pt = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (pt) {
    const d = pt[1].padStart(2, "0");
    const mo = pt[2].padStart(2, "0");
    return `${pt[3]}-${mo}-${d}`;
  }
  if (isNada(s)) return null;
  return s; // mantém o texto declarado (ex.: período descritivo)
}

/** Constrói o período "início → fim" a partir de dois campos de data. */
function buildPeriod(start: unknown, end: unknown): string | null {
  const s = isoDate(start);
  const e = isoDate(end);
  if (!s && !e) return null;
  if (s && e) return `${s} → ${e}`;
  if (s) return `${s} → (atual)`;
  return `(?) → ${e}`;
}

/** slug curto e estável para compor ids determinísticos. */
function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function asArray(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  if (v && typeof v === "object") return [v];
  return [];
}

// ── parser principal ──────────────────────────────────────────────────────────

export function parseRegistoInteresses(
  json: unknown,
  opts: ParseOptions,
): ParsedMpInterest[] {
  if (json == null) return [];
  const deputies = Array.isArray(json) ? json : [json];

  const out: ParsedMpInterest[] = [];
  for (const dep of deputies) {
    if (!dep || typeof dep !== "object") continue;
    const d = dep as Record<string, unknown>;

    // O modelo V5 é o único que traz line-items detalhados nos ficheiros publicados.
    const v5 = d["RegistoInteressesV5"];
    if (v5 && typeof v5 === "object") {
      parseV5(v5 as Record<string, unknown>, opts, out);
    }
    // V1/V2/V3/V4 só trazem cabeçalho biográfico (sem interesses declarados)
    // nos exports atuais — nada a extrair. Tolerante por design.
  }
  return out;
}

function parseV5(
  v5: Record<string, unknown>,
  opts: ParseOptions,
  out: ParsedMpInterest[],
): void {
  const deputyName =
    str(v5["NomeIdentificacao"]) ??
    str(((v5["GenDadosPessoais"] as Record<string, unknown>) ?? {})["NomeCompleto"]);
  const legislatura = str(v5["Legislatura"]) ?? opts.legislatura;
  const recordKey =
    str(v5["IdCadastroGODE"]) ?? (deputyName ? slug(deputyName) : "anon");

  // contador por categoria para ids estáveis e únicos
  const seq: Record<string, number> = {};
  const nextId = (cat: string, hint: string): string => {
    const k = `${cat}:${hint}`;
    seq[k] = (seq[k] ?? 0) + 1;
    return `ar-ri:${legislatura}:${recordKey}:${cat}:${slug(hint)}:${seq[k]}`;
  };

  const push = (
    cat: ParsedMpInterest["category"],
    item: Record<string, unknown>,
    fields: {
      description: string | null;
      entityName: string | null;
      role: string | null;
      period: string | null;
    },
  ) => {
    // filtra "Nada a declarar": se nem descrição nem entidade têm conteúdo útil, ignora.
    const meaningful =
      !isNada(fields.description) || !isNada(fields.entityName) || !isNada(fields.role);
    if (!meaningful) return;
    const entityNif = extractNif(fields.entityName, fields.description, fields.role);
    out.push({
      id: nextId(cat, fields.entityName ?? fields.description ?? "item"),
      deputyName,
      legislatura,
      category: cat,
      description: isNada(fields.description) ? null : fields.description,
      entityName: isNada(fields.entityName) ? null : fields.entityName,
      entityNif,
      role: isNada(fields.role) ? null : fields.role,
      period: fields.period,
      url: opts.sourceUrl,
      raw: item,
    });
  };

  // ── Cargos/funções (>3 anos e <3 anos) → 'cargo' ──────────────────────────
  for (const key of ["GenCargosMaisTresAnos", "GenCargosMenosTresAnos"]) {
    for (const it of asArray(v5[key])) {
      if (!it || typeof it !== "object") continue;
      const r = it as Record<string, unknown>;
      const role = str(r["CargoFuncaoAtividade"]);
      const entity = str(r["Entidade"]);
      if (isNada(role) && isNada(entity)) continue;
      push("cargo", r, {
        description: role,
        entityName: entity,
        role,
        period: buildPeriod(r["DataInicio"], r["DataTermo"]),
      });
    }
  }

  // ── Participações sociais (ações/quotas) → 'participacao-social' ───────────
  for (const it of asArray(v5["GenSociedade"])) {
    if (!it || typeof it !== "object") continue;
    const r = it as Record<string, unknown>;
    const entity = str(r["Sociedade"]);
    const participacao = str(r["Participacao"]);
    const natureza = str(r["Natureza"]);
    if (isNada(entity) && isNada(participacao)) continue;
    const descParts = [participacao, natureza].filter((x) => x && !isNada(x));
    push("participacao-social", r, {
      description: descParts.length ? descParts.join(" — ") : null,
      entityName: entity,
      role: null,
      period: null,
    });
  }

  // ── Serviços prestados / atividades → 'atividade' ─────────────────────────
  for (const it of asArray(v5["GenServicoPrestado"])) {
    if (!it || typeof it !== "object") continue;
    const r = it as Record<string, unknown>;
    const servico = str(r["Servico"]);
    const entity = str(r["Entidade"]);
    if (isNada(servico) && isNada(entity)) continue;
    push("atividade", r, {
      description: servico,
      entityName: entity,
      role: str(r["Natureza"]),
      period: isoDate(r["Data"]),
    });
  }

  // ── Apoios/benefícios recebidos → 'apoio' ─────────────────────────────────
  for (const it of asArray(v5["GenApoios"])) {
    if (!it || typeof it !== "object") continue;
    const r = it as Record<string, unknown>;
    const apoio = str(r["Apoio"]) ?? str(r["NaturezaBeneficio"]);
    const entity = str(r["Entidade"]);
    if (isNada(apoio) && isNada(entity)) continue;
    push("apoio", r, {
      description: apoio,
      entityName: entity,
      role: str(r["NaturezaArea"]),
      period: isoDate(r["Data"]),
    });
  }

  // ── Outras situações → 'outro' ────────────────────────────────────────────
  for (const it of asArray(v5["GenOutraSituacao"])) {
    if (!it || typeof it !== "object") continue;
    const r = it as Record<string, unknown>;
    const desc = str(r["OutraSituacao"]);
    if (isNada(desc)) continue;
    push("outro", r, {
      description: desc,
      entityName: null,
      role: null,
      period: null,
    });
  }
}
