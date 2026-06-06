/**
 * Testa o mapper puro do Arquivo.pt contra um fixture REAL
 * (capturado de https://arquivo.pt/textsearch em 2026-06-05).
 * Sem rede, sem BD — só lógica de transformação.
 */

import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import {
  mapArquivoItem,
  mapArquivoResponse,
  domainOf,
  dateOfTstamp,
  snapshotId,
  type ArquivoResponse,
} from "../src/sources/arquivo-pt/parse";

const FIXTURE = JSON.parse(
  readFileSync(join(import.meta.dir, "fixtures/arquivo-sample.json"), "utf-8"),
) as ArquivoResponse;

describe("helpers puros", () => {
  it("domainOf remove www. e esquema", () => {
    expect(domainOf("http://www.cm-porto.pt/")).toBe("cm-porto.pt");
    expect(domainOf("https://CM-Lisboa.pt/path?x=1")).toBe("cm-lisboa.pt");
  });

  it("domainOf tolera lixo → null", () => {
    expect(domainOf(null)).toBeNull();
    expect(domainOf("")).toBeNull();
  });

  it("dateOfTstamp converte YYYYMMDDhhmmss → ISO", () => {
    expect(dateOfTstamp("20180719091546")).toBe("2018-07-19");
  });

  it("dateOfTstamp rejeita inválido", () => {
    expect(dateOfTstamp("xx")).toBeNull();
    expect(dateOfTstamp(null)).toBeNull();
    expect(dateOfTstamp("20181399000000")).toBeNull(); // mês 13
  });

  it("snapshotId é determinístico (sha256(digest|tstamp) truncado)", () => {
    const expected = createHash("sha256")
      .update("abc|20180719091546")
      .digest("hex")
      .slice(0, 32);
    expect(snapshotId("abc", "20180719091546")).toBe(expected);
    expect(snapshotId("abc", "20180719091546")).toHaveLength(32);
  });
});

describe("mapArquivoItem — fixture real", () => {
  const first = FIXTURE.response_items![0];
  const snap = mapArquivoItem(first, "ajuste direto câmara municipal")!;

  it("mapeia o primeiro item sem perder campos chave", () => {
    expect(snap.originalUrl).toBe("http://www.cm-porto.pt/");
    expect(snap.domain).toBe("cm-porto.pt");
    expect(snap.tstamp).toBe("20180719091546");
    expect(snap.snapshotDate).toBe("2018-07-19");
    expect(snap.archiveUrl).toContain("/wayback/20180719091546/");
    expect(snap.digest).toBe("b4308ae5ac59b809c4c1403a495e2303");
    expect(snap.mimeType).toBe("text/html");
    expect(snap.extractedTextUrl).toContain("textextracted");
    expect(snap.screenshotUrl).toContain("screenshot");
    expect(snap.query).toBe("ajuste direto câmara municipal");
  });

  it("id é o snapshotId(digest, tstamp)", () => {
    expect(snap.id).toBe(snapshotId(first.digest, first.tstamp));
  });

  it("raw preserva o item integral", () => {
    expect(snap.raw).toHaveProperty("fileName");
    expect(snap.raw).toHaveProperty("collection");
  });

  it("descarta item sem originalURL ou tstamp", () => {
    expect(mapArquivoItem({ tstamp: "20200101000000" })).toBeNull();
    expect(mapArquivoItem({ originalURL: "http://x.pt" })).toBeNull();
  });
});

describe("mapArquivoResponse — fixture real", () => {
  const { snapshots, nextPage } = mapArquivoResponse(FIXTURE, "ajuste direto");

  it("mapeia os 5 itens do fixture", () => {
    expect(snapshots).toHaveLength(5);
  });

  it("todos têm id, originalUrl e tstamp", () => {
    for (const s of snapshots) {
      expect(s.id).toHaveLength(32);
      expect(s.originalUrl).toBeTruthy();
      expect(s.tstamp).toMatch(/^\d{14}$/);
    }
  });

  it("ids são únicos (digest+tstamp distintos no fixture)", () => {
    const ids = new Set(snapshots.map((s) => s.id));
    expect(ids.size).toBe(5);
  });

  it("extrai next_page para paginação", () => {
    expect(nextPage).toContain("offset=5");
  });

  it("tolera resposta vazia", () => {
    expect(mapArquivoResponse({}).snapshots).toEqual([]);
    expect(mapArquivoResponse({ response_items: [] }).snapshots).toEqual([]);
  });
});
