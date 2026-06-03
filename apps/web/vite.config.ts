import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const proxy = {
  "/api": { target: "http://localhost:3001", changeOrigin: true, rewrite: (p: string) => p.replace(/^\/api/, "") },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // react-globe.gl puxava uma 2ª cópia de React → "Invalid hook call" no globo.
  // Forçar uma única instância de react/react-dom resolve o erro.
  resolve: { dedupe: ["react", "react-dom"] },
  server: { proxy },
  preview: { proxy, port: 4173 },
});
