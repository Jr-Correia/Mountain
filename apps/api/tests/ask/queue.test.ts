import { test, expect } from "bun:test";
import { enqueue, dequeue } from "../../src/ask/queue";

test("enqueue/dequeue em ordem FIFO", async () => {
  while (await dequeue()) {} // drena (robusto com ou sem Redis)
  await enqueue("a");
  await enqueue("b");
  expect(await dequeue()).toBe("a");
  expect(await dequeue()).toBe("b");
  expect(await dequeue()).toBeNull();
});
