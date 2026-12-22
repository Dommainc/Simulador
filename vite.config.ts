import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { docusignLocal } from "./dev/docusignLocal";
import { cvLocal } from "./dev/cvLocal";
import { comissoesLocal } from "./dev/comissoesLocal";
import { andamentoLocal } from "./dev/andamentoLocal";

const origemLocal: Plugin = {
  name: "localhost-origin",
  configureServer(server) {
    // As integrações permitem localhost; 127.0.0.1 é outra origem para CORS.
    server.middlewares.use((req, res, next) => {
      if (req.headers.host === "127.0.0.1:8080") {
        res.writeHead(302, { Location: `http://localhost:8080${req.url || "/"}` });
        res.end();
        return;
      }
      next();
    });
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    origemLocal,
    // Assinatura DocuSign no sandbox, só no servidor de desenvolvimento (ver dev/docusignLocal.ts).
    docusignLocal(),
    // Reserva no CV: configuração local por empreendimento, só em desenvolvimento (ver dev/cvLocal.ts).
    cvLocal(),
    // Andamento do cliente no CV: a mesma leitura da função cv-andamento, só em desenvolvimento.
    andamentoLocal(),
    // Módulo de comissões (gestão e portal do corretor): banco local, CV e Sienge, só em desenvolvimento (ver dev/comissoesLocal.ts).
    comissoesLocal(),
    react(),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
