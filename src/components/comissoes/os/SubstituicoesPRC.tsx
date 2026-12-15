import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { comissoesNoSupabase } from "@/lib/comissoes/banco";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { liberarTravado, podeTentarDeNovo, type PedidoSubstituicao } from "@/lib/comissoes/sienge/filaSubstituicao";
import { gerarPedidosPendentes, listarSubstituicoes, substituirAgora, tentarDeNovo } from "@/lib/comissoes/sienge/substituicao";

/** Aguardando, ou "substituindo" há tanto tempo que o robô com certeza parou. */
const podeExecutar = (p: PedidoSubstituicao) => p.status === "pendente" || liberarTravado(p, new Date())?.status === "pendente";

function situacao(p: PedidoSubstituicao): { rotulo: string; cor: string } {
  if (p.status === "pendente") return { rotulo: "Aguardando substituição", cor: "bg-amber-100 text-amber-900" };
  if (p.status === "executando") return { rotulo: "Substituindo", cor: "bg-sky-100 text-sky-900" };
  if (p.status === "erro") return { rotulo: "Erro", cor: "bg-red-100 text-red-800" };
  if (p.teste_seco) return { rotulo: "Teste seco concluído", cor: "bg-slate-100 text-slate-700" };
  return { rotulo: "Substituída", cor: "bg-emerald-100 text-emerald-800" };
}

/**
 * Andamento da baixa de cada PRC por substituição pela NF, feita pelo robô no Sienge. No registro de uma OS, recebe o
 * número dela e os documentos das NF já criadas.
 */
export function SubstituicoesPRC({ numeroOS, documentosNF }: { numeroOS?: string; documentosNF?: string[] } = {}) {
  const qc = useQueryClient();
  const consulta = useQuery({
    queryKey: ["substituicoes-prc"],
    queryFn: listarSubstituicoes,
    // Enquanto há algo na fila, acompanha o robô sem a pessoa precisar recarregar.
    refetchInterval: (q) => {
      if (q.state.data?.pedidos.some((p) => p.status === "executando")) return 3_000;
      return q.state.data?.modo !== "desligado" && q.state.data?.pedidos.some((p) => p.status === "pendente") ? 10_000 : false;
    },
  });
  const atualizar = () => void qc.invalidateQueries({ queryKey: ["substituicoes-prc"] });
  const repetir = useMutation({ mutationFn: tentarDeNovo, onSuccess: atualizar });
  const gerar = useMutation({ mutationFn: () => gerarPedidosPendentes(numeroOS), onSuccess: atualizar });
  const iniciar = useMutation({ mutationFn: (id: string) => substituirAgora(id), onSettled: atualizar });

  const pedidos = (consulta.data?.pedidos ?? []).filter((p) => !numeroOS || p.numero_os === numeroOS);
  const modo = consulta.data?.modo;
  const trabalhando = !!consulta.data?.pedidos.some((p) => p.status === "executando" && !podeExecutar(p));
  const erro = (consulta.error ?? repetir.error ?? gerar.error) as Error | null;
  const faltaPedido = !numeroOS || (!!consulta.data && !!documentosNF?.some((d) => !pedidos.some((p) => p.documento_nf === d)));

  return (
    <section aria-label="Substituição da PRC" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[15px] font-bold text-[#14223d]">Substituição da PRC pela NF</h3>
        {faltaPedido && (
          <Button type="button" variant="outline" size="sm" disabled={gerar.isPending} onClick={() => gerar.mutate()}>
            {gerar.isPending ? "Procurando…" : numeroOS ? "Pedir substituição" : "Gerar pedidos pendentes"}
          </Button>
        )}
      </div>

      {consulta.data?.modo === "desligado" && <p className="text-sm text-amber-800">O robô está desligado: os pedidos ficam aguardando. Ligue em Configurações › Sienge.</p>}
      {consulta.data?.modo === "teste_seco" && <p className="text-sm text-[#44587c]">Robô em teste seco: a tela do Sienge é preenchida, mas nenhuma baixa é feita.</p>}
      {gerar.isSuccess && <p role="status" className="text-sm text-[#44587c]">{gerar.data === 0 ? "Não há NF sem pedido de substituição." : `${gerar.data} pedido(s) colocados na fila.`}</p>}
      {erro && <p role="alert" className="text-sm text-destructive">Não foi possível consultar a substituição: {erro.message}</p>}
      {iniciar.error && <p role="alert" className="text-sm text-destructive">Não foi possível substituir: {(iniciar.error as Error).message}</p>}
      {trabalhando && <p role="status" className="text-sm text-[#44587c]">O robô está fazendo a substituição no Sienge.{!comissoesNoSupabase && " Se abrir uma janela do Chrome pedindo login, entre com o Usuário Teste."}</p>}

      {pedidos.length === 0 ? (
        !erro && <p className="text-sm text-[#5a6f92]">{consulta.isLoading ? "Carregando…" : "Nenhuma substituição pedida ainda. Ela entra na fila quando a NF é criada."}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#c9d9f0] bg-white">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#f5f8fd]">
                <TableHead>OS</TableHead>
                <TableHead>Beneficiário</TableHead>
                <TableHead>PRC → NF</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {pedidos.map((p) => {
                const s = situacao(p);
                return (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap font-medium">{p.numero_os}</TableCell>
                    <TableCell className="font-semibold text-[#14223d]">{p.beneficiario}</TableCell>
                    <TableCell className="whitespace-nowrap text-[12.5px] text-[#44587c]">
                      {p.bill_id_prc ?? "?"} → {p.bill_id_nf ?? "?"}
                    </TableCell>
                    <TableCell className="text-right font-bold tabular-nums">{formatarBRL(p.valor_centavos)}</TableCell>
                    <TableCell>
                      <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${s.cor}`}>{s.rotulo}</span>
                      {p.mensagem && <div className="mt-1 max-w-md text-[12.5px] text-[#5a6f92]">{p.mensagem}</div>}
                    </TableCell>
                    <TableCell className="text-right">
                      {/* No ar, o robô do servidor pega a fila sozinho: não há o que mandar executar daqui. */}
                      {!comissoesNoSupabase && modo !== "desligado" && podeExecutar(p) && (
                        <Button type="button" size="sm" className="whitespace-nowrap" disabled={iniciar.isPending || trabalhando} onClick={() => iniciar.mutate(p.id)}>
                          {modo === "teste_seco" ? "Testar agora" : "Substituir agora"}
                        </Button>
                      )}
                      {podeTentarDeNovo(p) && (
                        <Button type="button" variant="outline" size="sm" disabled={repetir.isPending} onClick={() => repetir.mutate(p)}>
                          {p.teste_seco && p.status === "concluido" ? "Colocar na fila de novo" : "Tentar de novo"}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}
