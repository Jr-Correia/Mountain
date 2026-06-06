// Testes unitários para parseReports — sem DB, sem rede.
// Fixture: HTML representativo da listagem do Tribunal de Contas.

import { describe, it, expect } from "bun:test";
import { parseReports } from "../src/sources/tribunal-contas/reports";

// ─── Fixtures HTML embutidas ──────────────────────────────────────────────────

// Simula uma tabela de listagem típica do SharePoint do tcontas.pt
const FIXTURE_TABLE = `
<html><body>
<table class="ms-listviewtable">
  <thead>
    <tr>
      <th>Número</th>
      <th>Título</th>
      <th>Data</th>
      <th>Entidade</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td>12/2023</td>
      <td><a href="/pt-pt/PresentacaoOrganizacao/RelatoriosPareceresAcordaos/Relatorios/Documents/2023/relat_12_2023.pdf">Auditoria ao INEM — Gestão dos Meios de Emergência Médica</a></td>
      <td>15/06/2023</td>
      <td>INEM — Instituto Nacional de Emergência Médica</td>
    </tr>
    <tr>
      <td>7/2022</td>
      <td><a href="/pt-pt/PresentacaoOrganizacao/RelatoriosPareceresAcordaos/Relatorios/Documents/2022/relat_7_2022.pdf">Auditoria Financeira à Câmara Municipal de Lisboa</a></td>
      <td>20/03/2022</td>
      <td>Câmara Municipal de Lisboa</td>
    </tr>
    <tr>
      <td>3/2024</td>
      <td><a href="/relatorios/2024/relat_3_2024.pdf">Parecer sobre a Conta Geral do Estado 2023</a></td>
      <td>2024-04-10</td>
      <td>Ministério das Finanças</td>
    </tr>
  </tbody>
</table>
</body></html>
`;

// Fixture com blocos div (estrutura alternativa)
const FIXTURE_DIVS = `
<html><body>
<div class="relatorio-item">
  <h3>Auditoria de Desempenho aos Serviços de Saúde</h3>
  <p>Relatório n.º 5/2021 — publicado a 10 de março de 2021</p>
  <a href="https://www.tcontas.pt/docs/relat_5_2021.pdf">Ver PDF</a>
</div>
<div class="relatorio-item">
  <h3>Relatório de Auditoria à Infraestruturas de Portugal</h3>
  <p>Nº 2/2020 — 2020-11-25</p>
  <a href="/docs/relat_2_2020.pdf">Download</a>
</div>
</body></html>
`;

// Fixture vazio / HTML sem registos
const FIXTURE_EMPTY = `<html><body><p>Sem resultados.</p></body></html>`;

// Fixture com campos em falta
const FIXTURE_SPARSE = `
<html><body>
<table>
  <tr>
    <td>Auditoria sem número nem data ao Serviço de Estrangeiros e Fronteiras</td>
    <td></td>
    <td></td>
  </tr>
</table>
</body></html>
`;

// Fixture com data por extenso
const FIXTURE_DATE_EXTENSO = `
<html><body>
<table>
  <tr>
    <td>22/2019</td>
    <td>Auditoria à ADSE — Sistema de Proteção Social da Função Pública publicada a 5 de novembro de 2019</td>
    <td>5 de novembro de 2019</td>
    <td>ADSE</td>
  </tr>
</table>
</body></html>
`;

// Fixture que replica a estrutura "tc-item" actual do tcontas.pt (2025).
// Dois itens: um relatório de auditoria e um parecer.
const FIXTURE_TC_ITEM = `
<html><body>
<div class="tc-items">
  <div class="tc-item">
    <article>
      <h4><a href="/pt-pt/ProdutosTC/Relatorios/RelatoriosAuditoria/Pages/Documentos/2025/relat_07_2025.pdf">1ª Secção<br/>Relatório nº 07/2025-FC<br/>de 2025-04-30</a></h4>
      <p>Auditoria ao Sistema de Gestão de Subvenções do IEFP</p>
      <footer>
        <span class="tc-date"><span>2025.05.20</span></span>
        <span class="tc-info">Auditoria Financeira</span>
      </footer>
    </article>
  </div>
  <div class="tc-item">
    <article>
      <h4><a href="/pt-pt/ProdutosTC/Relatorios/RelatoriosAuditoria/Pages/Documentos/2025/relat_08_2025.pdf">2ª Secção<br/>Relatório nº 08/2025<br/>de 2025-05-10</a></h4>
      <p>Auditoria de Desempenho ao Serviço Nacional de Saúde</p>
      <footer>
        <span class="tc-date"><span>2025.06.01</span></span>
        <span class="tc-info">Auditoria de Desempenho</span>
      </footer>
    </article>
  </div>
</div>
</body></html>
`;

// ─── Testes ───────────────────────────────────────────────────────────────────

