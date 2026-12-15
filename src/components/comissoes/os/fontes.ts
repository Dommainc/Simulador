import { Font } from "@react-pdf/renderer";
// As mesmas fontes dos PDFs do simulador (src/lib/pdfGenerator.ts), para a OS ter a cara do sistema.
import poppinsRegular from "@/assets/fonts/Poppins-Regular.ttf";
import poppinsSemiBold from "@/assets/fonts/Poppins-SemiBold.ttf";
import poppinsBold from "@/assets/fonts/Poppins-Bold.ttf";

/** `texto` e `titulo` são a mesma família no layout atual; `mono` serve para os valores em R$ e o CNPJ. */
export type FontesPDF = { texto: string; titulo: string; mono: string };

/** Fontes padrão do PDF (embutidas no react-pdf). Usadas nos testes e como reserva. */
export const FONTES_PADRAO: FontesPDF = { texto: "Helvetica", titulo: "Helvetica", mono: "Courier" };

let registradas = false;

/** Registra a Poppins no react-pdf (o simulador não tem fonte monoespaçada: os valores usam a Poppins semibold). Só no navegador. */
export function registrarFontesPDF(): FontesPDF {
  if (!registradas) {
    Font.register({
      family: "Poppins",
      fonts: [
        { src: poppinsRegular, fontWeight: 400 },
        { src: poppinsSemiBold, fontWeight: 500 },
        { src: poppinsSemiBold, fontWeight: 600 },
        { src: poppinsBold, fontWeight: 700 },
      ],
    });
    // Sem hifenização automática (nomes e valores não devem ser quebrados).
    Font.registerHyphenationCallback((palavra) => [palavra]);
    registradas = true;
  }
  return { texto: "Poppins", titulo: "Poppins", mono: "Poppins" };
}
