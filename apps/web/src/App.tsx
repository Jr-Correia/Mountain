import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AppShell } from "./components/system/AppShell";
import { CommandCenterPage } from "./pages/CommandCenterPage";
import { SalaPage } from "./pages/SalaPage";
import { InsightsPage } from "./pages/InsightsPage";
import { SearchPage } from "./pages/SearchPage";
import { EntitiesPage } from "./pages/EntitiesPage";
import { EntityDetailPage } from "./pages/EntityDetailPage";
import { EstrategiasPage } from "./pages/EstrategiasPage";
import { SocietyPage } from "./pages/SocietyPage";
import { SituacaoPage } from "./pages/SituacaoPage";
import { ContractDetail } from "./pages/ContractDetail";
import { HistoricoPage } from "./pages/HistoricoPage";
import { CasosPage } from "./pages/CasosPage";
import { IntegridadePage } from "./pages/IntegridadePage";
import { PanoramaPage } from "./pages/PanoramaPage";
import { ComparadorPage } from "./pages/ComparadorPage";
import { FontesPage } from "./pages/FontesPage";
import { IndicadoresPage } from "./pages/IndicadoresPage";
import { PerguntarPage } from "./pages/PerguntarPage";
import { CoberturaPage } from "./pages/CoberturaPage";
import { CatalogoPage } from "./pages/CatalogoPage";
import { LeadsPage } from "./pages/LeadsPage";
import { RelacionarPage } from "./pages/RelacionarPage";
import { LentesPage } from "./pages/LentesPage";
import { DescobertasPage } from "./pages/DescobertasPage";
import { BancadaPage } from "./pages/BancadaPage";
import { ObjetosPage } from "./pages/ObjetosPage";
import { ObjetoPage } from "./pages/ObjetoPage";
import { PastasPage } from "./pages/PastasPage";

// A vista 3D (three.js) é pesada — carrega só quando se visita /rede.
const GraphPage = lazy(() => import("./pages/GraphPage").then((m) => ({ default: m.GraphPage })));

function Loading() {
  return <div className="flex h-dvh items-center justify-center text-sm text-muted">A carregar…</div>;
}

export function App() {
  return (
    <BrowserRouter>
      <AppShell>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Navigate to="/sala" replace />} />
            <Route path="/sala" element={<SalaPage />} />
            <Route path="/pastas" element={<PastasPage />} />
            <Route path="/comando" element={<CommandCenterPage />} />
            <Route path="/sinais" element={<InsightsPage />} />
            <Route path="/leads" element={<LeadsPage />} />
            <Route path="/situacao" element={<SituacaoPage />} />
            <Route path="/sociedade" element={<SocietyPage />} />
            <Route path="/rede" element={<GraphPage />} />
            <Route path="/explorar" element={<SearchPage />} />
            <Route path="/entidades" element={<EntitiesPage />} />
            <Route path="/entidades/:id" element={<EntityDetailPage />} />
            <Route path="/investigar/:id" element={<EntityDetailPage />} />
            <Route path="/estrategias" element={<EstrategiasPage />} />
            <Route path="/cobertura" element={<CoberturaPage />} />
            <Route path="/contratos/:id" element={<ContractDetail />} />
            <Route path="/panorama" element={<PanoramaPage />} />
            <Route path="/historico" element={<HistoricoPage />} />
            <Route path="/casos" element={<CasosPage />} />
            <Route path="/integridade" element={<IntegridadePage />} />
            <Route path="/comparar" element={<ComparadorPage />} />
            <Route path="/fontes" element={<FontesPage />} />
            <Route path="/catalogo" element={<CatalogoPage />} />
            <Route path="/indicadores" element={<IndicadoresPage />} />
            <Route path="/relacionar" element={<RelacionarPage />} />
            <Route path="/lentes" element={<LentesPage />} />
            <Route path="/descobertas" element={<DescobertasPage />} />
            <Route path="/bancada" element={<BancadaPage />} />
            <Route path="/objetos/:type" element={<ObjetosPage />} />
            <Route path="/objeto/:type/:id" element={<ObjetoPage />} />
            <Route path="/perguntar" element={<PerguntarPage />} />
          </Routes>
        </Suspense>
      </AppShell>
    </BrowserRouter>
  );
}
