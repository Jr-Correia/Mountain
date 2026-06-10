/** Verificação nacional: famílias/histórico em vários concelhos + país. */
import { listWorkbenchFields, workbenchThemes, composeWorkbench } from "../src/analysis/workbench";

const MUNIS = [
  ["1106", "Lisboa"],
  ["1312", "Porto"],
  ["0305", "Braga"],
  ["0805", "Faro"],
  ["1812", "Viseu"],
  ["0406", "Bragança"],
  ["3001", "Funchal"],
  ["4501", "Ponta Delgada"],
  ["0921", "Mação (pequeno)"],
] as const;

// País
{
  const t0 = Date.now();
  const f = await listWorkbenchFields({ theme: "População", geo: "pais", limit: 900 });
  const fam = f.filter((x) => x.id.includes("@family"));
  const multi = fam.filter((x) => (x.familySpan?.years ?? 0) >= 2);
  console.log(`PAÍS População: ${f.length} campos, ${fam.length} @family (${multi.length} c/ 2+ anos) em ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

for (const [g, nome] of MUNIS) {
  const t0 = Date.now();
  const f = await listWorkbenchFields({ theme: "População", geo: "muni", geocod: g, limit: 900 });
  const fam = f.filter((x) => x.id.includes("@family"));
  const multi = fam.filter((x) => (x.familySpan?.years ?? 0) >= 2);
  const dt = ((Date.now() - t0) / 1000).toFixed(1);
  // compose da 1.ª família para garantir que funde histórico
  let pts = "-";
  const probe = fam.find((x) => (x.familySpan?.years ?? 0) >= 2);
  if (probe) {
    const r = await composeWorkbench([probe.id.split("|")[0]!], { geo: "muni", geocod: g });
    pts = String(r.series[0]?.points?.length ?? 0);
  }
  console.log(`${g} ${nome}: ${f.length} campos, ${fam.length} @family (${multi.length} multi-ano), compose 1ª família=${pts} pts, ${dt}s`);
}

// Temas (mede caminho mais pesado)
const t1 = Date.now();
const th = await workbenchThemes({ geo: "muni", geocod: "1106" });
console.log(`Lisboa themes: ${th.length} em ${((Date.now() - t1) / 1000).toFixed(1)}s`);

process.exit(0);
