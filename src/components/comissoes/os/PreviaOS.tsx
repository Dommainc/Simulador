import { useEffect, useMemo, useState } from "react";
import { PDFViewer } from "@react-pdf/renderer";
import type { DadosOS } from "@/lib/comissoes/os/tipos";
import logoDomma from "@/assets/comissoes/logo-os.jpg";
import { OSDocumento } from "./OSDocumento";
import { registrarFontesPDF } from "./fontes";

/** Prévia ao vivo do PDF. Espera 400 ms sem edição antes de redesenhar. Carregada sob demanda (react-pdf é pesado). */
export default function PreviaOS({ dados }: { dados: DadosOS }) {
  const fontes = useMemo(() => registrarFontesPDF(), []);
  const [atual, setAtual] = useState(dados);

  useEffect(() => {
    const t = setTimeout(() => setAtual(dados), 400);
    return () => clearTimeout(t);
  }, [dados]);

  return (
    <PDFViewer className="aspect-[210/297] w-full rounded-md border" showToolbar={false}>
      <OSDocumento dados={atual} fontes={fontes} logo={logoDomma} />
    </PDFViewer>
  );
}
