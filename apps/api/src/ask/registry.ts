import type { Capability } from "./capability";

export class CapabilityRegistry {
  private caps = new Map<string, Capability>();

  register(cap: Capability): void {
    this.caps.set(cap.id, cap);
  }
  get(id: string): Capability | null {
    return this.caps.get(id) ?? null;
  }
  list(): Capability[] {
    return [...this.caps.values()];
  }
  /** Texto do catálogo para o prompt do planner. */
  catalogText(): string {
    return this.list()
      .map((c) => {
        const ex = c.examples?.length ? `\n   exemplos: ${c.examples.join(" | ")}` : "";
        return `- ${c.id}: ${c.description}${ex}`;
      })
      .join("\n");
  }
}
