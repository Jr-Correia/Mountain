import { readFile } from "node:fs/promises";
import type { BaseGovRawContract } from "./raw";

export interface RawRecordSource {
  records(): AsyncIterable<BaseGovRawContract>;
}

/** Lê um export JSON local (array, ou { contracts: [...] }). */
export function fileJsonSource(path: string): RawRecordSource {
  return {
    async *records() {
      const text = await readFile(path, "utf8");
      const data = JSON.parse(text);
      const arr: BaseGovRawContract[] = Array.isArray(data) ? data : (data.contracts ?? []);
      for (const r of arr) yield r;
    },
  };
}
