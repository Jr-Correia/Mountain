// Seed idempotente do pilar P0 — Poder político.
// Corre com: bun run apps/api/scripts/seed-power.ts

import { sql } from "../src/db/client";

// ─── PARTIDOS ───────────────────────────────────────────────────────────────

const parties = [
  { id: "PS",          name: "Partido Socialista",                  spectrum: "centro-esquerda", color: "#f44336" },
  { id: "PSD",         name: "Partido Social Democrata",             spectrum: "centro-direita",  color: "#f57c00" },
  { id: "CDS-PP",      name: "CDS – Partido Popular",                spectrum: "direita",         color: "#1565c0" },
  { id: "PCP",         name: "Partido Comunista Português",          spectrum: "esquerda",        color: "#c62828" },
  { id: "BE",          name: "Bloco de Esquerda",                    spectrum: "esquerda",        color: "#8e0000" },
  { id: "PEV",         name: "Os Verdes",                            spectrum: "esquerda",        color: "#2e7d32" },
  { id: "CH",          name: "Chega",                                spectrum: "direita",         color: "#283593" },
  { id: "IL",          name: "Iniciativa Liberal",                   spectrum: "centro-direita",  color: "#00acc1" },
  { id: "L",           name: "Livre",                                spectrum: "esquerda",        color: "#66bb6a" },
  { id: "PAN",         name: "Pessoas-Animais-Natureza",             spectrum: "centro-esquerda", color: "#00695c" },
  { id: "AD",          name: "Aliança Democrática (coligação PSD+CDS)", spectrum: "centro-direita", color: "#f57c00" },
  { id: "PPM",         name: "Partido Popular Monárquico",           spectrum: "direita",         color: "#6d4c41" },
  { id: "independente",name: "Independente",                         spectrum: "centro",          color: "#757575" },
];

for (const p of parties) {
  await sql`
    INSERT INTO parties (id, name, spectrum, color)
    VALUES (${p.id}, ${p.name}, ${p.spectrum}, ${p.color})
    ON CONFLICT (id) DO UPDATE SET
      name     = EXCLUDED.name,
      spectrum = EXCLUDED.spectrum,
      color    = EXCLUDED.color`;
}
console.log("partidos seed:", parties.length);

// ─── GOVERNOS CONSTITUCIONAIS ────────────────────────────────────────────────

// Numerais romanos → number constitucional
const ROMAN: Record<string, number> = {
  I:1, II:2, III:3, IV:4, V:5, VI:6, VII:7, VIII:8, IX:9, X:10,
  XI:11, XII:12, XIII:13, XIV:14, XV:15, XVI:16, XVII:17, XVIII:18,
  XIX:19, XX:20, XXI:21, XXII:22, XXIII:23, XXIV:24, XXV:25,
};

