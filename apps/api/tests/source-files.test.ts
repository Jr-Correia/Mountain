import { describe, expect, it, test, beforeEach, afterAll } from "bun:test";
import { sourceFilePath, recordSourceFile, listSourceFiles, archiveRaw } from "../src/repo/source-files";
import { resetSourceFiles } from "./helpers/db";
import { readFile, rm } from "node:fs/promises";

beforeEach(async () => { await resetSourceFiles(); });

describe("sourceFilePath", () => {
  const now = new Date("2026-06-04T10:00:00Z");
  it("usa data/raw/<source>/<YYYY-MM-DD>/<ficheiro>", () => {
    expect(sourceFilePath("DRE", "dump.sqlite", now)).toBe("data/raw/dre/2026-06-04/dump.sqlite");
  });
  it("normaliza o source para slug seguro (minúsculas, sem espaços)", () => {
    expect(sourceFilePath("Fundos EU", "prr.csv", now)).toBe("data/raw/fundos-eu/2026-06-04/prr.csv");
  });
  it("sanitiza o nome do ficheiro removendo separadores de caminho", () => {
    expect(sourceFilePath("DRE", "../../etc/passwd", now)).toBe("data/raw/dre/2026-06-04/etcpasswd");
  });
});

test("recordSourceFile insere e listSourceFiles devolve por fonte", async () => {
  await recordSourceFile({
    source: "DRE", kind: "dump-sqlite", url: "https://dre.tretas.org/dump.sqlite",
    path: "data/raw/dre/2026-06-04/dump.sqlite", sha256: "abc123", bytes: 1234, meta: { note: "teste" },
  });
  const rows = await listSourceFiles("DRE");
  expect(rows.length).toBe(1);
  expect(rows[0].path).toBe("data/raw/dre/2026-06-04/dump.sqlite");
  expect(rows[0].sha256).toBe("abc123");
  expect(Number(rows[0].bytes)).toBe(1234);
});

afterAll(async () => {
  await rm("data/raw/teste", { recursive: true, force: true });
});

test("archiveRaw escreve o ficheiro, calcula sha256 e regista a linha", async () => {
  await resetSourceFiles();
  const bytes = Buffer.from("conteúdo cru de teste", "utf8");
  const now = new Date("2026-06-04T10:00:00Z");
  const { id, path, sha256 } = await archiveRaw(
    { source: "teste", kind: "txt", url: "https://exemplo.pt/x.txt", fileName: "x.txt" }, bytes, now);
  expect(path).toBe("data/raw/teste/2026-06-04/x.txt");
  expect(sha256).toBe("af165ccd575ab8da959f048558c5c7f94f5edd57e8b0b28b2b724ec223a0c8ff");
  expect((await readFile(path)).toString("utf8")).toBe("conteúdo cru de teste");
  const rows = await listSourceFiles("teste");
  expect(rows.length).toBe(1);
  expect(Number(rows[0].id)).toBe(id);
  expect(rows[0].sha256).toBe(sha256);
  expect(Number(rows[0].bytes)).toBe(bytes.length);
});
