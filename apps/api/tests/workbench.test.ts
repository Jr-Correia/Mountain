import { describe, expect, it } from "bun:test";
import { composeWorkbench, listWorkbenchFields } from "../src/analysis/workbench";

describe("workbench", () => {
  it("lista campos incluindo contratos", async () => {
    const f = await listWorkbenchFields({ q: "contratos" });
    expect(f.some((x) => x.id === "contracts:total_value")).toBe(true);
  });

  it("compõe duas séries alinhadas por ano", async () => {
    const fields = await listWorkbenchFields({ q: "despesa" });
    const ind = (await listWorkbenchFields()).find((x) => x.id.startsWith("ind:"));
    const ids = ["contracts:total_value", ...(ind ? [ind.id] : [])];
    const r = await composeWorkbench(ids);
    expect(r.series.length).toBeGreaterThan(0);
    expect(r.aligned.length).toBeGreaterThan(0);
    expect(r.aligned[0]).toHaveProperty("year");
  });
});
