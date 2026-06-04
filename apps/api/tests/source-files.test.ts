import { describe, expect, it } from "bun:test";
import { sourceFilePath } from "../src/repo/source-files";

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
