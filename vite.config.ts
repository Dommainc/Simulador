import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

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
    {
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
    },
    react(),
    mode === "development" && componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
