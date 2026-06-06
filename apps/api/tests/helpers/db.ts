import { sql } from "../../src/db/client";
import { cacheInvalidateAll } from "../../src/cache";
import munis from "../fixtures/municipalities.json";

export async function resetContracts() {
  await sql`TRUNCATE contracts`;
  await cacheInvalidateAll(); // evita resultados cacheados stale entre testes
}

export async function resetEntities() {
  await sql`TRUNCATE entities`;
  await cacheInvalidateAll();
}

export async function resetAmendments() {
  await sql`TRUNCATE contract_amendments`;
}

export async function resetAnnouncements() {
  await sql`TRUNCATE announcements`;
  await cacheInvalidateAll();
}

export async function resetMunicipalities() {
  await sql`TRUNCATE municipalities`;
  for (const m of munis) {
    await sql`INSERT INTO municipalities (name, population, unemployment_rate, purchasing_power, region)
      VALUES (${m.name}, ${m.population}, ${m.unemployment_rate}, ${m.purchasing_power}, ${m.region})`;
  }
}

export async function resetAskJobs() {
  await sql`TRUNCATE ask_jobs`;
}

export async function resetSourceFiles() {
  await sql`TRUNCATE source_files RESTART IDENTITY`;
}

export async function resetLegalActs() {
  await sql`TRUNCATE legal_acts`;
}

export async function resetAuditReports() {
  await sql`TRUNCATE audit_reports`;
}

export async function resetEuGrants() {
  await sql`TRUNCATE eu_grants`;
}

export async function resetCompanyOfficers() {
  await sql`TRUNCATE company_officers`;
}

export async function resetEntityCae() {
  await sql`TRUNCATE entity_cae`;
}

export async function resetMediaOwnership() {
  await sql`TRUNCATE media_ownership`;
}

export async function resetIneCatalog() {
  await sql`TRUNCATE ine_catalog`;
}

export async function resetWebArchive() {
  await sql`TRUNCATE web_archive_snapshots`;
}

export async function resetNewsArticles() {
  await sql`TRUNCATE news_articles`;
}

export async function resetTourism() {
  await sql`TRUNCATE tourism_establishments`;
  await cacheInvalidateAll();
}

export async function resetRegulatedEntities() {
  await sql`TRUNCATE regulated_entities`;
}

export async function resetElectedOfficials() {
  await sql`TRUNCATE elected_officials`;
}

export async function resetInfrastructurePoi() {
  await sql`TRUNCATE infrastructure_poi`;
}

export async function resetInfraNetwork() {
  await sql`TRUNCATE infra_network`;
}

export async function resetParliamentaryAttendance() {
  await sql`TRUNCATE parliamentary_attendance`;
}

export async function resetCertifiedEntities() {
  await sql`TRUNCATE certified_entities`;
}

export async function resetMpInterests() {
  await sql`TRUNCATE mp_interests`;
}

export async function resetPartyFinancing() {
  await sql`TRUNCATE party_financing`;
}

export async function resetTedNotices() {
  await sql`TRUNCATE ted_notices`;
}

export async function resetSanctionsPep() {
  await sql`TRUNCATE sanctions_pep`;
}

export async function resetLeiEntities() {
  await sql`TRUNCATE lei_entities`;
}

export async function resetEvents() {
  await sql`TRUNCATE events`;
}

export async function seedTestGovernment() {
  await sql`TRUNCATE governments`;
  await sql`INSERT INTO governments (id, number, name, start_date, end_date, pm, parties)
    VALUES ('gov-test', 99, 'Governo de Teste', '1900-01-01', '2100-01-01', 'PM Teste', ARRAY['XX'])`;
}
