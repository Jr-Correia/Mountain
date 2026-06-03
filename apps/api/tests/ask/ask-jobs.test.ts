import { test, expect, beforeEach } from "bun:test";
import { resetAskJobs } from "../helpers/db";
import { createJob, getJob, finishJob, findFreshByNorm } from "../../src/repo/ask-jobs";

const sampleResult = {
  question: "x", capabilityId: "teste", narrative: "n",
  summary: { total: 1 }, sources: [], viz: { kind: "kpi" as const, data: 1 }, notes: [],
};

beforeEach(async () => { await resetAskJobs(); });

test("cria e lê um job (pending)", async () => {
  await createJob("j1", "Quem governava em 2017?", "quem governava em 2017");
  const job = await getJob("j1");
  expect(job?.status).toBe("pending");
  expect(job?.question).toContain("2017");
});

test("finishJob grava resultado e status done", async () => {
  await createJob("j2", "x", "x");
  await finishJob("j2", { result: sampleResult });
  const job = await getJob("j2");
  expect(job?.status).toBe("done");
  expect(job?.result?.narrative).toBe("n");
});

test("finishJob com erro marca failed", async () => {
  await createJob("j3", "x", "x");
  await finishJob("j3", { error: "rebentou" });
  const job = await getJob("j3");
  expect(job?.status).toBe("failed");
  expect(job?.error).toBe("rebentou");
});

test("findFreshByNorm encontra job done recente e ignora outros", async () => {
  await createJob("j4", "Gasto?", "gasto");
  await finishJob("j4", { result: sampleResult });
  expect((await findFreshByNorm("gasto", 3600))?.id).toBe("j4");
  expect(await findFreshByNorm("outra", 3600)).toBeNull();
});