describe("parseReports", () => {
  it("devolve [] para HTML vazio", () => {
    expect(parseReports("")).toEqual([]);
  });

  it("devolve [] para HTML sem registos", () => {
    expect(parseReports(FIXTURE_EMPTY)).toEqual([]);
  });

  it("extrai 3 registos da fixture de tabela", () => {
    const rows = parseReports(FIXTURE_TABLE);
    expect(rows.length).toBeGreaterThanOrEqual(3);
  });

  it("primeiro registo: id derivado do nº, campos corretos", () => {
    const rows = parseReports(FIXTURE_TABLE);
    const r = rows.find((r) => r.reportNum === "12/2023");
    expect(r).toBeDefined();
    expect(r!.id).toBe("tc:12-2023");
    expect(r!.title).toContain("INEM");
    expect(r!.date).toBe("2023-06-15");
    expect(r!.category).toBe("Auditoria");
    expect(r!.url).toContain("tcontas.pt");
  });

  it("segundo registo: auditoria financeira, entidade preenchida", () => {
    const rows = parseReports(FIXTURE_TABLE);
    const r = rows.find((r) => r.reportNum === "7/2022");
    expect(r).toBeDefined();
    expect(r!.date).toBe("2022-03-20");
    expect(r!.category).toBe("Auditoria Financeira");
  });

  it("terceiro registo: parecer, data em formato ISO", () => {
    const rows = parseReports(FIXTURE_TABLE);
    const r = rows.find((r) => r.reportNum === "3/2024");
    expect(r).toBeDefined();
    expect(r!.date).toBe("2024-04-10");
    expect(r!.category).toContain("Parecer");
  });

  it("extrai registos de divs (estratégia fallback)", () => {
    const rows = parseReports(FIXTURE_DIVS);
    expect(rows.length).toBeGreaterThanOrEqual(2);
    const r5 = rows.find((r) => r.reportNum === "5/2021");
    if (r5) {
      expect(r5.title).toContain("Saúde");
      expect(r5.date).toBe("2021-03-10");
      expect(r5.url).toContain("tcontas.pt");
      expect(r5.category).toContain("Auditoria");
    }
  });

  it("fixture sparse: devolve registo sem crashar", () => {
    const rows = parseReports(FIXTURE_SPARSE);
    expect(rows.length).toBeGreaterThanOrEqual(1);
    const r = rows[0];
    expect(r.id.length).toBeGreaterThan(0);
    expect(r.title.length).toBeGreaterThan(0);
    // id começa com "tc:"
    expect(r.id).toMatch(/^tc:/);
    expect(r.reportNum).toBeNull();
  });

  it("data por extenso em português é convertida corretamente", () => {
    const rows = parseReports(FIXTURE_DATE_EXTENSO);
    const r = rows.find((r) => r.reportNum === "22/2019");
    expect(r).toBeDefined();
    expect(r!.date).toBe("2019-11-05");
  });

  it("id é estável e único para registos distintos", () => {
    const rows = parseReports(FIXTURE_TABLE);
    const ids = rows.map((r) => r.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(rows.length);
  });

  it("todos os registos têm raw como objeto", () => {
    const rows = parseReports(FIXTURE_TABLE);
    for (const r of rows) {
      expect(typeof r.raw).toBe("object");
      expect(r.raw).not.toBeNull();
    }
  });

  it("url relativa é resolvida para URL absoluta do tcontas.pt", () => {
    const rows = parseReports(FIXTURE_TABLE);
    for (const r of rows) {
      if (r.url) expect(r.url).toMatch(/^https?:\/\//);
    }
  });

  describe("estratégia tc-item (estrutura actual 2025)", () => {
    it("extrai exactamente 2 registos da fixture tc-item", () => {
      const rows = parseReports(FIXTURE_TC_ITEM);
      expect(rows.length).toBe(2);
    });

    it("primeiro registo: título extraído do <p>, reportNum do h4, url absoluta", () => {
      const rows = parseReports(FIXTURE_TC_ITEM);
      const r = rows.find((r) => r.reportNum === "07/2025");
      expect(r).toBeDefined();
      expect(r!.title).toContain("IEFP");
      expect(r!.url).toMatch(/^https:\/\/www\.tcontas\.pt/);
    });

    it("data tc-date '2025.05.20' → ISO '2025-05-20'", () => {
      const rows = parseReports(FIXTURE_TC_ITEM);
      const r = rows.find((r) => r.reportNum === "07/2025");
      expect(r).toBeDefined();
      expect(r!.date).toBe("2025-05-20");
    });

    it("categoria vem do span.tc-info", () => {
      const rows = parseReports(FIXTURE_TC_ITEM);
      const r1 = rows.find((r) => r.reportNum === "07/2025");
      const r2 = rows.find((r) => r.reportNum === "08/2025");
      expect(r1!.category).toBe("Auditoria Financeira");
      expect(r2!.category).toBe("Auditoria de Desempenho");
    });

    it("segundo registo: data tc-date '2025.06.01' → ISO '2025-06-01'", () => {
      const rows = parseReports(FIXTURE_TC_ITEM);
      const r = rows.find((r) => r.reportNum === "08/2025");
      expect(r).toBeDefined();
      expect(r!.date).toBe("2025-06-01");
    });

    it("ids distintos para os dois registos", () => {
      const rows = parseReports(FIXTURE_TC_ITEM);
      expect(rows[0]!.id).not.toBe(rows[1]!.id);
    });
  });
});
