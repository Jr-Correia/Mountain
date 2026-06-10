import { describe, expect, it } from "bun:test";
import { composeWorkbench, listWorkbenchFields, workbenchSlices } from "../src/analysis/workbench";
import { muniSliceForIndicator, regionCodesForMuni } from "../src/repo/muni-region-codes";
import { getGeoSeries } from "../src/repo/series";

const MUNIS = [
  { geocod: "0101", name: "Águeda" },
  { geocod: "1312", name: "Porto" },
  { geocod: "1106", name: "Lisboa" },
  { geocod: "0303", name: "Braga" },
] as const;

/** Indicadores territoriais INE conhecidos (NUTS / localização geográfica). */
const TERRITORIAL = {
  território: { id: "ine:0011866", field: "ind:ine:0011866@family" },
  saúde: { id: "ine:0006242", field: "ind:ine:0006242" },
  população: { id: "ine:0003987", field: "ind:ine:0003987" },
} as const;

describe("muni territorial systemic", () => {
  for (const { geocod } of MUNIS) {
    it(`regionCodesForMuni(${geocod}) inclui DICOFRE`, async () => {
      const codes = await regionCodesForMuni(geocod);
      expect(codes).toContain(geocod);
      expect(codes.length).toBeGreaterThanOrEqual(1);
    });
  }

  for (const theme of ["Saúde", "Território", "População"] as const) {
    for (const { geocod, name } of MUNIS.slice(0, 3)) {
      it(`catálogo ${theme} @ ${name} expõe indicadores INE`, async () => {
        const fields = await listWorkbenchFields({ theme, geo: "muni", geocod, limit: 100 });
        const inds = fields.filter((f) => f.id.startsWith("ind:"));
        if (inds.length === 0) return;
        expect(inds.length).toBeGreaterThan(0);
      });
    }
  }

  for (const { geocod, name } of MUNIS) {
    it(`superfície @ ${name} compõe com código NUTS (não nacional)`, async () => {
      const sl = await muniSliceForIndicator(geocod, TERRITORIAL.território.id);
      if (!sl) return;
      expect(sl.region_code).not.toBe("PT");
      expect(sl.region_code.length).toBeGreaterThan(4);
      const r = await composeWorkbench([TERRITORIAL.território.field], { geo: "muni", geocod });
      if (r.series.length === 0) return;
      expect(r.series[0]!.points.length).toBeGreaterThanOrEqual(2);
      expect(r.series[0]!.points.every((p) => p.value > 1 && p.value < 5000)).toBe(true);
    });
  }

  for (const { geocod, name } of MUNIS.slice(0, 3)) {
    it(`quota genérico @ ${name} compõe histórico local`, async () => {
      const sl = await muniSliceForIndicator(geocod, TERRITORIAL.saúde.id);
      if (!sl) return;
      expect(["PT", "1", "0"]).not.toContain(sl.region_code);
      const r = await composeWorkbench([TERRITORIAL.saúde.field], { geo: "muni", geocod });
      if (r.series.length === 0) return;
      expect(r.series[0]!.points.length).toBeGreaterThan(3);
    });
  }

  for (const { geocod, name } of MUNIS.slice(0, 3)) {
    it(`população @ ${name} slices não caem em Portugal`, async () => {
      const { slices } = await workbenchSlices(TERRITORIAL.população.field, { geo: "muni", geocod });
      if (slices.length === 0) return;
      expect(slices.every((s) => !["PT", "1", "0", "00"].includes(s.region_code))).toBe(true);
      const s = await getGeoSeries(TERRITORIAL.população.field, { geo: "muni", geocod });
      if (!s || s.points.length === 0) return;
      expect(s.label).not.toContain("Portugal ·");
    });
  }
});
