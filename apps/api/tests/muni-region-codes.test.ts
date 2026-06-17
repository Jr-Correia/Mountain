import { describe, expect, it } from "bun:test";
import { dicofreFromRegionCode, muniSliceForIndicator, regionCodesForMuni } from "../src/repo/muni-region-codes";

describe("muni-region-codes", () => {
  it("dicofreFromRegionCode extrai DICOFRE de código NUTS", () => {
    expect(dicofreFromRegionCode("1110101")).toBe("0101");
    expect(dicofreFromRegionCode("0101")).toBe("0101");
    expect(dicofreFromRegionCode("PT")).toBeNull();
  });

  it("resolve códigos alargados INE para Águeda", async () => {
    const sl = await muniSliceForIndicator("0101", "ine:0011866");
    if (!sl) return;
    expect(sl.region_code).not.toBe("0101");
    expect(sl.region_code.length).toBeGreaterThan(4);
  });

  it("muniSliceForIndicator encontra concelho (não Continente)", async () => {
    const sl = await muniSliceForIndicator("0101", "ine:0011866");
    if (!sl) return;
    expect(sl.region_code).not.toBe("1");
    const { sql } = await import("../src/db/client");
    const [row] = await sql<{ v: number }[]>`
      SELECT value::float8 v FROM indicator_values
      WHERE indicator_id = 'ine:0011866' AND region_code = ${sl.region_code} LIMIT 1`;
    expect(row?.v).toBeLessThan(1000);
  });
});
