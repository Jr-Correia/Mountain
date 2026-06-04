/**
 * Parser puro de emprego público (Portal Transparência / DGAEP via dados.gov.pt).
 * Dataset: "evolucao-do-numero-de-trabalhadores-na-administracao-publica"
 *
 * Aceita texto CSV com separador ; ou , (auto-detectado) e BOM UTF-8.
 * 100% pura — sem rede, sem BD.
 */

import type { Indicator, IndicatorValue } from "../../domain/indicator";
import { parseNum } from "../../repo/indicators";

export interface MappedIndicator {
  indicator: Indicator;
  values: IndicatorValue[];
}

// ── colunas esperadas (insensível a maiúsculas e acentos) ─────────────────────

const COL_DATA_ATUALIZACAO = 0;   // "Data de atualização"
const COL_DATA_REFERENCIA  = 1;   // "Data de referência"  → period
const COL_POP_NACIONAL     = 2;   // "População empregada a nível nacional"
const COL_TRABALHADORES_AP = 3;   // "Trabalhadores na AP"
const COL_OBSERVACOES      = 4;   // "Observações" (opcional)

// ── metadados dos 2 indicadores produzidos ────────────────────────────────────

const INDICATOR_POP: Indicator = {
  id: "transparencia:pop-empregada-nacional",
  source: "Transparência",
  code: "pop-empregada-nacional",
  name: "População empregada a nível nacional (trimestral)",
  theme: "emprego público",
  unit: "N.º",
  geoLevel: "país",
  periodicity: "trimestral",
  sourceUrl: "https://dados.gov.pt/pt/datasets/evolucao-do-numero-de-trabalhadores-na-administracao-publica/",
  lastPeriod: null,
};

const INDICATOR_AP: Indicator = {
  id: "transparencia:trabalhadores-ap",
  source: "Transparência",
  code: "trabalhadores-ap",
  name: "Trabalhadores na Administração Pública (trimestral)",
  theme: "emprego público",
  unit: "N.º",
  geoLevel: "país",
  periodicity: "trimestral",
  sourceUrl: "https://dados.gov.pt/pt/datasets/evolucao-do-numero-de-trabalhadores-na-administracao-publica/",
  lastPeriod: null,
};

// ── utilitários ───────────────────────────────────────────────────────────────

/**
 * Analisa uma linha CSV respeitando campos com aspas e o separador dado.
 * Suporta aspas duplas escapadas dentro de campos ("").
 */
function parseCsvRow(line: string, sep: string): string[] {
  const fields: string[] = [];
  let cur = "";
  let inQuote = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuote) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuote = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuote = true;
    } else if (ch === sep) {
      fields.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  fields.push(cur);
  return fields;
}

/** Extrai o ano numérico de "YYYY-QN" → número | null. */
function yearOfQuarter(period: string): number | null {
  const m = /^(\d{4})-Q[1-4]$/.exec(period);
  return m ? Number(m[1]) : null;
}

// ── parser principal ──────────────────────────────────────────────────────────

/**
 * Recebe texto CSV (com BOM ou sem; separador ; ou ,) com a estrutura do dataset
 * "evolucao-do-numero-de-trabalhadores-na-administracao-publica" da DGAEP/dados.gov.pt.
 *
 * Devolve dois MappedIndicator prontos para upsert:
 *  - transparencia:pop-empregada-nacional
 *  - transparencia:trabalhadores-ap
 */
export function mapTransparencia(rawCsv: string): MappedIndicator[] {
  // Remover BOM UTF-8
  const text = rawCsv.startsWith("﻿") ? rawCsv.slice(1) : rawCsv;

  // Normalizar quebras de linha e dividir em linhas não-vazias
  const lines = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n").filter((l) => l.trim() !== "");

  if (lines.length < 2) return [];

  // Auto-detectar separador a partir do cabeçalho
  const header = lines[0];
  const sep = header.includes(";") ? ";" : ",";

  const valuesNac: IndicatorValue[] = [];
  const valuesAp: IndicatorValue[] = [];

  let lastPeriod: string | null = null;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvRow(lines[i], sep);

    const dataRef    = cols[COL_DATA_REFERENCIA]?.trim() ?? "";
    const rawNac     = cols[COL_POP_NACIONAL]?.trim() ?? "";
    const rawAp      = cols[COL_TRABALHADORES_AP]?.trim() ?? "";
    const dataAtual  = cols[COL_DATA_ATUALIZACAO]?.trim() ?? "";
    const obs        = cols[COL_OBSERVACOES]?.trim() ?? "";

    if (!dataRef) continue;

    const period = dataRef; // já no formato "YYYY-QN" no CSV
    const periodYear = yearOfQuarter(period);
    if (periodYear === null) continue; // linha não reconhecida

    if (lastPeriod === null || period > lastPeriod) lastPeriod = period;

    const dims: Record<string, string> = {};
    if (dataAtual) dims["data_atualizacao"] = dataAtual;
    if (obs) dims["observacoes"] = obs;

    const dimsOrNull = Object.keys(dims).length > 0 ? dims : null;

    valuesNac.push({
      indicatorId: INDICATOR_POP.id,
      regionCode: "PT",
      region: "Portugal",
      period,
      periodYear,
      category: "",
      value: parseNum(rawNac),
      dims: dimsOrNull,
    });

    valuesAp.push({
      indicatorId: INDICATOR_AP.id,
      regionCode: "PT",
      region: "Portugal",
      period,
      periodYear,
      category: "",
      value: parseNum(rawAp),
      dims: dimsOrNull,
    });
  }

  // Actualizar lastPeriod nos metadados dos indicadores
  const indNac: Indicator = { ...INDICATOR_POP, lastPeriod };
  const indAp: Indicator  = { ...INDICATOR_AP,  lastPeriod };

  return [
    { indicator: indNac, values: valuesNac },
    { indicator: indAp,  values: valuesAp  },
  ];
}
