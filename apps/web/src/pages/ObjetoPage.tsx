// Página universal de objeto (Foundry SP1) — /objeto/:type/:id
import { useParams } from "react-router-dom";
import { ObjectInspector } from "../components/maven/ObjectInspector";

export function ObjetoPage() {
  const { type = "", id = "" } = useParams();
  return (
    <div style={{ padding: 24, maxWidth: 980 }}>
      <ObjectInspector type={type} id={decodeURIComponent(id)} />
    </div>
  );
}
