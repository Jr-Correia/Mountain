import { test, expect, beforeEach } from "bun:test";
import { sql } from "../src/db/client";
import { mapIpmaSeismic } from "../src/realtime/sources/ipma-seismic";
import { mapGdacs } from "../src/realtime/sources/gdacs";
import { upsertEvents, listEvents, eventStats } from "../src/realtime/store";

beforeEach(async () => { await sql`TRUNCATE events`; });

test("mapIpmaSeismic mapeia magnitude/severidade", () => {
  const ev = mapIpmaSeismic({ data: [
    { sismoId: "x1", magnitud: "4.2", lat: "38.7", lon: "-9.1", time: "2026-05-07 11:37:06", obsRegion: "Lisboa", sensed: 1 },
    { sismoId: "x2", magnitud: "-99.0", lat: "37.0", lon: "-8.0", time: "2026-05-06 10:00:00", obsRegion: "Faro" },
  ] });
  expect(ev.length).toBe(2);
  expect(ev[0].severity).toBe("vermelho");
  expect(ev[0].type).toBe("sismo");
  expect(ev[1].severity).toBeNull();
});

test("mapGdacs mapeia tipo e severidade", () => {
  const ev = mapGdacs({ features: [
    { properties: { eventid: 1, episodeid: 2, eventtype: "FL", name: "Flood X", alertlevel: "Orange", country: "Portugal", fromdate: "2026-05-01" }, geometry: { coordinates: [-8, 39] } },
  ] });
  expect(ev[0].type).toBe("cheia");
  expect(ev[0].severity).toBe("laranja");
  expect(ev[0].lat).toBe(39);
});

test("store: upsert + list + stats", async () => {
  await upsertEvents(mapIpmaSeismic({ data: [
    { sismoId: "a", magnitud: "3.5", lat: "38", lon: "-9", time: "2026-05-07 11:00:00", obsRegion: "X" },
  ] }));
  const list = await listEvents({ type: "sismo" });
  expect(list.length).toBe(1);
  const stats = await eventStats() as any[];
  expect(stats.find((s) => s.type === "sismo")?.count).toBe(1);
});
