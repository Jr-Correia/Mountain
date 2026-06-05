/**
 * Round-trip DB do repositório parliamentary_attendance.
 * A migração 038 é aplicada automaticamente em mountain_test (tests/setup.ts).
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetParliamentaryAttendance } from "./helpers/db";
import {
  upsertParliamentaryAttendance,
  type ParliamentaryAttendance,
} from "../src/repo/parliamentary-attendance";
import { sql } from "../src/db/client";

const mk = (over: Partial<ParliamentaryAttendance> = {}): ParliamentaryAttendance => ({
  id: "parl-presenca:XVII:376699:7489",
  legislatura: "XVII",
  sessionDate: "2026-06-03",
  sessionId: "376699",
  sessionType: "Ordinária",
  deputyId: "7489",
  deputyName: "Adriana Rodrigues",
  party: "PSD",
  status: "presente",
  reason: null,
  raw: { source: "parlamento.pt/DetalheReuniaoPlenaria", deputy_id: "7489" },
  ...over,
});

describe("upsertParliamentaryAttendance — round-trip DB", () => {
  beforeEach(async () => {
    await resetParliamentaryAttendance();
  });

  test("insere 2 presenças e devolve a contagem", async () => {
    const n = await upsertParliamentaryAttendance([
      mk({ id: "a:1", deputyId: "7489", deputyName: "Adriana Rodrigues" }),
      mk({
        id: "a:2",
        deputyId: "817",
        deputyName: "Alfredo Maia",
        party: "PCP",
        status: "falta_injustificada",
      }),
    ]);
    expect(n).toBe(2);
    const [c] = await sql`SELECT count(*)::int AS n FROM parliamentary_attendance`;
    expect(c.n).toBe(2);
  });

  test("upsert idempotente — segunda chamada não duplica", async () => {
    const r = mk({ id: "a:idem" });
    await upsertParliamentaryAttendance([r]);
    await upsertParliamentaryAttendance([r]);
    const [c] = await sql`SELECT count(*)::int AS n FROM parliamentary_attendance`;
    expect(c.n).toBe(1);
  });

  test("dedupe por id dentro do lote", async () => {
    const n = await upsertParliamentaryAttendance([
      mk({ id: "a:dup", status: "presente" }),
      mk({ id: "a:dup", status: "falta_injustificada" }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT status FROM parliamentary_attendance WHERE id = 'a:dup'`;
    // a última do lote vence (Map preserva a última inserção)
    expect(row.status).toBe("falta_injustificada");
  });

  test("actualiza o estado num segundo upsert", async () => {
    await upsertParliamentaryAttendance([mk({ id: "a:upd", status: "presente" })]);
    await upsertParliamentaryAttendance([mk({ id: "a:upd", status: "ausencia_missao" })]);
    const [row] = await sql`SELECT status FROM parliamentary_attendance WHERE id = 'a:upd'`;
    expect(row.status).toBe("ausencia_missao");
  });

  test("lê de volta todos os campos críticos (incl. tipos date/jsonb)", async () => {
    await upsertParliamentaryAttendance([mk({ id: "a:full", reason: "Em representação" })]);
    const [row] = await sql`SELECT * FROM parliamentary_attendance WHERE id = 'a:full'`;
    expect(row.legislatura).toBe("XVII");
    expect(row.session_date.toISOString().slice(0, 10)).toBe("2026-06-03");
    expect(row.session_id).toBe("376699");
    expect(row.session_type).toBe("Ordinária");
    expect(row.deputy_id).toBe("7489");
    expect(row.deputy_name).toBe("Adriana Rodrigues");
    expect(row.party).toBe("PSD");
    expect(row.status).toBe("presente");
    expect(row.reason).toBe("Em representação");
    expect(row.raw).toMatchObject({ source: "parlamento.pt/DetalheReuniaoPlenaria" });
  });

  test("agrega absentismo por partido (consulta de valor)", async () => {
    await upsertParliamentaryAttendance([
      mk({ id: "p1", party: "PCP", status: "falta_injustificada" }),
      mk({ id: "p2", party: "PCP", status: "presente" }),
      mk({ id: "p3", party: "PS", status: "presente" }),
    ]);
    const rows = await sql`
      SELECT party, count(*) FILTER (WHERE status LIKE 'falta%')::int AS faltas
      FROM parliamentary_attendance
      GROUP BY party ORDER BY party`;
    const pcp = rows.find((r: any) => r.party === "PCP");
    expect(pcp.faltas).toBe(1);
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertParliamentaryAttendance([])).toBe(0);
  });
});
