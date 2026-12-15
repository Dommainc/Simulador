import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ConferenciaDetalhe, ConferenciaRodape } from '@/components/admin/ConferenciaDetalhe';
import { ConferenciaResumo } from '@/components/admin/ConferenciaResumo';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { lerConfigConferencia } from '@/lib/conferenciaConfig';
import { estadoBotaoConferencia, idPreCadastro } from '@/lib/conferenciaDocumentos';
import {
  agenteParado,
  criarPedido,
  detalheConferencia,
  pedidoAtivo,
  rotuloStatusPedido,
  ultimaConferencia,
  ultimoPedido,
  type Pedido,
  type ResumoConferencia,
} from '@/lib/conferenciaPedidos';
import type { DocumentoConferido } from '@/lib/conferenciaTipos';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  simulacao: { id: string; cliente_nome: string; dados_completos: { precadastro_id?: unknown } | null };
}

const INTERVALO_DE_CONSULTA = 5000;
const quando = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });

/**
 * Conferência dos documentos do pré-cadastro vinculado à simulação. O pedido vai para uma fila e o
 * agente, aberto no computador, o executa em teste seco (nada é enviado ao CV). A tela mostra o
 * andamento e o último resultado. Quem pode pedir é quem tem `conferencia_cv.executar`.
 */