const governments: Array<{
  roman: string; pm: string; parties: string[];
  start: string; end: string | null;
}> = [
  { roman: "I",      pm: "Mário Soares",                    parties: ["PS"],                       start: "1976-07-23", end: "1978-01-30" },
  { roman: "II",     pm: "Mário Soares",                    parties: ["PS","CDS-PP"],              start: "1978-01-30", end: "1978-08-29" },
  { roman: "III",    pm: "Alfredo Nobre da Costa",          parties: ["independente"],             start: "1978-08-29", end: "1978-11-22" },
  { roman: "IV",     pm: "Carlos Mota Pinto",               parties: ["independente"],             start: "1978-11-22", end: "1979-08-01" },
  { roman: "V",      pm: "Maria de Lourdes Pintasilgo",     parties: ["independente"],             start: "1979-08-01", end: "1980-01-03" },
  { roman: "VI",     pm: "Francisco Sá Carneiro",           parties: ["PSD","CDS-PP","PPM"],       start: "1980-01-03", end: "1981-01-09" },
  { roman: "VII",    pm: "Francisco Pinto Balsemão",        parties: ["PSD","CDS-PP","PPM"],       start: "1981-01-09", end: "1981-09-04" },
  { roman: "VIII",   pm: "Francisco Pinto Balsemão",        parties: ["PSD","CDS-PP","PPM"],       start: "1981-09-04", end: "1983-06-09" },
  { roman: "IX",     pm: "Mário Soares",                    parties: ["PS","PSD"],                 start: "1983-06-09", end: "1985-11-06" },
  { roman: "X",      pm: "Aníbal Cavaco Silva",             parties: ["PSD"],                      start: "1985-11-06", end: "1987-08-17" },
  { roman: "XI",     pm: "Aníbal Cavaco Silva",             parties: ["PSD"],                      start: "1987-08-17", end: "1991-10-31" },
  { roman: "XII",    pm: "Aníbal Cavaco Silva",             parties: ["PSD"],                      start: "1991-10-31", end: "1995-10-28" },
  { roman: "XIII",   pm: "António Guterres",                parties: ["PS"],                       start: "1995-10-28", end: "1999-10-25" },
  { roman: "XIV",    pm: "António Guterres",                parties: ["PS"],                       start: "1999-10-25", end: "2002-04-06" },
  { roman: "XV",     pm: "José Manuel Durão Barroso",       parties: ["PSD","CDS-PP"],             start: "2002-04-06", end: "2004-07-17" },
  { roman: "XVI",    pm: "Pedro Santana Lopes",             parties: ["PSD","CDS-PP"],             start: "2004-07-17", end: "2005-03-12" },
  { roman: "XVII",   pm: "José Sócrates",                   parties: ["PS"],                       start: "2005-03-12", end: "2009-10-26" },
  { roman: "XVIII",  pm: "José Sócrates",                   parties: ["PS"],                       start: "2009-10-26", end: "2011-06-21" },
  { roman: "XIX",    pm: "Pedro Passos Coelho",             parties: ["PSD","CDS-PP"],             start: "2011-06-21", end: "2015-10-30" },
  { roman: "XX",     pm: "Pedro Passos Coelho",             parties: ["PSD","CDS-PP"],             start: "2015-10-30", end: "2015-11-26" },
  { roman: "XXI",    pm: "António Costa",                   parties: ["PS"],                       start: "2015-11-26", end: "2019-10-26" },
  { roman: "XXII",   pm: "António Costa",                   parties: ["PS"],                       start: "2019-10-26", end: "2022-03-30" },
  { roman: "XXIII",  pm: "António Costa",                   parties: ["PS"],                       start: "2022-03-30", end: "2024-04-02" },
  { roman: "XXIV",   pm: "Luís Montenegro",                 parties: ["AD"],                       start: "2024-04-02", end: "2025-06-05" },
  { roman: "XXV",    pm: "Luís Montenegro",                 parties: ["AD"],                       start: "2025-06-05", end: null },
];

for (const g of governments) {
  const num = ROMAN[g.roman]!;
  const id = `gov-${num}`;
  const name = `${g.roman} Governo Constitucional`;
  await sql`
    INSERT INTO governments (id, number, name, pm, parties, start_date, end_date)
    VALUES (${id}, ${num}, ${name}, ${g.pm}, ${g.parties}, ${g.start}, ${g.end})
    ON CONFLICT (id) DO UPDATE SET
      number     = EXCLUDED.number,
      name       = EXCLUDED.name,
      pm         = EXCLUDED.pm,
      parties    = EXCLUDED.parties,
      start_date = EXCLUDED.start_date,
      end_date   = EXCLUDED.end_date`;
}
console.log("governos seed:", governments.length);

// ─── PRESIDENTES DA REPÚBLICA ────────────────────────────────────────────────

// Apaga e recria por office=Presidente para evitar duplicados em re-runs.
// office_holders usa bigserial, por isso fazemos DELETE+INSERT condicionado.
const presidents: Array<{ name: string; start: string; end: string | null }> = [
  { name: "António Ramalho Eanes",  start: "1976-07-14", end: "1986-03-09" },
  { name: "Mário Soares",           start: "1986-03-09", end: "1996-03-09" },
  { name: "Jorge Sampaio",          start: "1996-03-09", end: "2006-03-09" },
  { name: "Aníbal Cavaco Silva",    start: "2006-03-09", end: "2016-03-09" },
  { name: "Marcelo Rebelo de Sousa",start: "2016-03-09", end: null         },
];

