import { getQueueItem } from "./queue";
import type { QueueItem } from "./types";
import {
  addItem as repoAddItem,
  createBoard as repoCreateBoard,
  getBoard as repoGetBoard,
  listBoards as repoListBoards,
  removeItem as repoRemoveItem,
  updateItemDecision as repoUpdateItemDecision,
  type BoardDecision,
  type BoardItem,
  type InvestigationBoard,
  type InvestigationBoardDetail,
} from "../repo/investigation-boards";

export type { BoardDecision, BoardItem, InvestigationBoard, InvestigationBoardDetail };

export async function createBoard(title: string): Promise<InvestigationBoard> {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("title required");
  return repoCreateBoard(trimmed);
}

export async function listBoards(): Promise<InvestigationBoard[]> {
  return repoListBoards();
}

export async function getBoard(id: string): Promise<InvestigationBoardDetail | null> {
  return repoGetBoard(id);
}

export async function addBoardItem(
  boardId: string,
  queueItemId: string,
  note?: string,
): Promise<{ item: BoardItem; queueItem: QueueItem }> {
  const queueItem = await getQueueItem(queueItemId);
  if (!queueItem) throw new Error("queue item not found");

  const board = await repoGetBoard(boardId);
  if (!board) throw new Error("board not found");

  const item = await repoAddItem(boardId, queueItem, note);
  return { item, queueItem };
}

export async function updateBoardItem(
  boardId: string,
  queueItemId: string,
  opts: { decision?: BoardDecision | null; note?: string },
): Promise<BoardItem | null> {
  const board = await repoGetBoard(boardId);
  if (!board) return null;

  const existing = board.items.find((i) => i.queueItemId === queueItemId);
  if (!existing) return null;

  const decision = opts.decision !== undefined ? opts.decision : existing.decision;
  return repoUpdateItemDecision(boardId, queueItemId, decision, opts.note);
}

export async function removeBoardItem(boardId: string, queueItemId: string): Promise<boolean> {
  const board = await repoGetBoard(boardId);
  if (!board) return false;
  return repoRemoveItem(boardId, queueItemId);
}
