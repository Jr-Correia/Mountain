import { sql } from "../db/client";
import type { AskJob, AskJobStatus, Plan, AskResult } from "../ask/types";

function mapRow(r: any): AskJob {
  return {
    id: r.id,
    question: r.question,
    questionNorm: r.question_norm,
    status: r.status as AskJobStatus,
    plan: r.plan ?? null,
    result: r.result ?? null,
    error: r.error ?? null,
    createdAt: r.created_at ? new Date(r.created_at).toISOString() : "",
    finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : null,
  };
}

export async function createJob(
  id: string,
  question: string,
  questionNorm: string,
  plan?: Plan | null,
): Promise<AskJob> {
  const [row] = await sql`
    INSERT INTO ask_jobs (id, question, question_norm, status, plan)
    VALUES (${id}, ${question}, ${questionNorm}, 'pending', ${plan ? sql.json(plan as any) : null})
    RETURNING *`;
  return mapRow(row);
}

export async function getJob(id: string): Promise<AskJob | null> {
  const [row] = await sql`SELECT * FROM ask_jobs WHERE id = ${id}`;
  return row ? mapRow(row) : null;
}

export async function markRunning(id: string): Promise<void> {
  await sql`UPDATE ask_jobs SET status = 'running' WHERE id = ${id}`;
}

export async function finishJob(
  id: string,
  opts: { plan?: Plan; result?: AskResult; error?: string },
): Promise<void> {
  const status: AskJobStatus = opts.error ? "failed" : "done";
  await sql`
    UPDATE ask_jobs SET
      status = ${status},
      plan = ${opts.plan ? sql.json(opts.plan as any) : null},
      result = ${opts.result ? sql.json(opts.result as any) : null},
      error = ${opts.error ?? null},
      finished_at = now()
    WHERE id = ${id}`;
}

/** Cache de perguntas: último job 'done' com a mesma pergunta normalizada há < ttl. */
export async function findFreshByNorm(questionNorm: string, ttlSeconds: number): Promise<AskJob | null> {
  const [row] = await sql`
    SELECT * FROM ask_jobs
    WHERE question_norm = ${questionNorm} AND status = 'done'
      AND created_at > now() - make_interval(secs => ${ttlSeconds})
    ORDER BY created_at DESC LIMIT 1`;
  return row ? mapRow(row) : null;
}
