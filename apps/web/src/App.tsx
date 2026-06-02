import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { InsightsPage } from "./pages/InsightsPage";
import { SearchPage } from "./pages/SearchPage";
import { EntitiesPage } from "./pages/EntitiesPage";
import { SocietyPage } from "./pages/SocietyPage";
import { SituacaoPage } from "./pages/SituacaoPage";
import { ContractDetail } from "./pages/ContractDetail";

// A vista 3D (three.js) é pesada — carrega só quando se visita /rede.
const GraphPage = lazy(() => import("./pages/GraphPage").then((m) => ({ default: m.GraphPage })));

function Loading() {
  return <div className="flex h-dvh items-center justify-center text-sm text-muted">A carregar…</div>;
}

export function App() {
  return (
    <BrowserRouter>
      <Suspense fallback={<Loading />}>
        <Routes>
          <Route path="/" element={<InsightsPage />} />
          <Route path="/situacao" element={<SituacaoPage />} />
          <Route path="/sociedade" element={<SocietyPage />} />
          <Route path="/rede" element={<GraphPage />} />
          <Route path="/explorar" element={<SearchPage />} />
          <Route path="/entidades" element={<EntitiesPage />} />
          <Route path="/contratos/:id" element={<ContractDetail />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
