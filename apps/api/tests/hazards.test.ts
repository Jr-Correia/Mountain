/**
 * Testes das funções PURAS de hazards.ts (sem acesso a DB).
 * Testam: bucketByMonth, rankByCount, rankByMetric, bucketByYear.
 */

import { test, expect } from "bun:test";
import {
  bucketByMonth,
  rankByCount,
  rankByMetric,
  bucketByYear,
  type RegionBucket,
} from "../src/analysis/hazards";

// ---------------------------------------------------------------------------
// bucketByMonth
// ---------------------------------------------------------------------------

test("bucketByMonth: devolve sempre 12 baldes", () => {
  const result = bucketByMonth([]);
  expect(result.length).toBe(12);
  expect(result[0].month).toBe(1);
  expect(result[11].month).toBe(12);
});

test("bucketByMonth: contagem correta por mês", () => {
  const rows = [
    { occurred_at: "2017-06-17T00:00:00Z", metric_value: 64 },
    { occurred_at: "2017-06-20T00:00:00Z", metric_value: null },
    { occurred_at: "2003-08-01T00:00:00Z", metric_value: 425000 },
    { occurred_at: "1755-11-01T09:40:00Z", metric_value: null },
  ];
  const result = bucketByMonth(rows);

  expect(result[5].month).toBe(6);
  expect(result[5].count).toBe(2); // junho: 2 eventos
  expect(result[7].month).toBe(8);
  expect(result[7].count).toBe(1); // agosto: 1 evento
  expect(result[10].month).toBe(11);
  expect(result[10].count).toBe(1); // novembro: 1 evento (1755)
});

test("bucketByMonth: soma metric_value só onde não é null", () => {
  const rows = [
    { occurred_at: "2017-06-17T00:00:00Z", metric_value: 64 },
    { occurred_at: "2017-06-20T00:00:00Z", metric_value: null },
  ];
  const result = bucketByMonth(rows);

  // Junho: 2 ocorrências, total_metric = 64 (o null não soma)
  expect(result[5].count).toBe(2);
  expect(result[5].total_metric).toBe(64);
});

test("bucketByMonth: ignora linhas com occurred_at null ou inválido", () => {
  const rows = [
    { occurred_at: null, metric_value: 100 },
    { occurred_at: "não-é-data", metric_value: 200 },
    { occurred_at: "2003-08-01T00:00:00Z", metric_value: 425000 },
  ];
  const result = bucketByMonth(rows);
  const total = result.reduce((s, b) => s + b.count, 0);
  expect(total).toBe(1); // só o evento de agosto
});

test("bucketByMonth: meses sem eventos têm count=0 e total_metric=null", () => {
  const rows = [{ occurred_at: "2003-08-01T00:00:00Z", metric_value: 425000 }];
  const result = bucketByMonth(rows);

  const janeiro = result[0];
  expect(janeiro.count).toBe(0);
  expect(janeiro.total_metric).toBeNull();
});

// ---------------------------------------------------------------------------
// rankByCount
// ---------------------------------------------------------------------------

const SAMPLE_BUCKETS: RegionBucket[] = [
  { region: "Lisboa",   district: "Lisboa",   municipality: null, count: 10, total_metric: 5000 },
  { region: "Leiria",   district: "Leiria",   municipality: null, count: 25, total_metric: 120000 },
  { region: "Algarve",  district: "Faro",     municipality: null, count: 5,  total_metric: null },
  { region: "Centro",   district: null,        municipality: null, count: 18, total_metric: 80000 },
  { region: "Açores",   district: "Horta",    municipality: null, count: 8,  total_metric: null },
];

test("rankByCount: ordena corretamente por contagem decrescente", () => {
  const result = rankByCount(SAMPLE_BUCKETS, 3);
  expect(result.length).toBe(3);
  expect(result[0].region).toBe("Leiria");   // 25
  expect(result[1].region).toBe("Centro");   // 18
  expect(result[2].region).toBe("Lisboa");   // 10
});

test("rankByCount: respeita o limite", () => {
  expect(rankByCount(SAMPLE_BUCKETS, 2).length).toBe(2);
  expect(rankByCount(SAMPLE_BUCKETS, 100).length).toBe(SAMPLE_BUCKETS.length);
});

test("rankByCount: não muta o array original", () => {
  const original = [...SAMPLE_BUCKETS];
  rankByCount(SAMPLE_BUCKETS, 3);
  expect(SAMPLE_BUCKETS[0].region).toBe(original[0].region);
});

// ---------------------------------------------------------------------------
// rankByMetric
// ---------------------------------------------------------------------------

test("rankByMetric: ordena por total_metric decrescente (nulls last)", () => {
  const result = rankByMetric(SAMPLE_BUCKETS, 5);
  expect(result[0].region).toBe("Leiria");   // 120000
  expect(result[1].region).toBe("Centro");   // 80000
  expect(result[2].region).toBe("Lisboa");   // 5000
  // Algarve e Açores têm null → tratados como 0
});

test("rankByMetric: respeita limite", () => {
  expect(rankByMetric(SAMPLE_BUCKETS, 1).length).toBe(1);
  expect(rankByMetric(SAMPLE_BUCKETS, 1)[0].region).toBe("Leiria");
});

// ---------------------------------------------------------------------------
// bucketByYear
// ---------------------------------------------------------------------------

test("bucketByYear: agrupa por ano corretamente", () => {
  const rows = [
    { occurred_at: "2003-08-01T00:00:00Z", metric_value: 425000 },
    { occurred_at: "2005-08-01T00:00:00Z", metric_value: 339000 },
    { occurred_at: "2017-06-17T00:00:00Z", metric_value: 64 },
    { occurred_at: "2017-10-15T00:00:00Z", metric_value: 49 },
  ];
  const result = bucketByYear(rows);

  expect(result.length).toBe(3);
  const r2017 = result.find((r) => r.year === 2017);
  expect(r2017?.count).toBe(2);
  expect(r2017?.total_metric).toBe(113); // 64 + 49
});

test("bucketByYear: ordena por ano ascendente", () => {
  const rows = [
    { occurred_at: "2017-06-17T00:00:00Z", metric_value: 64 },
    { occurred_at: "1755-11-01T09:40:00Z", metric_value: null },
    { occurred_at: "2003-08-01T00:00:00Z", metric_value: 425000 },
  ];
  const result = bucketByYear(rows);
  expect(result[0].year).toBe(1755);
  expect(result[1].year).toBe(2003);
  expect(result[2].year).toBe(2017);
});

test("bucketByYear: ignora linhas com occurred_at null", () => {
  const rows = [
    { occurred_at: null, metric_value: 100 },
    { occurred_at: "2003-08-01T00:00:00Z", metric_value: 425000 },
  ];
  const result = bucketByYear(rows);
  expect(result.length).toBe(1);
  expect(result[0].year).toBe(2003);
});

test("bucketByYear: total_metric permanece null quando todas as linhas do ano têm null", () => {
  const rows = [
    { occurred_at: "1755-11-01T09:40:00Z", metric_value: null },
    { occurred_at: "1755-12-01T00:00:00Z", metric_value: null },
  ];
  const result = bucketByYear(rows);
  expect(result[0].total_metric).toBeNull();
});
