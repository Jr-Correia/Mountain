import { describe, expect, it } from "bun:test";
import { listFamilyIndicatorSlices } from "../src/repo/indicator-slices";
import { workbenchSlices } from "../src/analysis/workbench";

describe("indicator-slices", () => {
  it("família óbitos @ Águeda funde ondas no mesmo concelho+categoria", async () => {
    const fields = await import("../src/analysis/workbench").then((m) =>
      m.listWorkbenchFields({ theme: "População", geo: "muni", geocod: "0101", q: "óbitos", limit: 30 }),
    );
    const obitos = fields.find((f) => f.id.includes("@family") && /óbito/i.test(f.label));
    if (!obitos) return;

    const { slices } = await workbenchSlices(obitos.id, { geo: "muni", geocod: "0101" });
    if (slices.length === 0) return;

    const hm = slices.filter((s) => /ambos sexos/i.test(s.label) || s.category === "HM");
    if (hm.length === 0) return;
    expect(hm.length).toBe(1);
    expect(hm[0]!.years).toBeGreaterThan(10);
    expect(slices.every((s) => !/arouca/i.test(s.label))).toBe(true);
    expect(slices.every((s) => !/^\d{7,}/.test(s.label.split(" · ")[0] ?? ""))).toBe(true);
  });

  it("listFamilyIndicatorSlices funde códigos regionais distintos do mesmo geocod", async () => {
    const slices = await listFamilyIndicatorSlices("ine:0006896", { geo: "pais" }, 200);
    const admin = slices.find(
      (s) => /administra.*defesa/i.test(s.category) && s.category.includes("100 - 249"),
    );
    if (!admin) return;
    expect(admin.from).toBeLessThanOrEqual(2002);
    expect(admin.to).toBeGreaterThanOrEqual(2023);
  });
});
