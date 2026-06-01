import { BrowserRouter, Routes, Route } from "react-router-dom";
import { InsightsPage } from "./pages/InsightsPage";
import { SearchPage } from "./pages/SearchPage";
import { ContractDetail } from "./pages/ContractDetail";

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<InsightsPage />} />
        <Route path="/explorar" element={<SearchPage />} />
        <Route path="/contratos/:id" element={<ContractDetail />} />
      </Routes>
    </BrowserRouter>
  );
}