export function ConferirDocumentosDialog({ aberto, onFechar, simulacao }: Props) {
  const { can, user } = useAuth();
  const { toast } = useToast();
  const precadastroId = idPreCadastro(simulacao);

  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [conferencia, setConferencia] = useState<ResumoConferencia | null>(null);
  const [documentos, setDocumentos] = useState<DocumentoConferido[] | null>(null);
  const [carregandoDetalhe, setCarregandoDetalhe] = useState(false);
  const [agenteAtivo, setAgenteAtivo] = useState<boolean | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);

  // Ao abrir: as três consultas leves, em paralelo. Os achados só entram quando o usuário pede.
  useEffect(() => {
    if (!aberto) return;
    // Sem pré-cadastro não há o que consultar: a tela já pode mostrar o motivo.
    if (precadastroId === null) {
      setCarregando(false);
      return;
    }
    let cancelado = false;
    setCarregando(true);
    setDocumentos(null);
    Promise.all([lerConfigConferencia(), ultimoPedido(precadastroId), ultimaConferencia(precadastroId)])
      .then(([config, ped, resumo]) => {
        if (cancelado) return;
        setAgenteAtivo(config ? config.ativo : null);
        setPedido(ped);
        setConferencia(resumo);
        setErro(null);
      })
      .catch((e: unknown) => !cancelado && setErro(e instanceof Error ? e.message : 'Não foi possível consultar a conferência.'))
      .finally(() => !cancelado && setCarregando(false));
    return () => {
      cancelado = true;
    };
  }, [aberto, precadastroId]);

  // Enquanto o pedido está em andamento, só ele é consultado de novo (uma linha, uma coluna).
  // Quando termina, busca o resumo novo uma vez.
  const ativo = pedidoAtivo(pedido);
  useEffect(() => {
    if (!aberto || !ativo || precadastroId === null) return;
    const timer = setInterval(() => {
      ultimoPedido(precadastroId)
        .then(async (ped) => {
          setPedido(ped);
          if (!pedidoAtivo(ped)) setConferencia(await ultimaConferencia(precadastroId));
        })
        .catch(() => undefined);
    }, INTERVALO_DE_CONSULTA);
    return () => clearInterval(timer);
  }, [aberto, ativo, precadastroId]);

  // Os achados vêm logo depois do resumo, sem segurar a abertura: o resumo já aparece sozinho.
  const conferenciaId = conferencia?.id ?? null;
  useEffect(() => {
    if (!aberto || conferenciaId === null) return;
    let cancelado = false;
    setDocumentos(null);
    setCarregandoDetalhe(true);
    detalheConferencia(conferenciaId)
      .then((docs) => !cancelado && setDocumentos(docs))
      .catch((e: unknown) => !cancelado && setErro(e instanceof Error ? e.message : 'Não foi possível abrir os achados.'))
      .finally(() => !cancelado && setCarregandoDetalhe(false));
    return () => {
      cancelado = true;
    };
  }, [aberto, conferenciaId]);

  const estado = estadoBotaoConferencia({
    podeExecutar: can('conferencia_cv.executar'),
    precadastroId,
    pedidoAtivo: ativo,
    agenteAtivo,
  });

  const pedir = async () => {
    if (!user || precadastroId === null) return;
    setEnviando(true);
    setErro(null);
    try {
      await criarPedido(precadastroId, user.id);
      toast({ title: 'Conferência pedida', description: 'O agente executa assim que estiver aberto no computador.' });
      setPedido(await ultimoPedido(precadastroId));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível pedir a conferência.');
    } finally {
      setEnviando(false);
      setConfirmando(false);
    }
  };

  const podePedir = estado.visivel && estado.habilitado;

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="block max-h-[88vh] w-[calc(100%-2rem)] max-w-[600px] overflow-y-auto border-[#e6ebf4] bg-white p-0 font-jakarta text-[#14223d] sm:rounded-[18px]">
        <DialogHeader className="space-y-1 px-[22px] pr-12 pt-5 text-left">
          <DialogTitle className="text-[17px] font-extrabold">Conferência de documentos</DialogTitle>
          <DialogDescription className="break-words text-[12.5px] text-[#5b6b8a]">
            {precadastroId !== null ? `${simulacao.cliente_nome} · Pré-cadastro #${precadastroId}` : simulacao.cliente_nome}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 px-[22px] py-4">
          {carregando && precadastroId !== null && (
            <p className="flex items-center gap-2 text-sm text-[#5b6b8a]">
              <Loader2 className="h-4 w-4 animate-spin" /> Consultando…
            </p>
          )}

          {erro && (
            <p role="alert" className="rounded-[10px] border border-[#f4d5d2] bg-[#fef7f6] p-3 text-sm text-[#9a1d13]">
              {erro}
            </p>
          )}

          {/* O pedido só aparece enquanto anda ou quando deu erro: concluído, o resultado já diz tudo. */}
          {pedido && !carregando && (ativo || pedido.status === 'erro') && (
            <section className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={pedido.status === 'erro' ? 'destructive' : 'secondary'} className="gap-1">
                  {ativo && <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" />}
                  {rotuloStatusPedido(pedido.status)}
                </Badge>
                <span className="text-xs text-[#5b6b8a]">pedido em {quando(pedido.criado_em)}</span>
              </div>
              {pedido.status === 'erro' && pedido.mensagem_erro && (
                <p className="rounded-[10px] border border-[#f4d5d2] bg-[#fef7f6] p-3 text-sm text-[#9a1d13]">{pedido.mensagem_erro}</p>
              )}
              {agenteParado(pedido) && (
                <p className="text-sm text-[#7a4a06]">
                  O agente ainda não pegou o pedido. Ele precisa estar aberto no computador para atender.
                </p>
              )}
            </section>
          )}

          {conferencia && !carregando && (
            <section className="space-y-4">
              <ConferenciaResumo veredito={conferencia.veredito} geradoEm={conferencia.gerado_em} />
              {documentos ? (
                <ConferenciaDetalhe documentos={documentos} />
              ) : (
                carregandoDetalhe && (
                  <p className="flex items-center gap-2 text-sm text-[#5b6b8a]">
                    <Loader2 className="h-4 w-4 animate-spin" /> Carregando os documentos…
                  </p>
                )
              )}
            </section>
          )}

          {!conferencia && !carregando && !pedido && precadastroId !== null && (
            <p className="text-sm text-[#5b6b8a]">Este pré-cadastro ainda não foi conferido.</p>
          )}
        </div>

        {!carregando && (
          <footer className="space-y-3 border-t border-[#eef1f7] px-[22px] py-3.5">
            {!estado.visivel ? (
              <p className="text-sm text-[#5b6b8a]">Você não tem permissão para pedir a conferência de documentos.</p>
            ) : !estado.habilitado ? (
              <p className="text-sm text-[#5b6b8a]">{estado.motivo}</p>
            ) : (
              confirmando && (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">
                    Esta conferência usa créditos da IA e roda em teste seco: nada é enviado ao CV. Confirmar?
                  </span>
                  <Button disabled={enviando} onClick={() => void pedir()}>
                    {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar'}
                  </Button>
                  <Button variant="outline" disabled={enviando} onClick={() => setConfirmando(false)}>Cancelar</Button>
                </div>
              )
            )}
            <ConferenciaRodape link={conferencia?.link ?? null} aviso={!!conferencia}>
              {podePedir && !confirmando && (
                <Button className="h-11 rounded-[10px] px-4 text-[13px] font-bold" onClick={() => setConfirmando(true)}>
                  {conferencia ? 'Conferir novamente' : 'Conferir documentos'}
                </Button>
              )}
            </ConferenciaRodape>
          </footer>
        )}
      </DialogContent>
    </Dialog>
  );
}
