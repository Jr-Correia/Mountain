import { sql } from "../db/client";

/** Regista uma pergunta que não pôde ser respondida por falta de dados. */
export async function recordGap(topic: string, question: string): Promise<void> {
  await sql`INSERT INTO ask_gaps (topic, question) VALUES (${topic}, ${question})`;
}
