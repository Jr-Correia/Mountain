/**
 * Round-trip DB para upsertWebArchiveSnapshots.
 * Cobre: insert, idempotência, update, campos nulos, array vazio, jsonb.
 */
import { test, expect, describe, beforeEach } from "bun:test";
import { resetWebArchive } from "./helpers/db";
import {
  upsertWebArchiveSnapshots,
  countWebArchiveSnapshots,
  type WebArchiveSnapshot,
} from "../src/repo/web-archive";
import { sql } from "../src/db/client";

const mkSnap = (over: Partial<WebArchiveSnapshot> = {}): WebArchiveSnapshot => ({
  id: "abc123def456abc123def456abc12300",
  originalUrl: "http://www.cm-porto.pt/",
  domain: "cm-porto.pt",
  archiveUrl: "https://arquivo.pt/wayback/20180719091546/http://www.cm-porto.pt/",
  tstamp: "20180719091546",
  snapshotDate: "2018-07-19",
  title: "Câmara Municipal do Porto",
  snippet: "Ajuste Direto para ...",
  extractedTextUrl: "https://arquivo.pt/textextracted?m=...",
  screenshotUrl: "https://arquivo.pt/screenshot?url=...",
  digest: "b4308ae5ac59b809c4c1403a495e2303",
  mimeType: "text/html",
  query: "ajuste direto",
  raw: { fileName: "WEB-x.arquivo.pt", collection: "AWP27" },
  ...over,
});

describe("upsertWebArchiveSnapshots — round-trip DB", () => {
  beforeEach(async () => {
    await resetWebArchive();
  });

  test("insere 2 snapshots e devolve a contagem correcta", async () => {
    const n = await upsertWebArchiveSnapshots([
      mkSnap({ id: "id-a".padEnd(32, "0") }),
      mkSnap({ id: "id-b".padEnd(32, "0") }),
    ]);
    expect(n).toBe(2);
    expect(await countWebArchiveSnapshots()).toBe(2);
  });

  test("dedupe por id dentro do lote", async () => {
    const n = await upsertWebArchiveSnapshots([
      mkSnap({ id: "dup".padEnd(32, "0") }),
      mkSnap({ id: "dup".padEnd(32, "0"), title: "outro" }),
    ]);
    expect(n).toBe(1);
    expect(await countWebArchiveSnapshots()).toBe(1);
  });

  test("upsert é idempotente — segunda chamada não duplica", async () => {
    const s = mkSnap({ id: "idem".padEnd(32, "0") });
    await upsertWebArchiveSnapshots([s]);
    await upsertWebArchiveSnapshots([s]);
    expect(await countWebArchiveSnapshots()).toBe(1);
  });

  test("actualiza campos num segundo upsert", async () => {
    await upsertWebArchiveSnapshots([mkSnap({ id: "upd".padEnd(32, "0"), title: "antigo" })]);
    await upsertWebArchiveSnapshots([mkSnap({ id: "upd".padEnd(32, "0"), title: "novo" })]);
    const [row] = await sql`SELECT title FROM web_archive_snapshots WHERE id = ${"upd".padEnd(32, "0")}`;
    expect(row.title).toBe("novo");
  });

  test("lê de volta todos os campos críticos + jsonb", async () => {
    await upsertWebArchiveSnapshots([mkSnap()]);
    const [row] = await sql`SELECT * FROM web_archive_snapshots WHERE id = 'abc123def456abc123def456abc12300'`;
    expect(row.original_url).toBe("http://www.cm-porto.pt/");
    expect(row.domain).toBe("cm-porto.pt");
    expect(row.tstamp).toBe("20180719091546");
    expect(row.snapshot_date.toISOString().slice(0, 10)).toBe("2018-07-19");
    expect(row.digest).toBe("b4308ae5ac59b809c4c1403a495e2303");
    expect(row.mime_type).toBe("text/html");
    expect(row.query).toBe("ajuste direto");
    expect(row.raw).toMatchObject({ collection: "AWP27" });
  });

  test("campos nulos são aceites (domain/snapshot_date null)", async () => {
    const n = await upsertWebArchiveSnapshots([
      mkSnap({ id: "nul".padEnd(32, "0"), domain: null, snapshotDate: null, digest: null }),
    ]);
    expect(n).toBe(1);
    const [row] = await sql`SELECT domain, snapshot_date, digest FROM web_archive_snapshots WHERE id = ${"nul".padEnd(32, "0")}`;
    expect(row.domain).toBeNull();
    expect(row.snapshot_date).toBeNull();
    expect(row.digest).toBeNull();
  });

  test("array vazio devolve 0", async () => {
    expect(await upsertWebArchiveSnapshots([])).toBe(0);
  });
});
