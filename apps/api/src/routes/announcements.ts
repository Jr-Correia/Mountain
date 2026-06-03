import { Hono } from "hono";
import { shortWindowAnnouncements, announcementsByNumber } from "../repo/announcements";
import { cached, ANALYSIS_TTL } from "../cache";

export const announcements = new Hono();

// Concursos com janela de submissão curta (red flag de Fazekas).
announcements.get("/short-window", async (c) => {
  const maxDays = Math.max(-30, Math.min(Number(c.req.query("maxDays")) || 3, 30));
  return c.json(await cached(`announcements:short-window:${maxDays}`, ANALYSIS_TTL, () => shortWindowAnnouncements(maxDays)));
});

// Anúncio por número (para ligar a um contrato). Query param porque o nº tem "/".
announcements.get("/by-number", async (c) => c.json(await announcementsByNumber(c.req.query("n") ?? "", c.req.query("nif") || undefined)));
