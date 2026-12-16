import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Check, Clock, FileDown, Loader2, Mail, PenLine, RefreshCw, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import {
  ROTULO_STATUS_SIGNATARIO,
  assinaturaEmAndamento,
  problemasDoEnvio,
  proximoASssinar,
  resumoDaAssinatura,
  signatariosDaSimulacao,
  type AssinaturaSimulacao,
  type ClienteParaAssinatura,
  type StatusSignatarioAssinatura,
  type TomAssinatura,
} from '@/lib/assinatura';
import { anularAssinatura, atualizarAssinatura, baixarPdfAssinado, enviarParaAssinatura } from '@/lib/assinaturaApi';
import { marcadoresDoPdf } from '@/lib/marcadoresAssinatura';
import type { TipoVenda } from '@/lib/tiposDeVenda';

const CORES: Record<TomAssinatura, { fundo: string; texto: string }> = {
  neutro: { fundo: '#f3f6fb', texto: '#44546e' },
  andamento: { fundo: '#eef2f9', texto: '#2c4f9e' },
  sucesso: { fundo: '#e3f6ee', texto: '#0b7a55' },
  erro: { fundo: '#fdeaea', texto: '#b42323' },
};

/** Texto pequeno e clicável sob o status da simulação: leva direto ao diálogo. */
export function EtiquetaAssinatura({
  assinatura,
  onClick,
}: {
  assinatura: AssinaturaSimulacao | null | undefined;
  onClick: () => void;
}) {
  const { texto, tom } = resumoDaAssinatura(assinatura);
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title="Assinatura eletrônica"
      className="mt-1 flex items-center gap-1 text-[12px] font-bold hover:underline"
      style={{ color: CORES[tom].texto }}
    >
      <PenLine className="h-3 w-3" />
      {texto}
    </button>
  );
}

const ICONE_SIGNATARIO: Record<StatusSignatarioAssinatura, typeof Check> = {
  aguardando: Clock,
  enviado: Mail,
  em_assinatura: Mail,
  assinado: Check,
  recusado: X,
  falhou: X,
};

const TOM_SIGNATARIO: Record<StatusSignatarioAssinatura, TomAssinatura> = {
  aguardando: 'neutro',
  enviado: 'andamento',
  em_assinatura: 'andamento',
  assinado: 'sucesso',
  recusado: 'erro',
  falhou: 'erro',
};

const dataHora = (iso: string) => format(new Date(iso), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });

interface Props {
  aberto: boolean;
  onFechar: () => void;
  simulacaoId: string;
  clienteNome: string;
  empreendimento: string;
  unidade: string;
  tipoVenda: TipoVenda;
  clientes: ClienteParaAssinatura[];
  assinatura: AssinaturaSimulacao | null | undefined;
  /** Quem só consulta (corretor vinculado) vê o andamento, mas não envia nem anula. */
  podeEnviar: boolean;
  onAtualizada: (assinatura: AssinaturaSimulacao) => void;
  /** PDF oficial da intenção em base64, gerado só na hora do envio. */
  gerarPdf: () => Promise<{ base64: string; nomeArquivo: string }>;
}

/**
 * Assinatura eletrônica da intenção: o mesmo diálogo envia e acompanha.
 * Antes do envio mostra quem vai assinar e em que ordem; depois, o andamento de cada cliente.
 */
