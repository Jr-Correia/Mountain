import { test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { resetContracts, resetAmendments, resetAnnouncements } from "./helpers/db";
import { upsertContracts } from "../src/repo/contracts";
import { parseBaseContract } from "../src/sources/base-gov/parse";
import sample from "./fixtures/signals-sample.json";
import { app } from "../src/app";

async function resetBoards() {
  await sql`TRUNCATE investigation_board_events, investigation_board_items, investigation_boards CASCADE`;
}

beforeEach(async () => {
  await resetBoards();
  await resetContracts();
  await resetAmendments();
  await resetAnnouncements();
  await upsertContracts(sample.map(parseBaseContract));
});

test("POST /boards cria pasta e GET /boards lista", async () => {
  const create = await app.request("/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Pista XPTO" }),
  });
  expect(create.status).toBe(201);
  const board = await create.json();
  expect(board.title).toBe("Pista XPTO");
  expect(board.id).toBeTruthy();

  const list = await app.request("/boards");
  expect(list.status).toBe(200);
  const boards = await list.json();
  expect(boards.length).toBe(1);
  expect(boards[0].id).toBe(board.id);
});

test("POST /boards/:id/items guarda snapshot da fila", async () => {
  const create = await app.request("/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Investigação A" }),
  });
  const board = await create.json();

  const queueRes = await app.request("/queue?limit=1");
  const queue = await queueRes.json();
  const queueItemId = queue.items[0].id;

  const add = await app.request(`/boards/${board.id}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ queueItemId, note: "verificar NIF" }),
  });
  expect(add.status).toBe(201);
  const item = await add.json();
  expect(item.queueItemId).toBe(queueItemId);
  expect(item.snapshot.id).toBe(queueItemId);
  expect(item.snapshot.title).toBeTruthy();
  expect(item.note).toBe("verificar NIF");

  const detail = await app.request(`/boards/${board.id}`);
  expect(detail.status).toBe(200);
  const full = await detail.json();
  expect(full.items.length).toBe(1);
  expect(full.items[0].snapshot.score).toBe(queue.items[0].score);
});

test("PATCH /boards/:id/items/:qid actualiza decisão", async () => {
  const create = await app.request("/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Decisões" }),
  });
  const board = await create.json();

  const queueRes = await app.request("/queue?limit=1");
  const queueItemId = (await queueRes.json()).items[0].id;

  await app.request(`/boards/${board.id}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ queueItemId }),
  });

  const qid = encodeURIComponent(queueItemId);
  const patch = await app.request(`/boards/${board.id}/items/${qid}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ decision: "deeper", note: "aprofundar ligações" }),
  });
  expect(patch.status).toBe(200);
  const updated = await patch.json();
  expect(updated.decision).toBe("deeper");
  expect(updated.note).toBe("aprofundar ligações");
  expect(updated.decidedAt).toBeTruthy();
});

test("DELETE /boards/:id/items/:qid remove item", async () => {
  const create = await app.request("/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Temp" }),
  });
  const board = await create.json();

  const queueItemId = (await (await app.request("/queue?limit=1")).json()).items[0].id;
  await app.request(`/boards/${board.id}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ queueItemId }),
  });

  const qid = encodeURIComponent(queueItemId);
  const del = await app.request(`/boards/${board.id}/items/${qid}`, { method: "DELETE" });
  expect(del.status).toBe(204);

  const detail = await (await app.request(`/boards/${board.id}`)).json();
  expect(detail.items.length).toBe(0);
});

test("404 para board ou queue item inexistente", async () => {
  const missBoard = await app.request("/boards/missing-id");
  expect(missBoard.status).toBe(404);

  const create = await app.request("/boards", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Vazia" }),
  });
  const board = await create.json();

  const missItem = await app.request(`/boards/${board.id}/items`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ queueItemId: "missing:item" }),
  });
  expect(missItem.status).toBe(404);
});
