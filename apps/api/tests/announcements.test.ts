import { test, expect, describe, beforeEach } from "bun:test";
import { parseAnnouncement } from "../src/sources/dados-gov/announcements";
import { upsertAnnouncements } from "../src/repo/announcements";
import { detectJanelaCurta } from "../src/analysis/signals";
import { resetAnnouncements } from "./helpers/db";

describe("parseAnnouncement", () => {
  test("mapeia um anúncio real (data DD/MM/YYYY, prazo, preço base)", () => {
    const a = parseAnnouncement({
      nAnuncio: "1/2026",
      IdIncm: "419938349",
      dataPublicacao: "02/01/2026",
      nifEntidade: "503093742",
      designacaoEntidade: "AdP - Águas de Portugal, SGPS, SA",
      descricaoAnuncio: "Aquisição de Seguros",
      tipoActo: "Anúncio de Alteração",
      modeloAnuncio: "Concurso público",
      PrecoBase: "318231.43",
      PrazoPropostas: 17,
      DataLimitePropostas: "19/01/2026",
      Ano: 2026,
      url: "https://x/y.pdf",
    });
    expect(a.id).toBe("419938349");
    expect(a.nAnuncio).toBe("1/2026");
    expect(a.publicationDate).toBe("2026-01-02"); // DD/MM/YYYY → ISO
    expect(a.deadlineDate).toBe("2026-01-19");
    expect(a.submissionDeadlineDays).toBe(17);
    expect(a.basePrice).toBe(318231.43);
    expect(a.procedureModel).toBe("Concurso público");
    expect(a.entityNif).toBe("503093742");
  });

  test("PrazoPropostas em falta → null", () => {
    const a = parseAnnouncement({ IdIncm: "1", PrecoBase: "" });
    expect(a.submissionDeadlineDays).toBeNull();
    expect(a.basePrice).toBeNull();
  });
});

describe("detectJanelaCurta", () => {
  beforeEach(async () => { await resetAnnouncements(); });

  test("concurso com prazo curto e negativo é sinalizado; prazo normal não", async () => {
    await upsertAnnouncements([
      parseAnnouncement({ IdIncm: "A1", nAnuncio: "1/2025", designacaoEntidade: "Câmara A", modeloAnuncio: "Concurso público", PrecoBase: "2000000", PrazoPropostas: 0, nifEntidade: "1" }),
      parseAnnouncement({ IdIncm: "A2", nAnuncio: "2/2025", designacaoEntidade: "Câmara B", modeloAnuncio: "Concurso público", PrecoBase: "500000", PrazoPropostas: -5, nifEntidade: "2" }),
      parseAnnouncement({ IdIncm: "A3", nAnuncio: "3/2025", designacaoEntidade: "Câmara C", modeloAnuncio: "Concurso público", PrecoBase: "500000", PrazoPropostas: 30, nifEntidade: "3" }),
    ]);
    const r = await detectJanelaCurta();
    expect(r.length).toBe(2); // os de 0 e -5 dias; o de 30 não
    // prazo negativo é o mais grave
    const neg = r.find((s) => s.description.includes("NEGATIVO"));
    expect(neg).toBeDefined();
    expect(neg!.score).toBeGreaterThanOrEqual(80);
  });
});
