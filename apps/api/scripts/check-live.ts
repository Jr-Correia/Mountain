const BASE = "http://localhost:3001";
const j = async (p: string) => (await fetch(BASE + p)).json();

const total = (await j("/contracts?limit=1") as any).total;
console.log("total contratos:", total);

const signals = (await j("/signals")) as any[];
console.log("\nsinais:", signals.length);
for (const s of signals.slice(0, 8))
  console.log(`  [${s.severity}] ${s.type}: ${(s.totalValue / 1000).toFixed(0)}k€ — ${s.description.slice(0, 90)}`);

const coal = (await j("/coalitions")) as any[];
console.log("\ncoligações:", coal.length);
for (const c of coal.slice(0, 5))
  console.log(`  ${c.contractorCount} empresas × ${c.authorityCount} entidades — ${(c.totalValue / 1000).toFixed(0)}k€ (score ${c.score}) :: ${c.contractors.slice(0, 3).join(", ")}`);
