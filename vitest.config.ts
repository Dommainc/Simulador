import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // Com o módulo de comissões a suíte passou de 1.100 testes; rodando tudo em paralelo, testes de tela pesados
    // (ex.: calculosLimitePrazo, ~3 s sozinho) passavam do limite padrão de 5 s só pela carga da máquina.
    testTimeout: 15_000,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
