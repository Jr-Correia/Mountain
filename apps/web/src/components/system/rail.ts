import {
  Activity,
  Building2,
  Share2,
  Search,
  AlertTriangle,
  Users,
  LayoutDashboard,
  History,
  Gavel,
  ShieldCheck,
  GitCompare,
  ListChecks,
  Database,
  Siren,
  Crosshair,
  TrendingUp,
  MessageCircle,
  Library,
  Link2,
  Layers,
  Sparkles,
  LayoutGrid,
  Boxes,
  Columns3,
  FolderOpen,
  type LucideIcon,
} from "lucide-react";

export interface RailItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}
export interface RailGroup {
  group: string;
  items: RailItem[];
}

export const RAIL_GROUPS: RailGroup[] = [
  { group: "Centro", items: [{ to: "/sala", label: "Sala", icon: Columns3, end: true }, { to: "/comando", label: "Comando", icon: LayoutDashboard }, { to: "/sinais", label: "Sinais", icon: Siren }, { to: "/leads", label: "Leads", icon: Crosshair }, { to: "/pastas", label: "Pastas", icon: FolderOpen }, { to: "/perguntar", label: "Perguntar", icon: MessageCircle }] },
  {
    group: "Investigar",
    items: [
      { to: "/entidades", label: "Entidades", icon: Building2 },
      { to: "/objetos/entidade", label: "Objetos", icon: Boxes },
      { to: "/rede", label: "Rede 3D", icon: Share2 },
      { to: "/explorar", label: "Explorar", icon: Search },
    ],
  },
  {
    group: "Análise",
    items: [
      { to: "/situacao", label: "Situação", icon: AlertTriangle },
      { to: "/sociedade", label: "Sociedade", icon: Users },
      { to: "/panorama", label: "Panorama", icon: LayoutDashboard },
      { to: "/historico", label: "Histórico", icon: History },
      { to: "/indicadores", label: "Indicadores", icon: TrendingUp },
      { to: "/relacionar", label: "Relacionar", icon: Link2 },
      { to: "/lentes", label: "Lentes", icon: Layers },
      { to: "/descobertas", label: "Descobertas", icon: Sparkles },
      { to: "/bancada", label: "Bancada", icon: LayoutGrid },
    ],
  },
  {
    group: "Dossiers",
    items: [
      { to: "/casos", label: "Casos", icon: Gavel },
      { to: "/integridade", label: "Integridade", icon: ShieldCheck },
      { to: "/comparar", label: "Comparar", icon: GitCompare },
    ],
  },
  {
    group: "Estado",
    items: [
      { to: "/cobertura", label: "Cobertura", icon: Activity },
      { to: "/estrategias", label: "Estratégias", icon: ListChecks },
      { to: "/catalogo", label: "Catálogo", icon: Library },
      { to: "/fontes", label: "Fontes", icon: Database },
    ],
  },
];
