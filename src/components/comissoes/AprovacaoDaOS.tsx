import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { EtapasAprovacao } from "@/components/comissoes/EtapasAprovacao";
import { rotuloDoNivel } from "@/lib/comissoes/aprovacao/aprovacao";
import { CHAVE_CONSULTA_APROVACOES, listarAprovacoes } from "@/lib/comissoes/aprovacao/cliente";

/** No registro de uma OS: em que alçada a comissão está e qual é o próximo passo. */
export function AprovacaoDaOS({ osId, temNF }: { osId: string; temNF: boolean }) {
  const q = useQuery({ queryKey: CHAVE_CONSULTA_APROVACOES, queryFn: listarAprovacoes, retry: false });
  const item = q.data?.itens.find((i) => i.osId === osId);
  if (!item) return null;
  const { estado } = item;
  const link = "text-sm font-bold text-primary underline underline-offset-4";
  return (
    <section aria-label="Aprovação" className="flex flex-wrap items-center gap-3 rounded-[18px] border border-[#cfdcf0] bg-white px-5 py-4">
      <div className="mr-auto flex flex-col gap-1.5">
        <h2 className="text-lg font-bold text-navy">Aprovação</h2>
        <EtapasAprovacao decisoes={item.decisoes} estado={estado} />
        <span className="text-sm text-muted-foreground">
          {estado.situacao === "aguardando" && `Aguardando: ${rotuloDoNivel(estado.nivel)}.`}
          {estado.situacao === "aprovada" && (temNF ? "Aprovada e já no Sienge." : "Aprovada: falta gerar o título.")}
          {estado.situacao === "reprovada" && `Reprovada por ${estado.nome}: ${estado.motivo}`}
        </span>
      </div>
      {estado.situacao === "aguardando" && (
        <Link to="/dashboard/aprovar-comissoes" className={link}>
          Ir para as aprovações
        </Link>
      )}
      {estado.situacao === "aprovada" && !temNF && (
        <Link to="/dashboard/comissoes?aba=pagar" className={link}>
          Ir para A pagar
        </Link>
      )}
    </section>
  );
}
