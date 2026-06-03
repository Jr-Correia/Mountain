import { sql } from "../src/db/client";
import { runIngest } from "../src/ingest";
import { snsHttpSource } from "../src/sources/sns-base/source";
import { parseSnsRecord } from "../src/sources/sns-base/parse";

const max = Number(process.argv[2] ?? 2000);
console.log(`a ingerir até ${max} contratos reais do SNS (transparencia.sns.gov.pt)…`);
const res = await runIngest(snsHttpSource(max), { sourceName: "transparencia.sns.gov.pt", parse: parseSnsRecord });
console.log("ingestão SNS concluída:", res);
await sql.end();