export function AssinaturaDialog({
  aberto,
  onFechar,
  simulacaoId,
  clienteNome,
  empreendimento,
  unidade,
  tipoVenda,
  clientes,
  assinatura,
  podeEnviar,
  onAtualizada,
  gerarPdf,
}: Props) {
  const { toast } = useToast();
  const [ocupado, setOcupado] = useState<'enviar' | 'atualizar' | 'anular' | 'baixar' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [confirmandoAnular, setConfirmandoAnular] = useState(false);

  const signatarios = signatariosDaSimulacao(clientes);
  const problemas = problemasDoEnvio(clientes);
  const jaEnviada = !!assinatura && assinatura.status !== 'anulado';
  const emAndamento = assinaturaEmAndamento(assinatura);
  const proximo = proximoASssinar(assinatura);
  const resumo = resumoDaAssinatura(assinatura);

  const atualizar = async (silencioso = false) => {
    setOcupado('atualizar');
    setErro(null);
    try {
      onAtualizada(await atualizarAssinatura(simulacaoId));
      if (!silencioso) toast({ title: 'Status atualizado' });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  // Ao abrir com a assinatura em andamento, já traz o status mais recente. Com todos já
  // assinados, a consulta traz a situação do anexo no CV (e tenta de novo se tiver falhado).
  useEffect(() => {
    if (aberto && emAndamento) void atualizar(true);
    else if (aberto && assinatura?.status === 'assinado') void atualizar(true);
    if (!aberto) {
      setErro(null);
      setConfirmandoAnular(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto]);

  const enviar = async () => {
    setOcupado('enviar');
    setErro(null);
    try {
      const pdf = await gerarPdf();
      const marcadores = marcadoresDoPdf(signatarios.length, tipoVenda);
      const r = await enviarParaAssinatura({
        simulacaoId,
        pdfBase64: pdf.base64,
        nomeArquivo: pdf.nomeArquivo,
        assunto: `Intenção de compra · ${empreendimento}${unidade ? ` · ${unidade}` : ''}`,
        corpo:
          'Olá! Segue a intenção de compra da sua unidade para assinatura eletrônica. ' +
          'Leia o documento e clique em Assinar. Em caso de dúvida, fale com o seu corretor.',
        signatarios: signatarios.map(({ nome, email }) => ({ nome, email })),
        marcadoresAssinatura: marcadores.assinatura,
        marcadoresTermo: marcadores.termo,
      });
      onAtualizada(r);
      toast({ title: 'Enviado para assinatura', description: `${signatarios[0]?.nome || 'O titular'} recebe o e-mail primeiro.` });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const anular = async () => {
    setOcupado('anular');
    setErro(null);
    try {
      onAtualizada(await anularAssinatura(simulacaoId));
      setConfirmandoAnular(false);
      toast({ title: 'Envio anulado', description: 'Você pode enviar de novo quando quiser.' });
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const baixar = async () => {
    setOcupado('baixar');
    setErro(null);
    try {
      await baixarPdfAssinado(simulacaoId, clienteNome);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(null);
    }
  };

  const botao = 'flex items-center gap-2 rounded-[10px] px-5 py-2.5 text-sm font-bold disabled:opacity-60';

  return (
    <Dialog open={aberto} onOpenChange={(v) => { if (!v && !ocupado) onFechar(); }}>
      <DialogContent className="max-h-[88dvh] w-[calc(100%-2rem)] max-w-2xl overflow-x-hidden overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PenLine className="h-5 w-5 text-[#2c4f9e]" />
            Assinatura eletrônica
          </DialogTitle>
          <DialogDescription className="break-words">
            {clienteNome}{empreendimento ? ` · ${empreendimento}` : ''}
          </DialogDescription>
        </DialogHeader>

        {jaEnviada ? (
          <>
            <div
              className="rounded-[12px] px-4 py-3 text-sm font-bold"
              style={{ background: CORES[resumo.tom].fundo, color: CORES[resumo.tom].texto }}
            >
              {resumo.texto}
              {proximo && (
                <div className="mt-0.5 text-[13px] font-semibold">
                  Aguardando {proximo.nome || `cliente ${proximo.ordem}`} · {proximo.email}
                </div>
              )}
              {assinatura!.status === 'assinado' && (
                <div className="mt-0.5 text-[13px] font-semibold">Todos assinaram. O PDF assinado está disponível.</div>
              )}
              {assinatura!.cv?.enviadoEm && (
                <div className="mt-0.5 text-[13px] font-semibold">
                  Anexado ao pré-cadastro {assinatura!.cv.precadastroId} no CV.
                </div>
              )}
              {assinatura!.cv?.erro && (
                <div role="alert" className="mt-1 text-[13px] font-semibold text-[#b42323]">
                  Ainda não foi anexado no CV: {assinatura!.cv.erro} Clique em Atualizar status para tentar de novo.
                </div>
              )}
            </div>

            <ol className="grid gap-2">
              {[...assinatura!.signatarios].sort((a, b) => a.ordem - b.ordem).map((s) => {
                const Icone = ICONE_SIGNATARIO[s.status];
                const cor = CORES[TOM_SIGNATARIO[s.status]];
                return (
                  <li key={s.ordem} className="flex items-center gap-3 rounded-[12px] border border-[#e6ecf5] px-3.5 py-3">
                    <span className="grid h-8 w-8 flex-none place-items-center rounded-full" style={{ background: cor.fundo, color: cor.texto }}>
                      <Icone className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="break-words font-bold text-[#0d1b33]">
                        {s.ordem}. {s.nome || `Cliente ${s.ordem}`}
                      </div>
                      <div className="break-all text-[13px] text-[#74849c]">{s.email}</div>
                    </div>
                    <div className="max-w-[45%] flex-none text-right text-[13px] font-bold" style={{ color: cor.texto }}>
                      {ROTULO_STATUS_SIGNATARIO[s.status]}
                      {s.assinadoEm && <div className="font-semibold text-[#74849c]">{dataHora(s.assinadoEm)}</div>}
                    </div>
                  </li>
                );
              })}
            </ol>
            <p className="text-[13px] text-[#74849c]">Enviado em {dataHora(assinatura!.enviadoEm)}.</p>
          </>
        ) : (
          <>
            <p className="text-sm text-[#44546e]">
              Cada cliente recebe o documento por e-mail, <b>um por vez</b>, na ordem abaixo. O próximo só recebe depois que o anterior assinar.
            </p>
            <ol className="grid gap-2">
              {signatarios.map((s) => (
                <li key={s.ordem} className="flex items-center gap-3 rounded-[12px] border border-[#e6ecf5] px-3.5 py-3">
                  <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-[#eef2f9] text-sm font-bold text-[#2c4f9e]">
                    {s.ordem}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-bold text-[#0d1b33]">
                      {s.nome || `Cliente ${s.ordem}`} {s.titular && <span className="text-[12px] font-semibold text-[#74849c]">· titular</span>}
                    </div>
                    <div className="truncate text-[13px] text-[#74849c]">{s.email || 'sem e-mail'}</div>
                  </div>
                </li>
              ))}
            </ol>
            {problemas.length > 0 && (
              <div role="alert" className="rounded-[12px] bg-[#fdeaea] px-4 py-3 text-sm font-semibold text-[#b42323]">
                {problemas.map((p) => (
                  <div key={p}>{p}</div>
                ))}
                <div className="mt-1 font-normal">
                  O e-mail vem do cadastro da simulação. Corrija o cadastro em uma nova simulação (Duplicar) e envie por ela.
                </div>
              </div>
            )}
          </>
        )}

        {erro && (
          <p role="alert" className="text-sm font-semibold text-[#b42323]">
            {erro}
          </p>
        )}

        {confirmandoAnular && (
          <div className="rounded-[12px] bg-[#fdeaea] px-4 py-3 text-sm text-[#b42323]">
            <b>Anular este envio?</b> Os clientes deixam de poder assinar este documento. Você pode enviar de novo depois.
            <div className="mt-2 flex gap-2">
              <button type="button" onClick={anular} disabled={!!ocupado} className={`${botao} bg-[#d93b3b] text-white hover:bg-[#c02f2f]`}>
                {ocupado === 'anular' && <Loader2 className="h-4 w-4 animate-spin" />} Anular envio
              </button>
              <button type="button" onClick={() => setConfirmandoAnular(false)} disabled={!!ocupado} className={`${botao} border border-[#e6ecf5] bg-white text-[#0d1b33]`}>
                Voltar
              </button>
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {jaEnviada ? (
            <>
              {assinatura!.status === 'assinado' && (
                <button type="button" onClick={baixar} disabled={!!ocupado} className={`${botao} bg-[#2c4f9e] text-white hover:bg-[#213f7f]`}>
                  {ocupado === 'baixar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                  Baixar PDF assinado
                </button>
              )}
              {emAndamento && podeEnviar && !confirmandoAnular && (
                <button type="button" onClick={() => setConfirmandoAnular(true)} disabled={!!ocupado} className={`${botao} border border-[#e6ecf5] bg-white text-[#b42323] hover:bg-[#fdeaea]`}>
                  Anular envio
                </button>
              )}
              <button
                type="button"
                onClick={() => void atualizar()}
                disabled={!!ocupado}
                className={`${botao} ${assinatura!.status === 'assinado' ? 'border border-[#e6ecf5] bg-white text-[#0d1b33] hover:bg-[#f3f6fb]' : 'bg-[#2c4f9e] text-white hover:bg-[#213f7f]'}`}
              >
                {ocupado === 'atualizar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Atualizar status
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onFechar} disabled={!!ocupado} className={`${botao} border border-[#e6ecf5] bg-white text-[#0d1b33] hover:bg-[#f3f6fb]`}>
                Fechar
              </button>
              {podeEnviar && (
                <button
                  type="button"
                  onClick={enviar}
                  disabled={!!ocupado || problemas.length > 0}
                  className={`${botao} bg-[#2c4f9e] text-white hover:bg-[#213f7f]`}
                >
                  {ocupado === 'enviar' ? <Loader2 className="h-4 w-4 animate-spin" /> : <PenLine className="h-4 w-4" />}
                  {ocupado === 'enviar' ? 'Enviando...' : 'Enviar para assinatura'}
                </button>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
