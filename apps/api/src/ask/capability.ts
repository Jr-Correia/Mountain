import type { z } from "zod";
import type { CapabilityResult } from "./types";

export interface Capability<P = any> {
  id: string;
  description: string;        // lido pelo planner para escolher
  examples?: string[];        // perguntas-exemplo (melhoram o routing)
  params: z.ZodType<P>;       // valida os params extraídos pelo LLM
  run(params: P): Promise<CapabilityResult>;
}
