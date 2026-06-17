import { Hono } from "hono";
import type { BoardDecision } from "../repo/investigation-boards";
import {
  addBoardItem,
  createBoard,
  getBoard,
  listBoards,
  removeBoardItem,
  updateBoardItem,
} from "../maven/boards";

// Auth v1: sem auth (dev solo). Gate D12 — adicionar auth antes de deploy público.
export const boardsRoutes = new Hono();

const VALID_DECISIONS = new Set<BoardDecision>(["reviewing", "deeper", "dismissed", "exported"]);

boardsRoutes.get("/", async (c) => c.json(await listBoards()));

boardsRoutes.post("/", async (c) => {
  const body = await c.req.json<{ title?: string }>().catch(() => ({}));
  if (!body.title?.trim()) return c.json({ error: "title required" }, 400);
  try {
    return c.json(await createBoard(body.title), 201);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});

boardsRoutes.get("/:id", async (c) => {
  const board = await getBoard(c.req.param("id"));
  if (!board) return c.json({ error: "not found" }, 404);
  return c.json(board);
});

boardsRoutes.post("/:id/items", async (c) => {
  const boardId = c.req.param("id");
  const body = await c.req.json<{ queueItemId?: string; note?: string }>().catch(() => ({}));
  if (!body.queueItemId) return c.json({ error: "queueItemId required" }, 400);

  try {
    const result = await addBoardItem(boardId, body.queueItemId, body.note);
    return c.json(result.item, 201);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "board not found" || msg === "queue item not found") {
      return c.json({ error: msg }, 404);
    }
    return c.json({ error: msg }, 400);
  }
});

boardsRoutes.patch("/:id/items/:qid", async (c) => {
  const boardId = c.req.param("id");
  const queueItemId = decodeURIComponent(c.req.param("qid"));
  const body = await c.req.json<{ decision?: BoardDecision | null; note?: string }>().catch(() => ({}));

  if (body.decision !== undefined && body.decision !== null && !VALID_DECISIONS.has(body.decision)) {
    return c.json({ error: "invalid decision" }, 400);
  }

  const item = await updateBoardItem(boardId, queueItemId, {
    decision: body.decision,
    note: body.note,
  });
  if (!item) return c.json({ error: "not found" }, 404);
  return c.json(item);
});

boardsRoutes.delete("/:id/items/:qid", async (c) => {
  const boardId = c.req.param("id");
  const queueItemId = decodeURIComponent(c.req.param("qid"));
  const ok = await removeBoardItem(boardId, queueItemId);
  if (!ok) return c.json({ error: "not found" }, 404);
  return c.body(null, 204);
});

export default boardsRoutes;