// Estratégia idempotente: apaga todos os registos com este office e reinseere.
await sql`DELETE FROM office_holders WHERE office = 'Presidente da República'`;
for (const p of presidents) {
  await sql`
    INSERT INTO office_holders (holder, office, start_date, end_date)
    VALUES (${p.name}, 'Presidente da República', ${p.start}, ${p.end})`;
}
console.log("presidentes seed:", presidents.length);

// ─── PRIMEIROS-MINISTROS ──────────────────────────────────────────────────────
// Um registo por governo, linked ao government_id correspondente.

await sql`DELETE FROM office_holders WHERE office = 'Primeiro-Ministro'`;
for (const g of governments) {
  const num = ROMAN[g.roman]!;
  const govId = `gov-${num}`;
  // Determinar partido do PM (primeiro da lista de partidos do governo, salvo independente)
  const pmParty = g.parties[0] ?? null;
  await sql`
    INSERT INTO office_holders (holder, office, start_date, end_date, government_id, party)
    VALUES (${g.pm}, 'Primeiro-Ministro', ${g.start}, ${g.end}, ${govId}, ${pmParty})`;
}
console.log("primeiros-ministros seed:", governments.length);

// ─── MINISTROS DAS FINANÇAS ───────────────────────────────────────────────────

const finMins: Array<{ name: string; start: string; end: string | null; govIds: string[] }> = [
  { name: "Vítor Gaspar",               start: "2011-06-21", end: "2013-07-24", govIds: ["gov-19"] },
  { name: "Maria Luís Albuquerque",     start: "2013-07-24", end: "2015-11-26", govIds: ["gov-19"] },
  { name: "Mário Centeno",              start: "2015-11-26", end: "2020-06-15", govIds: ["gov-21","gov-22"] },
  { name: "João Leão",                  start: "2020-06-15", end: "2022-03-30", govIds: ["gov-22"] },
  { name: "Fernando Medina",            start: "2022-03-30", end: "2024-04-02", govIds: ["gov-23"] },
  { name: "Joaquim Miranda Sarmento",   start: "2024-04-02", end: null,         govIds: ["gov-24","gov-25"] },
];

await sql`DELETE FROM office_holders WHERE office = 'Ministro das Finanças'`;
for (const m of finMins) {
  // Usa o primeiro gov_id como referência principal no campo government_id
  const govId = m.govIds[0] ?? null;
  await sql`
    INSERT INTO office_holders (holder, office, start_date, end_date, government_id)
    VALUES (${m.name}, 'Ministro das Finanças', ${m.start}, ${m.end}, ${govId})`;
}
console.log("ministros das Finanças seed:", finMins.length);

// ─── ELEIÇÕES LEGISLATIVAS ────────────────────────────────────────────────────

const elections: Array<{ id: string; date: string; winner: string }> = [
  { id: "leg-2009", date: "2009-09-27", winner: "PS" },
  { id: "leg-2011", date: "2011-06-05", winner: "PSD" },
  { id: "leg-2015", date: "2015-10-04", winner: "PSD" },  // PàF (PSD+CDS) ganhou votos; PS formou governo
  { id: "leg-2019", date: "2019-10-06", winner: "PS" },
  { id: "leg-2022", date: "2022-01-30", winner: "PS" },
  { id: "leg-2024", date: "2024-03-10", winner: "AD" },
  { id: "leg-2025", date: "2025-05-18", winner: "AD" },
];

for (const e of elections) {
  await sql`
    INSERT INTO elections (id, type, date, results, winner)
    VALUES (${e.id}, 'legislativas', ${e.date}, '{}'::jsonb, ${e.winner})
    ON CONFLICT (id) DO UPDATE SET
      date    = EXCLUDED.date,
      winner  = EXCLUDED.winner,
      results = EXCLUDED.results`;
}
console.log("eleições seed:", elections.length);

await sql.end();
console.log("seed-power: concluído.");
