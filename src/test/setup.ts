import "@testing-library/jest-dom";
import { configure } from "@testing-library/dom";

// findBy*/waitFor esperam até 1 s por padrão; com a suíte inteira em paralelo, telas pesadas às vezes passam disso.
configure({ asyncUtilTimeout: 3000 });

// Testes com `@vitest-environment node` (ex.: o PDF da OS, gerado pelo react-pdf) não têm window.
if (typeof window !== "undefined") {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => {},
    }),
  });

  // O jsdom avisa "Not implemented: window.scrollTo" em vez de ignorar.
  window.scrollTo = (() => {}) as typeof window.scrollTo;
}

// APIs do navegador que o jsdom não implementa e que os componentes Radix (telas de comissões) usam.
class ResizeObserverFalso {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverFalso as unknown as typeof ResizeObserver;
if (typeof Element !== "undefined" && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
