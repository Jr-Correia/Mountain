import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./index.css";
import "./console.css";

// Sem React.StrictMode: o double-mount de dev do StrictMode entra em corrida com a
// init assíncrona (DuckDB/WebGL) do Cosmograph e deixava a rede em branco de forma
// intermitente. StrictMode só duplica em dev — produção nunca foi afetada.
createRoot(document.getElementById("root")!).render(<App />);
