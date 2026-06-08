import type { WorkbenchFieldRef } from "../types";

export type ChartKind = "line" | "bar";
export type WorkbenchGeo = "pais" | "muni";

export interface BancadaWorkspaceState {
  pinned: WorkbenchFieldRef[];
  theme: string;
  chartKind: ChartKind;
  view: "combined" | "split" | "table" | "mesh";
  geo: WorkbenchGeo;
  geocod: string;
  municipio: string;
}

export interface BancadaWorkspace {
  id: string;
  name: string;
  updatedAt: number;
  state: BancadaWorkspaceState;
}

interface BancadaStoreV2 {
  activeId: string | null;
  workspaces: BancadaWorkspace[];
}

const STORAGE_V1 = "mountain:bancada:v1";
const STORAGE_V2 = "mountain:bancada:v2";

const defaultState = (): BancadaWorkspaceState => ({
  pinned: [],
  theme: "",
  chartKind: "line",
  view: "combined",
  geo: "pais",
  geocod: "",
  municipio: "",
});

function migrateV1(): BancadaWorkspace | null {
  try {
    const raw = localStorage.getItem(STORAGE_V1);
    if (!raw) return null;
    const v1 = JSON.parse(raw) as Partial<BancadaWorkspaceState>;
    return {
      id: crypto.randomUUID(),
      name: "Painel anterior",
      updatedAt: Date.now(),
      state: {
        ...defaultState(),
        ...v1,
        view: v1.view === "chart" ? "combined" : (v1.view ?? "combined"),
        geo: "pais",
        geocod: "",
        municipio: "",
      },
    };
  } catch {
    return null;
  }
}

export function loadBancadaStore(): BancadaStoreV2 {
  try {
    const raw = localStorage.getItem(STORAGE_V2);
    if (raw) return JSON.parse(raw) as BancadaStoreV2;
  } catch { /* */ }
  const migrated = migrateV1();
  const ws: BancadaWorkspace = migrated ?? {
    id: crypto.randomUUID(),
    name: "Painel 1",
    updatedAt: Date.now(),
    state: defaultState(),
  };
  const store: BancadaStoreV2 = { activeId: ws.id, workspaces: [ws] };
  saveBancadaStore(store);
  if (migrated) localStorage.removeItem(STORAGE_V1);
  return store;
}

export function saveBancadaStore(store: BancadaStoreV2): void {
  localStorage.setItem(STORAGE_V2, JSON.stringify(store));
}

function normalizeView(v: string | undefined): BancadaWorkspaceState["view"] {
  if (v === "chart" || v === "combined") return "combined";
  if (v === "split" || v === "mesh" || v === "table") return v;
  return "combined";
}

export function getActiveWorkspace(store: BancadaStoreV2): BancadaWorkspace {
  const found = store.workspaces.find((w) => w.id === store.activeId) ?? store.workspaces[0]!;
  return { ...found, state: { ...found.state, view: normalizeView(found.state.view as string) } };
}

export function upsertWorkspace(store: BancadaStoreV2, ws: BancadaWorkspace): BancadaStoreV2 {
  const i = store.workspaces.findIndex((w) => w.id === ws.id);
  const workspaces = i >= 0
    ? store.workspaces.map((w) => (w.id === ws.id ? ws : w))
    : [...store.workspaces, ws];
  return { activeId: ws.id, workspaces };
}
