const BASE = "http://localhost:3001";
const j = async (p: string) => (await fetch(BASE + p)).json();

console.log("health:", JSON.stringify(await j("/health")));
console.log("contratos:", (await j("/contracts?limit=1") as any).total);
console.log("sinais:", (await j("/signals") as any).length);
console.log("eventos:", (await j("/events/stats") as any).reduce((a: number, s: any) => a + s.count, 0));

const ents = await j("/entities?sort=contractorValue&limit=5") as any;
console.log("\nentidades:", ents.total);
for (const e of ents.items.slice(0, 5))
  console.log(`  ${e.name?.slice(0, 40)} (NIF ${e.nif ?? "-"}) — adjudicatário ${(e.asContractorValue / 1e6).toFixed(1)}M€ em ${e.asContractorCount} contratos`);

// interligação entidade -> contratos (por NIF)
const top = ents.items[0];
if (top) {
  const ec = await j(`/entities/${encodeURIComponent(top.id)}/contracts`) as any;
  console.log(`\ninterligação: ${ec.entity.name?.slice(0, 40)} -> ${ec.contracts.length} contratos ligados por NIF`);
}
