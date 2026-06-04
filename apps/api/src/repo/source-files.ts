import { sql } from "../db/client";
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const RAW_BASE = process.env.RAW_DIR ?? "data/raw";

function slug(s: string): string {
  return s.trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
}

function safeName(name: string): string {
  return name
    .replace(/[\/\\]/g, "")     // remove separadores de caminho
    .replace(/\.\.+/g, "")       // colapsa '..'
    .replace(/[^\w.\-]/g, "_")  // só [A-Za-z0-9_], ponto e hífen; resto → '_'
    .slice(0, 200);              // limite de comprimento
}

/** Caminho relativo determinístico onde um artefacto cru é gravado. Puro. */
export function sourceFilePath(source: string, fileName: string, now: Date): string {
  const day = now.toISOString().slice(0, 10);
  return [RAW_BASE, slug(source), day, safeName(fileName)].join("/");
}

export interface SourceFileRow {
  source: string;
  kind: string;
  url?: string | null;
  path: string;
  sha256?: string | null;
  bytes?: number | null;
  meta?: Record<string, unknown> | null;
}

export async function recordSourceFile(r: SourceFileRow): Promise<number> {
  const [row] = await sql`
    INSERT INTO source_files ${sql({
      source: r.source,
      kind: r.kind,
      url: r.url ?? null,
      path: r.path,
      sha256: r.sha256 ?? null,
      bytes: r.bytes ?? null,
      meta: r.meta != null ? sql.json(r.meta as any) : null,
    })}
    RETURNING id`;
  return Number(row.id);
}

export interface SourceFileRecord extends SourceFileRow {
  id: number;
  fetched_at: string;
}

export async function listSourceFiles(source: string): Promise<SourceFileRecord[]> {
  return sql`
    SELECT id, source, kind, url, fetched_at, path, sha256, bytes, meta
    FROM source_files WHERE source = ${source} ORDER BY fetched_at DESC, id DESC` as unknown as Promise<SourceFileRecord[]>;
}

export interface ArchiveInput {
  source: string;
  kind: string;
  fileName: string;
  url?: string | null;
  meta?: Record<string, unknown> | null;
}

export async function archiveRaw(
  input: ArchiveInput,
  bytes: Buffer | Uint8Array,
  now: Date = new Date(),
): Promise<{ id: number; path: string; sha256: string }> {
  const buf = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const path = sourceFilePath(input.source, input.fileName, now);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  // Regista em BD ANTES de escrever no disco: uma falha de BD não deixa ficheiro órfão.
  const id = await recordSourceFile({
    source: input.source,
    kind: input.kind,
    url: input.url ?? null,
    path,
    sha256,
    bytes: buf.length,
    meta: input.meta ?? null,
  });
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, buf);
  return { id, path, sha256 };
}
