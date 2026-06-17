import { sql } from "../db/client";
import type { QueueItem } from "../maven/types";

export type BoardDecision = "reviewing" | "deeper" | "dismissed" | "exported";
export type BoardStatus = "open" | "archived";

export interface InvestigationBoard {
  id: string;
  title: string;
  status: BoardStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BoardItem {
  boardId: string;
  queueItemId: string;
  snapshot: QueueItem;
  note: string | null;
  decision: BoardDecision | null;
  decidedAt: string | null;
}

export interface InvestigationBoardDetail extends InvestigationBoard {
  items: BoardItem[];
}

function mapBoard(row: Record<string, unknown>): InvestigationBoard {
  return {
    id: row.id as string,
    title: row.title as string,
    status: row.status as BoardStatus,
    createdAt: new Date(row.created_at as string).toISOString(),
    updatedAt: new Date(row.updated_at as string).toISOString(),
  };
}

function mapItem(row: Record<string, unknown>): BoardItem {
  return {
    boardId: row.board_id as string,
    queueItemId: row.queue_item_id as string,
    snapshot: row.snapshot as QueueItem,
    note: (row.note as string | null) ?? null,
    decision: (row.decision as BoardDecision | null) ?? null,
    decidedAt: row.decided_at ? new Date(row.decided_at as string).toISOString() : null,
  };
}

export async function createBoard(title: string): Promise<InvestigationBoard> {
  const id = crypto.randomUUID();
  const [row] = await sql`
    INSERT INTO investigation_boards (id, title)
    VALUES (${id}, ${title})
    RETURNING *`;
  await logEvent(id, "board_created", { title });
  return mapBoard(row);
}

export async function listBoards(): Promise<InvestigationBoard[]> {
  const rows = await sql`SELECT * FROM investigation_boards ORDER BY updated_at DESC`;
  return rows.map(mapBoard);
}

export async function getBoard(id: string): Promise<InvestigationBoardDetail | null> {
  const [boardRow] = await sql`SELECT * FROM investigation_boards WHERE id = ${id}`;
  if (!boardRow) return null;

  const itemRows = await sql`
    SELECT * FROM investigation_board_items
    WHERE board_id = ${id}
    ORDER BY decided_at DESC NULLS LAST, queue_item_id`;

  return {
    ...mapBoard(boardRow),
    items: itemRows.map(mapItem),
  };
}

export async function addItem(
  boardId: string,
  queueItem: QueueItem,
  note?: string,
): Promise<BoardItem> {
  const [row] = await sql`
    INSERT INTO investigation_board_items (board_id, queue_item_id, snapshot, note)
    VALUES (${boardId}, ${queueItem.id}, ${sql.json(queueItem as any)}, ${note ?? null})
    ON CONFLICT (board_id, queue_item_id) DO UPDATE SET
      snapshot = EXCLUDED.snapshot,
      note = COALESCE(EXCLUDED.note, investigation_board_items.note)
    RETURNING *`;

  await sql`UPDATE investigation_boards SET updated_at = now() WHERE id = ${boardId}`;
  await logEvent(boardId, "item_added", { queueItemId: queueItem.id, title: queueItem.title });

  return mapItem(row);
}

export async function updateItemDecision(
  boardId: string,
  queueItemId: string,
  decision: BoardDecision | null,
  note?: string,
): Promise<BoardItem | null> {
  const decidedAt = decision ? new Date().toISOString() : null;
  const [row] = await sql`
    UPDATE investigation_board_items SET
      decision = ${decision},
      decided_at = ${decidedAt},
      note = COALESCE(${note ?? null}, note)
    WHERE board_id = ${boardId} AND queue_item_id = ${queueItemId}
    RETURNING *`;

  if (!row) return null;

  await sql`UPDATE investigation_boards SET updated_at = now() WHERE id = ${boardId}`;
  await logEvent(boardId, "item_decision", { queueItemId, decision, note: note ?? null });

  return mapItem(row);
}

export async function removeItem(boardId: string, queueItemId: string): Promise<boolean> {
  const rows = await sql`
    DELETE FROM investigation_board_items
    WHERE board_id = ${boardId} AND queue_item_id = ${queueItemId}
    RETURNING queue_item_id`;

  if (rows.length === 0) return false;

  await sql`UPDATE investigation_boards SET updated_at = now() WHERE id = ${boardId}`;
  await logEvent(boardId, "item_removed", { queueItemId });

  return true;
}

export async function logEvent(
  boardId: string,
  eventType: string,
  payload?: Record<string, unknown>,
): Promise<void> {
  await sql`
    INSERT INTO investigation_board_events (board_id, event_type, payload)
    VALUES (${boardId}, ${eventType}, ${payload ? sql.json(payload as any) : null})`;
}
