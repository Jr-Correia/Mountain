import { test, expect, beforeEach } from "bun:test";
import { resetContracts } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { detectDerrapagem } from "../src/analysis/signals";
import { mapItems } from "../src/realtime/sources/news";
import type { Contract } from "../src/domain/contract";

const mk = (over: Partial<Contract>): Contract => ({
  id: "x", source: "t", publicationDate: "2024-01-01", signingDate: "2024-01-01",
  contractType: null, procedureType: "Ajuste Direto", contractingAuthority: "Câmara X",
  contractingAuthorityNif: null, contractor: "Empresa Y", contractorNif: null,
  objectDescription: "obj", cpv: null, valueEur: 100000, finalValueEur: null,
  priceChangeReason: null, executionLocation: null, raw: {}, ...over,
});

beforeEach(async () => { await resetContracts(); });

test("derrapagem deteta preço final >15% acima do contratual", async () => {
  await upsertContracts([
    mk({ id: "d1", valueEur: 100000, finalValueEur: 140000 }),
    mk({ id: "d2", valueEur: 100000, finalValueEur: 105000 }), // só +5%, não conta
  ]);
  const r = await detectDerrapagem();
  expect(r.length).toBe(1);
  expect(r[0].contractIds).toEqual(["d1"]);
});

test("notícia de corrupção é marcada como alerta", () => {
  const ev = mapItems(
    [
      { title: "Tribunal de Contas chumba ajuste direto por suspeita de corrupção", link: "http://x/1", pubDate: "Mon, 02 Jun 2026 10:00:00 +0000", description: "caso de fraude" },
      { title: "Bom tempo no fim de semana", link: "http://x/2", pubDate: "", description: "sol e calor" },
    ],
    { name: "RTP", source: "rtp.pt" }
  );
  expect(ev[0].type).toBe("alerta-corrupção");
  expect(ev[0].severity).toBe("laranja");
  expect(ev[1].type).toBe("notícia");
});
