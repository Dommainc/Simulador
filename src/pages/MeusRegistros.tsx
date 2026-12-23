import { SimulacaoAcoesDialog, type AcaoSimulacao } from '@/components/simulacoes/SimulacaoAcoesDialog';
import { CancelarSimulacaoDialog, type AlvoCancelamento } from '@/components/simulacoes/CancelarSimulacaoDialog';
import { podeCancelarSimulacao } from '@/lib/cancelarSimulacao';
import { podeExcluirSimulacao } from '@/lib/excluirSimulacao';
import { Fragment, useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { escopoDeSimulacoes, podeVerMapa } from '@/lib/permissoes';
import { FaixaMapa } from '@/components/inicio/FaixaMapa';
import { PainelPorPerfil } from '@/components/inicio/PainelPorPerfil';
import { PainelMetas } from '@/components/inicio/PainelMetas';
import { abasDoPainel } from '@/lib/painelPerfil';
import { lerValoresOcultos, salvarValoresOcultos } from '@/lib/valoresOcultos';
import { agruparPorCliente, lerAgruparPorCliente, salvarAgruparPorCliente } from '@/lib/agruparPorCliente';
import { dataDaEtapa, pedirAtualizacaoAndamento } from '@/lib/andamentoCv';
import { corDaEtapaCv } from '@/lib/etapaCvCor';
import { etapaDoRascunho, fraseDoInicio, quandoAprovada, quandoRelativo } from '@/lib/inicio';
import { nomeDoCorretor, soCorretorVinculado } from '@/lib/corretorVinculado';
import { AcoesEmLote } from '@/components/simulacoes/AcoesEmLote';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import type { ReactNode } from 'react';
import { Loader2, Eye, Trash2, Copy, FileDown, CheckCircle2, XCircle, Send, History, MoreHorizontal, PenLine, CircleAlert, CircleCheck, ArrowRight, ShieldCheck, Download, FileCheck, FileText } from 'lucide-react';
import { VisualizarPdfDialog } from '@/components/simulacoes/VisualizarPdfDialog';
import { motivoQueImpedeEnvio, mensagemDoErroDeEnvio, type DadosDoEnvio } from '@/lib/envioAprovacao';
import { AssinaturaDialog, EtiquetaAssinatura } from '@/components/simulacoes/AssinaturaDialog';
import { ReservaCvSimulacaoDialog } from '@/components/simulacoes/ReservaCvSimulacaoDialog';
import { ConferirDocumentosDialog } from '@/components/simulacoes/ConferirDocumentosDialog';
import { reservaCvDisponivel } from '@/lib/reservaCvConfig';
import { conferenciaDisponivel } from '@/lib/recursos';
import {
  ROTULO_FILTRO_ASSINATURA,
  acaoDeAssinatura,
  passaNoFiltroDeAssinatura,
  podeEnviarParaAssinatura,
  type AssinaturaFiltro,
  type AssinaturaSimulacao,
} from '@/lib/assinatura';
import { assinaturaDisponivel, baixarPdfAssinado, listarAssinaturas } from '@/lib/assinaturaApi';
import { HeroInicio } from '@/components/inicio/HeroInicio';
import { Icone, IconeBusca } from '@/components/layout/shell/icones';
import { HistoricoAprovacaoDialog } from '@/components/simulacoes/HistoricoAprovacaoDialog';
import { FiltrosRegistrosCampos } from '@/components/simulacoes/FiltrosRegistrosCampos';
import { DuplicarSimulacaoDialog } from '@/components/simulacoes/DuplicarSimulacaoDialog';
import { format } from 'date-fns';
import { calculateTotalFamilyIncome } from '@/lib/calculations';
import { ptBR } from 'date-fns/locale';
import { useToast } from '@/hooks/use-toast';
import { patchAprovar, patchRejeitar, patchEnviarParaAprovacao } from '@/lib/simulacaoStatus';
import { rotuloDoTipo, tipoDaSimulacao } from '@/lib/tiposDeVenda';
import {
  FILTROS_VAZIOS, ROTULO_STATUS, contarFiltrosAtivos, filtrarRegistros,
  type FiltrosRegistros, type StatusFiltro,
} from '@/lib/filtrosRegistros';

interface SimulacaoRecord {
  id: string;
  created_at: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  dados_completos: any;
  /** false: a lista trouxe só parte de dados_completos (ver COLUNAS_DA_LISTA). */
  completo: boolean;
  status: string;
  motivo_rejeicao: string | null;
  aprovado_por: string | null;
  aprovado_em: string | null;
  user_id: string;
  /** Corretor vinculado: vê a simulação mesmo sem ser o autor (só leitura). */
  corretor_user_id: string | null;
  /** Andamento no CV (situação da reserva, ou do pré-cadastro sem reserva), gravado pela leitura do CV. */
  cv_etapa?: string | null;
  cv_etapa_em?: string | null;
  cv_vendido_em?: string | null;
}

/**
 * A lista não traz dados_completos inteiro — o fluxo mês a mês e o resumo pesam
 * dezenas de KB por simulação, e essa consulta era a mais cara do banco. Só vem
 * o que a tabela e os filtros usam (clientes, imóvel e imobiliária); o restante
 * é buscado ao abrir, baixar o PDF ou duplicar (comDadosCompletos).
 */
const COLUNAS_DA_LISTA =
  'id, created_at, cliente_nome, empreendimento, valor_venda, pro_soluto_final, status, motivo_rejeicao, aprovado_por, aprovado_em, user_id, corretor_user_id, ' +
  'clientes:dados_completos->clients, imovel:dados_completos->property, imobiliaria:dados_completos->intermediary->>imobiliaria_name, ' +
  'corretor_digitado:dados_completos->intermediary->>corretor_name, ' +
  'tipo_venda:dados_completos->simulation_params->>tipo_venda, ' +
  // Só para estimar em que etapa um rascunho parou (cartão Continuar do início).
  'ato:dados_completos->simulation_params->>entry_ato, financiado:dados_completos->approval_letter->>financed_value, ' +
  // O pré-cadastro vinculado (um número curto): o menu "Conferir documentos" precisa saber se há um.
  'precadastro:dados_completos->>precadastro_id';

// Andamento do cliente no CV (gravado pela leitura do CV; ver lib/andamentoCv). Fica à parte:
// se o banco ainda não tem essas colunas, a lista carrega sem elas em vez de falhar.
const COLUNAS_DO_ANDAMENTO = ', cv_etapa, cv_etapa_em, cv_vendido_em';

function registroDaLista({ clientes, imovel, imobiliaria, corretor_digitado, tipo_venda, ato, financiado, precadastro, ...s }: any): SimulacaoRecord {
  // Simulação salva sempre tem clientes e imóvel; sem os dois, não há dados_completos.
  const temDados = clientes != null || imovel != null;
  return {
    ...s,
    dados_completos: temDados
      ? {
          clients: clientes ?? [],
          property: imovel ?? {},
          intermediary: { imobiliaria_name: imobiliaria ?? undefined, corretor_name: corretor_digitado ?? undefined },
          simulation_params: { tipo_venda: tipo_venda ?? undefined, entry_ato: ato != null ? Number(ato) : undefined },
          approval_letter: { financed_value: financiado != null ? Number(financiado) : undefined },
          precadastro_id: precadastro ?? undefined,
        }
      : null,
    completo: false,
  };
}

/** "R$ 280.000" — sem centavos, como na tabela do novo layout. */
const valorInteiro = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;

/** "R$ 41 mil" ou "R$ 1,25 mi". */
const valorCompacto = (v: number): string =>
  v >= 1_000_000
    ? `R$ ${(v / 1_000_000).toFixed(2).replace('.', ',')} mi`
    : v >= 1_000
      ? `R$ ${Math.round(v / 1_000)} mil`
      : valorInteiro(v);

const CHIP_STATUS = {
  rascunho: { rotulo: 'Rascunho', fundo: '#e4edf9', texto: '#44587c', ponto: '#7d90b0' },
  aguardando_aprovacao: { rotulo: 'Em aprovação', fundo: '#fef3c7', texto: '#92400e', ponto: '#f59e0b' },
  aprovada: { rotulo: 'Aprovada', fundo: '#e3f6ec', texto: '#0f6b43', ponto: '#20ac6b' },
  rejeitada: { rotulo: 'Rejeitada', fundo: '#fdecec', texto: '#b42318', ponto: '#ef4444' },
  cancelada: { rotulo: 'Cancelada', fundo: '#e4edf9', texto: '#44587c', ponto: '#7d90b0' },
} as const;

/** Cartão da faixa de ações do início: o que pede atenção do corretor, com contagem. */
const CartaoAcao = ({
  icone,
  tom,
  titulo,
  subtitulo,
  total,
  vazio,
  extra,
  children,
}: {
  icone: ReactNode;
  tom: 'erro' | 'pendente' | 'ok';
  titulo: string;
  subtitulo: string;
  total: number;
  vazio: string;
  /** Substitui a contagem no canto do cartão (ex.: o link "Ver todas"). */
  extra?: ReactNode;
  children: ReactNode;
}) => {
  const cores = {
    erro: 'bg-[#fdecec] text-[#b42318]',
    pendente: 'bg-[#e8f0fb] text-[#1d3658]',
    ok: 'bg-[#e3f6ee] text-[#0f6b43]',
  }[tom];
  const topo = {
    erro: 'border-t-[#ef6b61]',
    pendente: 'border-t-[#3b7ae0]',
    ok: 'border-t-[#20ac6b]',
  }[tom];
  return (
    <div className={`flex flex-col overflow-hidden rounded-2xl border border-t-[3px] border-[#d6e3f5] bg-white shadow-[0_10px_24px_-18px_rgba(44,95,179,.45)] ${topo}`}>
      <div className="flex items-center gap-2.5 px-4 pb-3 pt-4">
        <span className={`grid h-8 w-8 flex-none place-items-center rounded-[10px] ${cores}`}>{icone}</span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-bold text-[#14223d]">{titulo}</div>
          <div className="text-[12.5px] text-[#5a6f92]">{subtitulo}</div>
        </div>
        {extra ?? <span className={`rounded-full px-2.5 py-[3px] text-[12px] font-bold ${cores}`}>{total}</span>}
      </div>
      {total === 0 ? <div className="border-t border-[#e4edf9] px-4 py-4 text-[13px] text-[#5a6f92]">{vazio}</div> : children}
    </div>
  );
};

/** "BL 01 · 1511", a partir do imóvel gravado na simulação. */
const unidadeDe = (s: { dados_completos: SimulacaoRecord["dados_completos"] }): string => {
  const imovel = s.dados_completos?.property;
  return [imovel?.block, imovel?.unit].filter(Boolean).join(' · ');
};

const getInitials = (name: string) =>
  name.split(' ').slice(0, 2).map(n => n[0]).join('').toUpperCase();

const MeusRegistros = () => {
  const { user, profile, can, podeAprovar, isLoading: isAuthLoading } = useAuth();
  const canCreateSimulation = can('simulacoes.criar_livre');
  const escopo = escopoDeSimulacoes(can);
  // Quem enxerga simulações de outras pessoas precisa saber de quem é cada uma.
  const veEquipe = escopo !== 'proprias';
  const navigate = useNavigate();
  const { toast } = useToast();
  const [simulacoes, setSimulacoes] = useState<SimulacaoRecord[]>([]);
  const [corretorNames, setCorretorNames] = useState<Record<string, string>>({});
  // Aba do início: abre no painel do perfil; as simulações ficam na outra aba.
  const abaDoPerfil = abasDoPainel(escopo)[0];
  const [abaInicio, setAbaInicio] = useState<'painel' | 'simulacoes'>('painel');
  const [valoresOcultos, setValoresOcultos] = useState<boolean>(lerValoresOcultos);
  useEffect(() => salvarValoresOcultos(valoresOcultos), [valoresOcultos]);
  const [agrupar, setAgrupar] = useState<boolean>(lerAgruparPorCliente);
  useEffect(() => salvarAgruparPorCliente(agrupar), [agrupar]);
  const [corretorImob, setCorretorImob] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [historicoTarget, setHistoricoTarget] = useState<string | null>(null);
  const [duplicarTarget, setDuplicarTarget] = useState<SimulacaoRecord | null>(null);
  const [approveTarget, setApproveTarget] = useState<string | null>(null);
  const [cancelarTarget, setCancelarTarget] = useState<AlvoCancelamento | null>(null);
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);
  const [motivoRejeicao, setMotivoRejeicao] = useState('');
  const [rejectLoading, setRejectLoading] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosRegistros>(FILTROS_VAZIOS);
  const atualizarFiltros = (parcial: Partial<FiltrosRegistros>) => setFiltros((anterior) => ({ ...anterior, ...parcial }));
  // A busca mora na URL: a barra superior e o campo desta tela escrevem no mesmo lugar.
  const [searchParams, setSearchParams] = useSearchParams();
  const busca = searchParams.get('busca') ?? '';
  const definirBusca = (valor: string) =>
    setSearchParams(valor.trim() ? { busca: valor } : {}, { replace: true });
  const [filtroAssinatura, setFiltroAssinatura] = useState<AssinaturaFiltro>('todas');
  const limparFiltros = () => {
    setFiltros(FILTROS_VAZIOS);
    setFiltroAssinatura('todas');
    setSearchParams({}, { replace: true });
  };
  // Descarta respostas de requisições antigas (o papel do usuário carrega de forma
  // assíncrona e dispara um segundo fetch; sem isso a resposta antiga pode chegar por último)
  const requestSeq = useRef(0);
  const tabelaRef = useRef<HTMLDivElement>(null);

  // Quem devolveu cada simulação rejeitada e quando, para o cartão Corrigir. Vem do
  // histórico de aprovações; quem não tem permissão de ler o histórico recebe lista
  // vazia (RLS), e o cartão mostra só o motivo.
  const [rejeicoes, setRejeicoes] = useState<Record<string, { nome: string | null; em: string }>>({});
  useEffect(() => {
    const ids = simulacoes.filter((s) => s.status === 'rejeitada').map((s) => s.id);
    if (ids.length === 0) { setRejeicoes({}); return; }
    let cancelado = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('simulacao_historico')
          .select('simulacao_id, usuario_nome, criado_em')
          .in('simulacao_id', ids)
          .eq('evento', 'rejeitada')
          .order('criado_em', { ascending: false });
        if (cancelado) return;
        const mapa: Record<string, { nome: string | null; em: string }> = {};
        for (const linha of data ?? []) {
          if (!mapa[linha.simulacao_id]) mapa[linha.simulacao_id] = { nome: linha.usuario_nome, em: linha.criado_em };
        }
        setRejeicoes(mapa);
      } catch {
        // Sem o histórico, o cartão continua funcionando só com o motivo.
      }
    })();
    return () => { cancelado = true; };
  }, [simulacoes]);

  /**
   * Ids dos usuários cujas simulações o gerente pode ver: ele mesmo + corretores do seu time.
   *
   * O time vem do CVCRM (`profiles.cvcrm_idtime`), que é a fonte da verdade — o mesmo
   * critério usado na autorização de pré-cadastro. As tabelas locais `teams`/`team_members`
   * não são mais consultadas.
   *
   * Gerente sem time atribuído vê apenas as próprias simulações: na dúvida sobre a qual
   * time alguém pertence, não se amplia o acesso a dado pessoal de cliente.
   */
  const fetchTeamUserIds = useCallback(async (gerenteId: string): Promise<string[]> => {
    const { data: eu } = await supabase
      .from('profiles')
      .select('cvcrm_idtime')
      .eq('user_id', gerenteId)
      .maybeSingle();

    const idtime = eu?.cvcrm_idtime;
    if (!idtime) return [gerenteId];

    const { data: membros } = await supabase
      .from('profiles')
      .select('user_id')
      .eq('cvcrm_idtime', idtime);

    const ids = (membros ?? []).map((m) => m.user_id).filter(Boolean);
    return [...new Set([gerenteId, ...ids])];
  }, []);

  const fetchSimulacoes = useCallback(async () => {
    if (!user) return;
    const seq = ++requestSeq.current;
    try {
      let filtro: string | null = null;
      if (escopo === 'todas') {
        // Perfil que vê todas as simulações
      } else if (escopo === 'time') {
        // As próprias e as dos corretores vinculados ao mesmo time
        const allowedIds = await fetchTeamUserIds(user.id);
        if (seq !== requestSeq.current) return;
        filtro = `user_id.in.(${allowedIds.join(',')}),corretor_user_id.eq.${user.id}`;
      } else {
        // Corretor vê as suas e as que o gerente criou com ele como corretor
        filtro = `user_id.eq.${user.id},corretor_user_id.eq.${user.id}`;
      }
      const consultar = (colunas: string) => {
        const q = supabase.from('simulacoes').select(colunas).order('created_at', { ascending: false });
        return filtro ? q.or(filtro) : q;
      };

      let { data: linhas, error } = await consultar(COLUNAS_DA_LISTA + COLUNAS_DO_ANDAMENTO);
      // 42703: coluna inexistente (banco ainda sem a migração do andamento no CV).
      if (error && (error as { code?: string }).code === '42703') ({ data: linhas, error } = await consultar(COLUNAS_DA_LISTA));
      if (seq !== requestSeq.current) return; // resposta obsoleta — ignora
      if (error) throw error;
      const data = (linhas ?? []).map(registroDaLista);
      setSimulacoes(data);

      // Nomes de quem criou e do corretor vinculado. Gerente/admin leem profiles;
      // o corretor não, então recebe só os nomes pela função nomes_participantes.
      const idsParticipantes = [...new Set(data.flatMap((s) => [s.user_id, s.corretor_user_id]).filter(Boolean))] as string[];
      if (idsParticipantes.length > 0) {
        const { data: perfis } = veEquipe
          ? await supabase.from('profiles').select('user_id, full_name').in('user_id', idsParticipantes)
          : await supabase.rpc('nomes_participantes' as any, { p_ids: idsParticipantes });
        if (seq !== requestSeq.current) return;
        const nameMap: Record<string, string> = {};
        ((perfis as any[]) ?? []).forEach((p: any) => { nameMap[p.user_id] = p.full_name || '—'; });
        setCorretorNames(nameMap);
      }

      if (veEquipe && data && data.length > 0) {
        // Imobiliária vem diretamente do campo intermediary da simulação
        const imobMap: Record<string, string> = {};
        data.forEach((s: any) => {
          const nome = s.dados_completos?.intermediary?.imobiliaria_name;
          if (s.id && nome) imobMap[s.id] = nome;
        });
        setCorretorImob(imobMap);
      }
    } catch (error) {
      if (seq !== requestSeq.current) return;
      if (import.meta.env.DEV) console.error('Error fetching simulacoes:', error);
      toast({ title: 'Erro ao carregar', description: 'Não foi possível carregar suas simulações.', variant: 'destructive' });
    } finally {
      if (seq === requestSeq.current) setIsLoading(false);
    }
  }, [user, escopo, veEquipe, fetchTeamUserIds, toast]);

  useEffect(() => {
    // Só busca depois que o papel do usuário terminou de carregar,
    // senão a primeira consulta sai com o papel padrão (corretor)
    if (user && !isAuthLoading) fetchSimulacoes();
  }, [user, isAuthLoading, fetchSimulacoes]);

  // Andamento no CV: ao abrir a tela, pede uma leitura em segundo plano (o servidor só lê
  // de novo depois de 30 minutos). Se algo mudou, recarrega a lista sem travar a tela.
  const andamentoPedido = useRef(false);
  useEffect(() => {
    if (!user || isAuthLoading || andamentoPedido.current) return;
    andamentoPedido.current = true;
    pedirAtualizacaoAndamento().then((mudou) => { if (mudou) fetchSimulacoes(); });
  }, [user, isAuthLoading, fetchSimulacoes]);

  const handleDelete = async (id: string) => {
    try {
      const { error } = await supabase.from('simulacoes').delete().eq('id', id);
      if (error) throw error;
      setSimulacoes((prev) => prev.filter((s) => s.id !== id));
      toast({ title: 'Simulação excluída', description: 'A simulação foi removida com sucesso.' });
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error deleting simulacao:', error);
      toast({ title: 'Erro ao excluir', description: 'Não foi possível excluir a simulação.', variant: 'destructive' });
    }
  };

  const hasManualAdjustment = (simulacao: SimulacaoRecord) => {
    const snapshot = simulacao.dados_completos;
    if (!snapshot || !Array.isArray(snapshot.flow) || snapshot.flow.length === 0) return false;
    if (snapshot.isManualMode) return true;
    return snapshot.flow.some((row: any) =>
      row?.manualProSoluto !== undefined ||
      row?.manualConstructionFee !== undefined ||
      (typeof row?.manualNotes === 'string' && row.manualNotes.trim().length > 0)
    );
  };

  /** A simulação com dados_completos inteiro: busca no banco na primeira vez e guarda na lista. */
  const comDadosCompletos = async (s: SimulacaoRecord): Promise<SimulacaoRecord | null> => {
    if (s.completo) return s;
    if (!s.dados_completos) return null;
    const { data, error } = await supabase.from('simulacoes').select('dados_completos').eq('id', s.id).single();
    if (error || !data?.dados_completos) return null;
    const completa: SimulacaoRecord = { ...s, dados_completos: data.dados_completos, completo: true };
    setSimulacoes((prev) => prev.map((x) => (x.id === s.id ? completa : x)));
    return completa;
  };

  const handleViewDetails = async (registro: SimulacaoRecord) => {
    const simulacao = await comDadosCompletos(registro);
    if (!simulacao) {
      toast({ title: 'Dados indisponíveis', description: 'Esta simulação não possui dados completos para visualização.', variant: 'destructive' });
      return;
    }
    const hasManualFlow = hasManualAdjustment(simulacao);
    const loadSimulation = {
      ...simulacao.dados_completos,
      isManualMode: hasManualFlow,
      flow: hasManualFlow ? simulacao.dados_completos.flow : (simulacao.dados_completos.flow ?? []),
      _travada: ['aguardando_aprovacao', 'aprovada', 'cancelada'].includes(simulacao.status),
    };
    navigate('/dashboard/nova-simulacao', { state: { loadSimulation, simulationId: simulacao.id } });
  };

  const buildPdfData = (simulacao: SimulacaoRecord) => {
    const d = simulacao.dados_completos;
    if (!d) return null;
    return {
      clients: d.clients || [],
      property: d.property || {},
      intermediary: d.intermediary || {},
      summary: d.summary || {},
      flow: d.flow || [],
      simulationDate: d.simulation_params?.simulation_start_date || '',
      amortizationSystem: d.approval_letter?.amortization_system,
      constructionMonths: d.simulation_params?.construction_months || 24,
      monthlyIncomeCeiling: d.monthlyIncomeCeiling || 0,
      commitmentPercentage: d.commitmentPercentage || 30,
      totalFamilyIncome: d.totalFamilyIncome || d.totalIncome || calculateTotalFamilyIncome(d.clients || []),
      hasResidualBalance: d.hasResidualBalance || false,
      residualBalance: d.residualBalance || 0,
      hasGuarantor: d.simulation_params?.has_guarantor || false,
      guarantorName: d.simulation_params?.guarantor_name || '',
      guarantorEmail: d.simulation_params?.guarantor_email || '',
      modalidade: d.simulation_params?.modalidade || '',
      tipoVenda: d.simulation_params?.tipo_venda ?? 'normal',
      pendencias: d.simulation_params?.pendencias_venda,
      simulationId: simulacao.id,
    };
  };

  const handleDownloadPdf = async (registro: SimulacaoRecord, isWatermark = false) => {
    const simulacao = await comDadosCompletos(registro);
    const pdfData = simulacao ? buildPdfData(simulacao) : null;
    if (!pdfData) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      // Import dinâmico: MeusRegistros é a primeira tela depois do login para
      // todo usuário, então jsPDF (e o que ele arrasta) só é buscado quando
      // alguém de fato clica em baixar — não no primeiro acesso ao sistema.
      const { generatePaymentFlowPdf } = await import('@/lib/pdfGenerator');
      await generatePaymentFlowPdf(pdfData, isWatermark);
    } catch {
      toast({ title: 'Erro ao gerar PDF', description: 'Não foi possível gerar o PDF desta simulação.', variant: 'destructive', duration: 5000 });
    }
  };

  const handleEnviarAprovacao = async (simulacao: SimulacaoRecord) => {
    const completa = await comDadosCompletos(simulacao);
    const motivo = motivoQueImpedeEnvio(completa?.dados_completos as DadosDoEnvio | null);
    if (motivo) {
      toast({ title: 'Não é possível enviar', description: motivo, variant: 'destructive', duration: 6000 });
      return;
    }
    try {
      const patch = patchEnviarParaAprovacao();
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', simulacao.id);
      if (error) throw error;
      setSimulacoes((prev) => prev.map((s) => s.id === simulacao.id ? { ...s, ...patch } : s));
      toast({ title: 'Enviado para aprovação', description: 'A simulação foi enviada para aprovação.' });
    } catch (erro) {
      toast({ title: 'Erro ao enviar', description: mensagemDoErroDeEnvio(erro), variant: 'destructive', duration: 6000 });
    }
  };

  // Ver o PDF na própria tela, sem baixar o arquivo. A URL do PDF é liberada ao fechar.
  const [pdfAberto, setPdfAberto] = useState<{ url: string; titulo: string } | null>(null);
  const fecharPdf = () => {
    if (pdfAberto) URL.revokeObjectURL(pdfAberto.url);
    setPdfAberto(null);
  };
  const handleVerPdf = async (registro: SimulacaoRecord, isWatermark: boolean) => {
    const simulacao = await comDadosCompletos(registro);
    const pdfData = simulacao ? buildPdfData(simulacao) : null;
    if (!pdfData) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      const { gerarPdfIntencaoUrl } = await import('@/lib/pdfGenerator');
      const url = await gerarPdfIntencaoUrl(pdfData, isWatermark);
      setPdfAberto({ url, titulo: `${registro.cliente_nome} · ${isWatermark ? 'Prévia' : 'PDF oficial'}` });
    } catch {
      toast({ title: 'Erro ao gerar PDF', description: 'Não foi possível gerar o PDF desta simulação.', variant: 'destructive', duration: 5000 });
    }
  };

  // Depois da intenção aprovada, a prévia (com marca d'água) some do menu.
  const mostraPrevia = (s: SimulacaoRecord) => !!s.dados_completos && (s.status || 'rascunho') !== 'aprovada';
  // Depois da intenção assinada, o PDF oficial some: o assinado é o que vale.
  const intencaoAssinada = (s: SimulacaoRecord) => acaoDeAssinatura(assinaturas[s.id]) === 'baixar';

  const handleAprovar = async (id: string) => {
    if (!user) {
      toast({ title: 'Sessão expirada', description: 'Entre novamente para aprovar.', variant: 'destructive', duration: 5000 });
      return;
    }
    try {
      const patch = patchAprovar(user.id);
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', id);
      if (error) throw error;
      setSimulacoes((prev) => prev.map((s) => s.id === id ? { ...s, ...patch } : s));
      toast({ title: 'Simulação aprovada', description: 'O PDF oficial já pode ser gerado.' });
    } catch {
      toast({ title: 'Erro ao aprovar', description: 'Não foi possível aprovar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setApproveTarget(null);
    }
  };

  const handleRejeitar = async () => {
    if (!rejectTarget) return;
    if (!motivoRejeicao.trim()) {
      toast({ title: 'Motivo obrigatório', description: 'Informe o motivo da rejeição.', variant: 'destructive', duration: 5000 });
      return;
    }
    setRejectLoading(true);
    try {
      const patch = patchRejeitar(motivoRejeicao.trim());
      const { error } = await supabase
        .from('simulacoes')
        .update(patch)
        .eq('id', rejectTarget);
      if (error) throw error;
      setSimulacoes((prev) => prev.map((s) => s.id === rejectTarget ? { ...s, ...patch } : s));
      toast({ title: 'Simulação rejeitada', description: 'O motivo foi registrado.' });
    } catch {
      toast({ title: 'Erro ao rejeitar', description: 'Não foi possível rejeitar a simulação.', variant: 'destructive', duration: 5000 });
    } finally {
      setRejectLoading(false);
      setRejectTarget(null);
      setMotivoRejeicao('');
    }
  };

  // Duplicar abre a cópia no simulador (com os dados atualizados do pré-cadastro,
  // ver DuplicarSimulacaoDialog); ela só é gravada quando o usuário salvar.
  const handleDuplicate = async (registro: SimulacaoRecord) => {
    const simulacao = await comDadosCompletos(registro);
    if (!simulacao) {
      toast({ title: 'Não é possível duplicar', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    setDuplicarTarget(simulacao);
  };

  // Assinatura eletrônica (DocuSign). Por ora só no ambiente de desenvolvimento.
  const [assinaturas, setAssinaturas] = useState<Record<string, AssinaturaSimulacao>>({});
  const [assinaturaAlvo, setAssinaturaAlvo] = useState<SimulacaoRecord | null>(null);
  // Reserva no CV, modo de simulação: só mostra o que seria enviado.
  const [reservaAlvo, setReservaAlvo] = useState<SimulacaoRecord | null>(null);
  // Conferência dos documentos do pré-cadastro vinculado (agente agente-conferencia-cv).
  const [conferenciaAlvo, setConferenciaAlvo] = useState<SimulacaoRecord | null>(null);
  const abrirReservaCv = async (registro: SimulacaoRecord) => {
    const simulacao = await comDadosCompletos(registro);
    if (!simulacao) {
      toast({ title: 'Dados indisponíveis', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    setReservaAlvo(simulacao);
  };
  useEffect(() => {
    if (!assinaturaDisponivel) return;
    listarAssinaturas().then(setAssinaturas).catch(() => setAssinaturas({}));
  }, []);

  const abrirAssinatura = async (registro: SimulacaoRecord) => {
    const simulacao = await comDadosCompletos(registro);
    if (!simulacao) {
      toast({ title: 'Dados indisponíveis', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    setAssinaturaAlvo(simulacao);
  };

  /** Itens de assinatura do menu: o primeiro (em destaque) é o passo seguinte para esta simulação. */
  const acoesDeAssinatura = (s: SimulacaoRecord, somenteLeitura: boolean): AcaoSimulacao[] => {
    if (!assinaturaDisponivel || (s.status || 'rascunho') !== 'aprovada') return [];
    const a = assinaturas[s.id];
    const acao = acaoDeAssinatura(a);
    const pode = podeEnviarParaAssinatura(s, a, somenteLeitura);

    if (acao === 'baixar') {
      return [
        {
          label: 'Baixar PDF assinado',
          icon: FileDown,
          destaque: true,
          onClick: () =>
            baixarPdfAssinado(s.id, s.cliente_nome).catch((e: Error) =>
              toast({ title: 'PDF assinado indisponível', description: e.message, variant: 'destructive' })),
        },
        { label: 'Ver andamento da assinatura', icon: PenLine, onClick: () => abrirAssinatura(s) },
      ];
    }
    if (acao === 'acompanhar') {
      return [{ label: 'Acompanhar assinatura', icon: PenLine, destaque: true, onClick: () => abrirAssinatura(s) }];
    }
    if (pode) {
      return [{ label: 'Enviar para assinatura', icon: PenLine, destaque: true, onClick: () => abrirAssinatura(s) }];
    }
    // Recusada, anulada ou com falha, para quem só consulta: ver o que aconteceu.
    return a ? [{ label: 'Ver andamento da assinatura', icon: PenLine, destaque: true, onClick: () => abrirAssinatura(s) }] : [];
  };
  const destacaAssinatura = (s: SimulacaoRecord) => acoesDeAssinatura(s, soVinculado(s)).some((x) => x.destaque);

  const podeBaixarOficial = (s: SimulacaoRecord) =>
    s.status !== 'cancelada'
    && ((s.status || 'rascunho') === 'aprovada' || can('simulacoes.gerenciar_todas'))
    && !!s.dados_completos;

  const filtered = filtrarRegistros(simulacoes, { ...filtros, busca }, {
    nomeCorretor: corretorNames,
    imobiliariaPorSimulacao: corretorImob,
  }).filter((s) => passaNoFiltroDeAssinatura(filtroAssinatura, assinaturas[s.id]));
  const filtrosAtivos = contarFiltrosAtivos({ ...filtros, busca }) + (filtroAssinatura !== 'todas' ? 1 : 0);

  const empreendimentosUnicos = [...new Set(simulacoes.map(s => s.empreendimento).filter(Boolean))] as string[];
  // Corretor e imobiliária só fazem sentido para quem vê simulações de outras pessoas.
  const corretoresUnicos = [...new Set(simulacoes.map(s => s.user_id))]
    .map((id) => ({ id, nome: corretorNames[id] || '—' }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const imobiliariasUnicas = [...new Set(Object.values(corretorImob))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

  // Metrics
  const totalVolume = simulacoes.reduce((s, sim) => s + (sim.valor_venda || 0), 0);

  const [acoesAbertas, setAcoesAbertas] = useState<string | null>(null);
  // Ações em lote: só para quem gerencia todas as simulações (ADM).
  const podeLote = can('simulacoes.gerenciar_todas');
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  useEffect(() => { setSelecionadas(new Set()); }, [filtros, busca, filtroAssinatura]);
  const [maisFiltros, setMaisFiltros] = useState(false);

  const nomeCriador = (s: SimulacaoRecord) => corretorNames[s.user_id] || '—';
  const nomeCorretorDa = (s: SimulacaoRecord) =>
    nomeDoCorretor(s.corretor_user_id, corretorNames, s.dados_completos?.intermediary?.corretor_name);

  const exportar = async (lista: SimulacaoRecord[] = filtered) => {
    try {
      const XLSX = await import('xlsx');
      const linhas = lista.map((s) => ({
        Cliente: s.cliente_nome,
        'Criado por': nomeCriador(s),
        Corretor: nomeCorretorDa(s),
        ...(veEquipe ? { 'Imobiliária': corretorImob[s.id] || '' } : {}),
        Empreendimento: s.empreendimento || '',
        Unidade: unidadeDe(s),
        'Valor de venda': s.valor_venda ?? '',
        'Pró-soluto': s.pro_soluto_final ?? '',
        Status: ROTULO_STATUS[(s.status || 'rascunho') as Exclude<StatusFiltro, 'todos'>] ?? s.status,
        Data: format(new Date(s.created_at), 'dd/MM/yyyy', { locale: ptBR }),
      }));
      const planilha = XLSX.utils.json_to_sheet(linhas);
      const livro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(livro, planilha, 'Simulações');
      XLSX.writeFile(livro, `simulacoes-${format(new Date(), 'yyyy-MM-dd')}.xlsx`);
    } catch {
      toast({ title: 'Erro ao exportar', description: 'Não foi possível gerar a planilha.', variant: 'destructive' });
    }
  };

  const soVinculado = (s: SimulacaoRecord) => soCorretorVinculado(s, user?.id, escopo);

  if (isLoading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-[#2c4f9e]" />
      </div>
    );
  }

  const pendentes = simulacoes.filter((s) => s.status === 'aguardando_aprovacao').length;
  const segmentos: { k: StatusFiltro; l: string }[] = [
    { k: 'todos', l: 'Todas' },
    { k: 'rascunho', l: 'Rascunho' },
    { k: 'aguardando_aprovacao', l: 'Aguardando' },
    { k: 'aprovada', l: 'Aprovadas' },
    { k: 'rejeitada', l: 'Rejeitadas' },
    ...(simulacoes.some((s) => s.status === 'cancelada') ? [{ k: 'cancelada' as const, l: 'Canceladas' }] : []),
  ];
  const contarStatus = (k: StatusFiltro) =>
    k === 'todos' ? simulacoes.length : simulacoes.filter((s) => (s.status || 'rascunho') === k).length;
  const colunas =
    (podeLote ? '36px ' : '') +
    'minmax(190px,1.5fr) minmax(110px,1fr) minmax(110px,1fr) minmax(140px,1.1fr) 120px 110px 132px minmax(120px,0.9fr) 84px 44px';
  const visiveisIds = filtered.map((s) => s.id);
  const todasMarcadas = visiveisIds.length > 0 && visiveisIds.every((id) => selecionadas.has(id));
  const alternarTodas = () =>
    setSelecionadas(todasMarcadas ? new Set() : new Set(visiveisIds));
  const alternar = (id: string) =>
    setSelecionadas((atual) => {
      const nova = new Set(atual);
      if (nova.has(id)) nova.delete(id); else nova.add(id);
      return nova;
    });
  const listaSelecionada = filtered.filter((s) => selecionadas.has(s.id));
  const outrosFiltros =
    contarFiltrosAtivos({ ...filtros, busca: '', empreendimento: 'todos', status: 'todos' }) +
    (filtroAssinatura !== 'todas' ? 1 : 0);

  // Faixa de ações do início: o que pede atenção do corretor, a partir das simulações carregadas.
  const hora = new Date().getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const primeiroNome = (profile?.full_name ?? '').split(' ')[0];
  const rejeitadas = simulacoes.filter((s) => s.status === 'rejeitada');
  const rascunhos = simulacoes.filter((s) => (s.status || 'rascunho') === 'rascunho');
  const aprovadas = simulacoes.filter((s) => s.status === 'aprovada');
  const verAprovadas = () => {
    atualizarFiltros({ status: 'aprovada' });
    tabelaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <section className="animate-fade-in">
      {/* Cabeçalho do início: saudação, atalhos para o que pede atenção e as abas (painel do perfil e simulações). */}
      <HeroInicio<'painel' | 'simulacoes'>
        data={format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR })}
        saudacao={saudacao}
        nome={primeiroNome || undefined}
        frase={fraseDoInicio(rejeitadas.length, rascunhos.length)}
        rejeitadas={rejeitadas.length}
        rascunhos={rascunhos.length}
        aguardando={pendentes}
        abas={[{ chave: 'painel', rotulo: abaDoPerfil.rotulo }, { chave: 'simulacoes', rotulo: 'Simulações' }] as const}
        abaAtiva={abaInicio}
        aoTrocarAba={setAbaInicio}
        aoAbrirStatus={(status) => {
          atualizarFiltros({ status });
          setAbaInicio('simulacoes');
        }}
        valoresOcultos={valoresOcultos}
        aoAlternarValores={() => setValoresOcultos((v) => !v)}
      />

      {abaInicio === 'painel' && (
        <div className="mt-5">
          <PainelPorPerfil
            aba={abaDoPerfil.chave}
            registros={simulacoes}
            nomes={corretorNames}
            aoAbrirStatus={(status) => {
              atualizarFiltros({ status });
              setAbaInicio('simulacoes');
            }}
            ocultarValores={valoresOcultos}
          />
          <PainelMetas escopo={escopo} usuarioId={user?.id} ocultarValores={valoresOcultos} />
        </div>
      )}

      <div hidden={abaInicio !== 'simulacoes'}>
      {podeVerMapa(can) && (
        <div className="mt-6">
          <FaixaMapa />
        </div>
      )}

      {simulacoes.length === 0 ? (
        <div className="mt-[22px] rounded-[14px] bg-[#f3f6fb] px-5 py-14 text-center">
          <div className="text-lg font-bold text-[#0d1b33]">Nenhuma simulação ainda</div>
          <div className="mb-4 mt-1 text-[#74849c]">
            {canCreateSimulation ? 'Comece uma nova simulação para gerar a primeira proposta.' : 'Escolha uma unidade no mapa para começar.'}
          </div>
          <button
            type="button"
            onClick={() => navigate(canCreateSimulation ? '/dashboard/nova-simulacao' : '/dashboard/mapa-disponibilidade')}
            className="inline-block rounded-[10px] bg-[#eef2f9] px-[22px] py-[11px] font-bold text-[#2c4f9e]"
          >
            {canCreateSimulation ? 'Nova simulação' : 'Ir para o mapa'}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 grid items-start gap-4 md:grid-cols-3">
            <CartaoAcao
              icone={<CircleAlert className="h-[17px] w-[17px]" />}
              tom="erro"
              titulo="Corrigir"
              subtitulo="Voltaram do gerente"
              total={rejeitadas.length}
              vazio="Nenhuma simulação para corrigir."
            >
              {rejeitadas.slice(0, 3).map((s) => {
                const rejeicao = rejeicoes[s.id];
                return (
                  <div key={s.id} className="flex flex-col gap-2.5 border-t border-[#e4edf9] px-4 py-3.5">
                    <div className="flex justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-semibold text-[#14223d]">{s.cliente_nome}</div>
                        <div className="mt-0.5 truncate text-[12.5px] text-[#5a6f92]">{[s.empreendimento, unidadeDe(s)].filter(Boolean).join(' · ')}</div>
                      </div>
                      <span className="flex-none whitespace-nowrap text-[12px] text-[#5a6f92]">{quandoRelativo(rejeicao?.em ?? s.created_at)}</span>
                    </div>
                    {s.motivo_rejeicao && (
                      <div className="rounded-[10px] bg-[#fdf3f2] px-3 py-2.5 text-[12.5px] leading-normal text-[#7a1d17]">
                        “{s.motivo_rejeicao}”
                        {rejeicao?.nome && <div className="mt-1 font-semibold text-[#b42318]">— {rejeicao.nome}</div>}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => handleViewDetails(s)}
                      className="flex h-[34px] items-center gap-[7px] self-start rounded-[9px] border border-[#c9d9f0] bg-white px-3 text-[13px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]"
                    >
                      Corrigir agora
                      <ArrowRight className="h-[15px] w-[15px]" />
                    </button>
                  </div>
                );
              })}
            </CartaoAcao>

            <CartaoAcao
              icone={<PenLine className="h-[17px] w-[17px]" />}
              tom="pendente"
              titulo="Continuar"
              subtitulo="Rascunhos em andamento"
              total={rascunhos.length}
              vazio="Nenhum rascunho em andamento."
            >
              {rascunhos.slice(0, 3).map((s) => {
                const etapa = etapaDoRascunho(s.dados_completos);
                return (
                  <div key={s.id} className="flex flex-col gap-2.5 border-t border-[#e4edf9] px-4 py-3.5">
                    <div className="flex justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-[14px] font-semibold text-[#14223d]">{s.cliente_nome}</div>
                        <div className="mt-0.5 truncate text-[12.5px] text-[#5a6f92]">{[s.empreendimento, unidadeDe(s)].filter(Boolean).join(' · ')}</div>
                      </div>
                      <span className="flex-none whitespace-nowrap text-[12px] text-[#5a6f92]">{quandoRelativo(s.created_at)}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${etapa.total}, minmax(0, 1fr))` }}>
                          {Array.from({ length: etapa.total }, (_, i) => (
                            <div key={i} className={`h-[5px] rounded ${i < etapa.atual ? 'bg-[#2c5fb3]' : 'bg-[#d6e3f5]'}`} />
                          ))}
                        </div>
                        <div className="text-[12px] text-[#5a6f92]">
                          Etapa {etapa.atual} de {etapa.total} · <span className="font-semibold text-[#14223d]">{etapa.rotulo}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleViewDetails(s)}
                        className="h-[34px] flex-none rounded-[9px] bg-[#2c5fb3] px-3 text-[13px] font-semibold text-white hover:bg-[#1d3658]"
                      >
                        Continuar
                      </button>
                    </div>
                  </div>
                );
              })}
            </CartaoAcao>

            <CartaoAcao
              icone={<CircleCheck className="h-[17px] w-[17px]" />}
              tom="ok"
              titulo="Aprovadas"
              subtitulo="Prontas para o cliente"
              total={aprovadas.length}
              vazio="Nenhuma simulação aprovada ainda."
              extra={
                <button
                  type="button"
                  onClick={verAprovadas}
                  className="p-1 text-[12.5px] font-semibold text-[#2c5fb3] hover:text-[#1d3658] hover:underline"
                >
                  Ver todas
                </button>
              }
            >
              {aprovadas.slice(0, 3).map((s) => (
                <div key={s.id} className="flex flex-col gap-2.5 border-t border-[#e4edf9] px-4 py-3.5">
                  <div className="flex justify-between gap-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold text-[#14223d]">{s.cliente_nome}</div>
                      <div className="mt-0.5 truncate text-[12.5px] text-[#5a6f92]">{[s.empreendimento, unidadeDe(s)].filter(Boolean).join(' · ')}</div>
                    </div>
                    <span className="flex-none whitespace-nowrap text-[13px] font-semibold tabular-nums text-[#14223d]">
                      {s.valor_venda ? valorInteiro(s.valor_venda) : '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2.5">
                    <span className="flex items-center gap-1.5 text-[12px] text-[#0f6b43]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Aprovada {quandoAprovada(s.aprovado_em)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDownloadPdf(s, false)}
                      className="flex h-[34px] items-center gap-[7px] rounded-[9px] border border-[#c9d9f0] bg-white px-3 text-[13px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]"
                    >
                      <FileDown className="h-[15px] w-[15px]" />
                      PDF oficial
                    </button>
                  </div>
                </div>
              ))}
            </CartaoAcao>
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <label className="flex h-11 flex-1 items-center gap-3 rounded-[10px] border border-[#c9d9f0] bg-white px-4 text-[#5a6f92]">
              <IconeBusca className="flex-none text-[#44546e]" />
              <input
                value={busca}
                onChange={(e) => definirBusca(e.target.value)}
                placeholder={veEquipe ? 'Buscar por cliente, CPF, unidade, empreendimento ou corretor' : 'Buscar por cliente, CPF, unidade ou empreendimento'}
                className="min-w-0 flex-1 border-0 bg-transparent text-[#0d1b33] outline-none placeholder:text-[#74849c]"
              />
            </label>
            <select
              value={filtros.empreendimento}
              onChange={(e) => atualizarFiltros({ empreendimento: e.target.value })}
              className="h-11 w-full rounded-[10px] border border-[#c9d9f0] bg-white px-4 text-[14px] font-medium text-[#14223d] outline-none sm:w-[250px]"
            >
              <option value="todos">Todos os empreendimentos</option>
              {empreendimentosUnicos.map((emp) => (
                <option key={emp} value={emp}>{emp}</option>
              ))}
            </select>
          </div>

          <div ref={tabelaRef} className="mt-4 flex scroll-mt-4 flex-wrap items-center gap-3">
            <div className="flex max-w-full flex-wrap gap-0.5 rounded-[10px] bg-[#e9f1fc] p-[3px]">
              {segmentos.map(({ k, l }) => {
                const ativo = filtros.status === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => atualizarFiltros({ status: k })}
                    className={`flex items-center gap-[9px] whitespace-nowrap rounded-[10px] px-4 py-[9px] text-[15px] ${
                      ativo ? 'bg-white font-semibold text-[#2c5fb3] shadow-[0_2px_6px_-2px_rgba(44,95,179,.35)]' : 'font-medium text-[#44587c] hover:text-[#14223d]'
                    }`}
                  >
                    {l}
                    <span className={`rounded-[10px] px-2 py-px text-xs font-bold ${ativo ? 'bg-[#e8edf8] text-[#2c4f9e]' : 'bg-[#e6ecf5] text-[#44546e]'}`}>
                      {contarStatus(k)}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="flex-1" />
            <button
              type="button"
              aria-pressed={agrupar}
              onClick={() => setAgrupar((v) => !v)}
              className={`h-10 rounded-[10px] border px-4 text-[13.5px] font-semibold ${
                agrupar
                  ? 'border-[#2c5fb3] bg-[#e8edf8] text-[#2c4f9e]'
                  : 'border-[#c9d9f0] bg-white text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]'
              }`}
            >
              Agrupar por cliente
            </button>
            <button
              type="button"
              onClick={() => setMaisFiltros((v) => !v)}
              className="h-10 rounded-[10px] border border-[#c9d9f0] bg-white px-4 text-[13.5px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]"
            >
              Mais filtros{outrosFiltros > 0 ? ` (${outrosFiltros})` : ''}
            </button>
            <button
              type="button"
              onClick={() => exportar()}
              className="flex h-10 items-center gap-2 rounded-[10px] border border-[#c9d9f0] bg-white px-4 text-[13.5px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]"
            >
              <Download className="h-4 w-4" />
              Exportar
            </button>
          </div>

          {(maisFiltros || outrosFiltros > 0) && (
            <div className="mt-3 overflow-hidden rounded-[14px] border border-[#e6ecf5]">
              <FiltrosRegistrosCampos
                filtros={filtros}
                onChange={atualizarFiltros}
                onLimpar={limparFiltros}
                filtrosAtivos={filtrosAtivos}
                veEquipe={veEquipe}
                corretores={corretoresUnicos}
                imobiliarias={imobiliariasUnicas}
                filtroAssinatura={assinaturaDisponivel ? filtroAssinatura : undefined}
                onFiltroAssinatura={setFiltroAssinatura}
              />
            </div>
          )}

          {podeLote && (
            <AcoesEmLote
              selecionadas={listaSelecionada}
              onLimpar={() => setSelecionadas(new Set())}
              onExportar={(lista) => exportar(lista)}
              onConcluido={() => { setSelecionadas(new Set()); fetchSimulacoes(); }}
            />
          )}

          <div className="mt-4 overflow-x-auto rounded-2xl border border-[#d6e3f5] bg-white">
            <div className="min-w-[1180px]">
              <div
                className="grid h-11 items-center border-b border-[#d6e3f5] bg-[#e6f0fd] px-5 text-[12px] font-bold uppercase tracking-[0.04em] text-[#2c5fb3]"
                style={{ gridTemplateColumns: colunas }}
              >
                {podeLote && (
                  <input
                    type="checkbox"
                    aria-label="Selecionar todas as simulações filtradas"
                    checked={todasMarcadas}
                    onChange={alternarTodas}
                    className="h-4 w-4 cursor-pointer accent-[#2c4f9e]"
                  />
                )}
                <span>Cliente</span><span>Criado por</span><span>Corretor</span><span>Empreendimento</span><span className="pr-7 text-right">Valor de venda</span>
                <span>Pró-soluto</span><span>Status</span><span>Etapa no CV</span><span>Data</span><span />
              </div>

              {(agrupar ? agruparPorCliente(filtered) : [{ chave: '', nome: '', cpf: '', itens: filtered }]).map((grupo) => (
                <Fragment key={grupo.chave || 'todas'}>
                {agrupar && (
                  <div className="flex items-baseline gap-3 border-t border-[#d6e3f5] bg-[#f4f8fd] px-5 py-2.5">
                    <span className="text-[14px] font-bold text-[#0d1b33]">{grupo.nome}</span>
                    {grupo.cpf && <span className="text-[13px] text-[#74849c]">CPF {grupo.cpf}</span>}
                    <span className="text-[13px] text-[#74849c]">
                      · {grupo.itens.length} {grupo.itens.length === 1 ? 'simulação' : 'simulações'}
                    </span>
                  </div>
                )}
                {grupo.itens.map((simulacao) => {
                const status = (simulacao.status || 'rascunho') as keyof typeof CHIP_STATUS;
                const chip = CHIP_STATUS[status] ?? CHIP_STATUS.rascunho;
                const ps = simulacao.pro_soluto_final || 0;
                const sub = veEquipe && corretorImob[simulacao.id]
                  ? corretorImob[simulacao.id]
                  : `#${String(simulacoes.length - simulacoes.indexOf(simulacao)).padStart(4, '0')}`;
                const vinculado = soVinculado(simulacao);
                const marcada = selecionadas.has(simulacao.id);
                return (
                  <div
                    key={simulacao.id}
                    onClick={() => setAcoesAbertas(simulacao.id)}
                    className={`grid h-[72px] cursor-pointer items-center border-t border-[#e4edf9] px-5 ${
                      marcada ? 'bg-[#eef2f9]' : 'hover:bg-[#f0f6fe]'
                    }`}
                    style={{ gridTemplateColumns: colunas }}
                  >
                    {podeLote && (
                      <div onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Selecionar simulação de ${simulacao.cliente_nome}`}
                          checked={marcada}
                          onChange={() => alternar(simulacao.id)}
                          className="h-4 w-4 cursor-pointer accent-[#2c4f9e]"
                        />
                      </div>
                    )}
                    <div className="flex min-w-0 items-center gap-3.5">
                      <div className="grid h-[38px] w-[38px] flex-none place-items-center rounded-full bg-[#e8f0fb] text-[12.5px] font-bold text-[#1d3658]">
                        {getInitials(simulacao.cliente_nome)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="truncate font-bold text-[#0d1b33]">{simulacao.cliente_nome}</span>
                          {tipoDaSimulacao(simulacao.dados_completos?.simulation_params) !== 'normal' && (
                            <span className="flex-none rounded-md bg-[#eef2f9] px-2 py-0.5 text-[11px] font-bold text-[#2c4f9e]">
                              {rotuloDoTipo(tipoDaSimulacao(simulacao.dados_completos?.simulation_params))}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[13px] text-[#74849c]">{sub}</div>
                      </div>
                    </div>
                    <div className="min-w-0 truncate pr-3 text-sm text-[#44546e]" title={nomeCriador(simulacao)}>
                      {nomeCriador(simulacao)}
                    </div>
                    <div className="min-w-0 pr-3 text-sm leading-tight text-[#44546e]">
                      <div className="truncate" title={nomeCorretorDa(simulacao)}>{nomeCorretorDa(simulacao)}</div>
                      {vinculado && <div className="truncate text-[12px] font-semibold text-[#2c4f9e]">Você · só leitura</div>}
                    </div>
                    <div className="min-w-0 pr-3 text-sm leading-tight text-[#44546e]">
                      <div className="truncate">{simulacao.empreendimento || '—'}</div>
                      <div className="truncate text-[13px] text-[#74849c]">{unidadeDe(simulacao)}</div>
                    </div>
                    <div className="pr-7 text-right font-bold tabular-nums text-[#0d1b33]">
                      {simulacao.valor_venda ? valorInteiro(simulacao.valor_venda) : '—'}
                    </div>
                      <b className="tabular-nums text-[#0d1b33]">{ps ? valorCompacto(ps) : '—'}</b>
                    <div className="min-w-0">
                      {(() => {
                        const etiqueta = (
                          <span
                            className="inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold"
                            style={{ background: chip.fundo, color: chip.texto }}
                            tabIndex={status === 'rejeitada' ? 0 : undefined}
                          >
                            <span className="h-1.5 w-1.5 rounded-full" style={{ background: chip.ponto }} />
                            {chip.rotulo}
                          </span>
                        );
                        if (status !== 'rejeitada') return etiqueta;
                        // Motivo ao passar o mouse (ou focar), sem clicar: o tooltip nativo é lento e nem sempre aparece no app.
                        return (
                          <Tooltip>
                            <TooltipTrigger asChild>{etiqueta}</TooltipTrigger>
                            <TooltipContent side="top" className="max-w-[300px] text-[13px] leading-snug">
                              <span className="mb-0.5 block text-[11px] font-bold uppercase tracking-wide text-[#fca5a5]">Motivo da rejeição</span>
                              {simulacao.motivo_rejeicao?.trim() || 'Nenhum motivo foi registrado.'}
                            </TooltipContent>
                          </Tooltip>
                        );
                      })()}
                      {/* Andamento da assinatura (só depois do envio): texto pequeno que leva direto ao diálogo. */}
                      {assinaturaDisponivel && status === 'aprovada' && assinaturas[simulacao.id] && (
                        <EtiquetaAssinatura
                          assinatura={assinaturas[simulacao.id]}
                          onClick={() => abrirAssinatura(simulacao)}
                        />
                      )}
                    </div>
                    <div className="min-w-0 pr-3 text-sm leading-tight text-[#44546e]">
                      {simulacao.cv_etapa ? (
                        <>
                          {(() => {
                            const cor = corDaEtapaCv(simulacao.cv_etapa, !!simulacao.cv_vendido_em);
                            return (
                              <span
                                className="inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-[3px] text-[12px] font-semibold"
                                style={{ background: cor.fundo, color: cor.texto }}
                                title={simulacao.cv_etapa}
                              >
                                <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ background: cor.ponto }} />
                                <span className="truncate">{simulacao.cv_etapa}</span>
                              </span>
                            );
                          })()}
                          {simulacao.cv_etapa_em && <div className="mt-1 text-[12px] text-[#74849c]">{dataDaEtapa(simulacao.cv_etapa_em)}</div>}
                        </>
                      ) : (
                        <span className="text-[#9aa8bc]">—</span>
                      )}
                    </div>
                    <div className="text-sm text-[#44546e]">
                      {format(new Date(simulacao.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                    </div>
                    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                      <SimulacaoAcoesDialog
                        cliente={simulacao.cliente_nome}
                        empreendimento={simulacao.empreendimento}
                        etapaCv={simulacao.cv_etapa ? {
                          etapa: simulacao.cv_etapa,
                          desde: dataDaEtapa(simulacao.cv_etapa_em) || undefined,
                          vendidoEm: dataDaEtapa(simulacao.cv_vendido_em) || undefined,
                        } : null}
                        aberto={acoesAbertas === simulacao.id}
                        onAbertoChange={(v) => setAcoesAbertas(v ? simulacao.id : null)}
                        gatilho={
                          <button
                            type="button"
                            title="Ações"
                            aria-label={`Ações da simulação de ${simulacao.cliente_nome}`}
                            className="grid h-8 w-8 place-items-center rounded-lg text-[#5a6f92] hover:bg-[#e9f1fc] hover:text-[#14223d]"
                          >
                            <MoreHorizontal className="h-5 w-5" />
                          </button>
                        }
                        acoes={vinculado ? [
                          ...acoesDeAssinatura(simulacao, true),
                          { label: 'Abrir simulação', icon: Eye, onClick: () => handleViewDetails(simulacao), disabled: !simulacao.dados_completos, destaque: !destacaAssinatura(simulacao) && status !== 'aprovada' },
                          mostraPrevia(simulacao) && { label: 'Visualizar prévia', icon: FileText, onClick: () => handleVerPdf(simulacao, true) },
                          mostraPrevia(simulacao) && { label: "Baixar prévia (marca d'água)", icon: FileDown, onClick: () => handleDownloadPdf(simulacao, true) },
                          podeBaixarOficial(simulacao) && !intencaoAssinada(simulacao) && { label: 'Visualizar PDF oficial', icon: FileText, onClick: () => handleVerPdf(simulacao, false) },
                          podeBaixarOficial(simulacao) && !intencaoAssinada(simulacao) && { label: 'Baixar PDF oficial', icon: FileDown, onClick: () => handleDownloadPdf(simulacao, false), destaque: !destacaAssinatura(simulacao) && status === 'aprovada' },
                        ] : [
                          ...acoesDeAssinatura(simulacao, false),
                          { label: 'Abrir simulação', icon: Eye, onClick: () => handleViewDetails(simulacao), disabled: !simulacao.dados_completos, destaque: status === 'rejeitada' },
                          (simulacao.status || 'rascunho') === 'rascunho' && { label: 'Enviar para aprovação', icon: Send, onClick: () => handleEnviarAprovacao(simulacao), destaque: true },
                          podeAprovar && simulacao.status === 'aguardando_aprovacao' && { label: 'Aprovar simulação', icon: CheckCircle2, onClick: () => setApproveTarget(simulacao.id) },
                          podeAprovar && simulacao.status === 'aguardando_aprovacao' && { label: 'Rejeitar simulação', icon: XCircle, destructive: true, onClick: () => { setRejectTarget(simulacao.id); setMotivoRejeicao(''); } },
                          conferenciaDisponivel && can('conferencia_cv.executar') && { label: 'Conferir documentos', icon: FileCheck, onClick: () => setConferenciaAlvo(simulacao) },
                          reservaCvDisponivel && status === 'aprovada' && can('simulacoes.gerenciar_todas') && { label: 'Enviar reserva CV', icon: ShieldCheck, onClick: () => abrirReservaCv(simulacao) },
                          can('simulacoes.ver_historico') && { label: 'Histórico da simulação', icon: History, onClick: () => setHistoricoTarget(simulacao.id) },
                          mostraPrevia(simulacao) && { label: 'Visualizar prévia', icon: FileText, onClick: () => handleVerPdf(simulacao, true) },
                          mostraPrevia(simulacao) && { label: "Baixar prévia (marca d'água)", icon: FileDown, onClick: () => handleDownloadPdf(simulacao, true) },
                          podeBaixarOficial(simulacao) && !intencaoAssinada(simulacao) && { label: 'Visualizar PDF oficial', icon: FileText, onClick: () => handleVerPdf(simulacao, false) },
                          podeBaixarOficial(simulacao) && !intencaoAssinada(simulacao) && { label: 'Baixar PDF oficial', icon: FileDown, onClick: () => handleDownloadPdf(simulacao, false), destaque: status === 'aprovada' && !destacaAssinatura(simulacao) },
                          { label: 'Duplicar simulação', icon: Copy, onClick: () => handleDuplicate(simulacao), disabled: !simulacao.dados_completos },
                          podeCancelarSimulacao(can, simulacao.status) && { label: 'Cancelar simulação aprovada', icon: XCircle, destructive: true, onClick: () => setCancelarTarget(simulacao) },
                          podeExcluirSimulacao(can, simulacao, user?.id) && { label: 'Excluir simulação', icon: Trash2, destructive: true, onClick: () => setDeleteTarget(simulacao.id) },
                        ]}
                      />
                    </div>
                  </div>
                );
              })}
                </Fragment>
              ))}

              {filtered.length === 0 && (
                <div className="border-t border-[#eef2f8] px-5 py-14 text-center">
                  <div className="text-lg font-bold text-[#0d1b33]">Nenhuma simulação encontrada</div>
                  <div className="mb-4 mt-1 text-[#74849c]">Ajuste os filtros ou comece uma nova simulação.</div>
                  <button
                    type="button"
                    onClick={limparFiltros}
                    className="inline-block rounded-[10px] bg-[#eef2f9] px-[22px] py-[11px] font-bold text-[#2c4f9e]"
                  >
                    Limpar filtros
                  </button>
                </div>
              )}
            </div>
          </div>
          <div className="mx-1 my-2.5 text-[13px] text-[#74849c]">
            {filtered.length} de {simulacoes.length} simulações
          </div>
        </>
      )}
      </div>

      <VisualizarPdfDialog
        aberto={!!pdfAberto}
        titulo={pdfAberto?.titulo ?? ''}
        url={pdfAberto?.url ?? null}
        onClose={fecharPdf}
      />

      {can('simulacoes.ver_historico') && (
        <HistoricoAprovacaoDialog simulacaoId={historicoTarget} onClose={() => setHistoricoTarget(null)} />
      )}

      {reservaCvDisponivel && reservaAlvo && (
        <ReservaCvSimulacaoDialog
          key={reservaAlvo.id}
          aberto
          onFechar={() => setReservaAlvo(null)}
          simulacao={reservaAlvo}
          assinatura={assinaturas[reservaAlvo.id]}
        />
      )}

      {conferenciaDisponivel && conferenciaAlvo && (
        <ConferirDocumentosDialog
          key={conferenciaAlvo.id}
          aberto
          onFechar={() => setConferenciaAlvo(null)}
          simulacao={conferenciaAlvo}
        />
      )}

      {assinaturaDisponivel && assinaturaAlvo && (
        <AssinaturaDialog
          key={assinaturaAlvo.id}
          aberto
          onFechar={() => setAssinaturaAlvo(null)}
          simulacaoId={assinaturaAlvo.id}
          clienteNome={assinaturaAlvo.cliente_nome}
          empreendimento={assinaturaAlvo.empreendimento ?? assinaturaAlvo.dados_completos?.property?.empreendimento_name ?? ''}
          unidade={[assinaturaAlvo.dados_completos?.property?.block, assinaturaAlvo.dados_completos?.property?.unit].filter(Boolean).join(' / ')}
          tipoVenda={tipoDaSimulacao(assinaturaAlvo.dados_completos?.simulation_params)}
          clientes={assinaturaAlvo.dados_completos?.clients ?? []}
          assinatura={assinaturas[assinaturaAlvo.id]}
          // Envia e anula quem não é só o corretor vinculado, numa simulação aprovada.
          podeEnviar={!soVinculado(assinaturaAlvo) && (assinaturaAlvo.status || '') === 'aprovada'}
          onAtualizada={(a) => setAssinaturas((anteriores) => ({ ...anteriores, [assinaturaAlvo.id]: a }))}
          gerarPdf={async () => {
            const pdfData = buildPdfData(assinaturaAlvo);
            if (!pdfData) throw new Error('Esta simulação não possui dados completos.');
            const { gerarPdfIntencaoBase64 } = await import('@/lib/pdfGenerator');
            return gerarPdfIntencaoBase64(pdfData);
          }}
        />
      )}

      <CancelarSimulacaoDialog
        simulacao={cancelarTarget}
        onClose={() => setCancelarTarget(null)}
        onCancelada={(id) => setSimulacoes((anteriores) => anteriores.map((s) => s.id === id ? { ...s, status: 'cancelada' } : s))}
      />

      {/* key: cada simulação abre a caixa do zero, sem o resultado da consulta anterior */}
      <DuplicarSimulacaoDialog
        key={duplicarTarget?.id ?? 'nenhuma'}
        simulacao={duplicarTarget}
        onClose={() => setDuplicarTarget(null)}
      />

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir simulação?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. A simulação será removida permanentemente
              {(() => {
                const alvo = simulacoes.find((s) => s.id === deleteTarget);
                return alvo && (alvo.status || 'rascunho') !== 'rascunho' ? ` (status atual: ${alvo.status}).` : '.';
              })()}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteTarget) {
                  handleDelete(deleteTarget);
                  setDeleteTarget(null);
                }
              }}
            >
              Sim, excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!approveTarget} onOpenChange={(open) => !open && setApproveTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aprovar simulação?</AlertDialogTitle>
            <AlertDialogDescription>
              Ao aprovar, o PDF oficial (sem marca d'água e com selo de aprovação) fica liberado
              para o cliente. Confirme apenas se o fluxo de pagamento estiver correto.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={() => approveTarget && handleAprovar(approveTarget)}
            >
              Sim, aprovar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!rejectTarget} onOpenChange={(open) => { if (!open) { setRejectTarget(null); setMotivoRejeicao(''); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rejeitar simulação</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="motivo-registros">
              Motivo da rejeição <span className="text-destructive">*</span>
            </Label>
            <Textarea
              id="motivo-registros"
              placeholder="Descreva o que precisa ser ajustado para o corretor corrigir."
              maxLength={500}
              rows={4}
              value={motivoRejeicao}
              onChange={(e) => setMotivoRejeicao(e.target.value)}
            />
            <p className="text-xs text-muted-foreground text-right">{motivoRejeicao.length}/500</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRejectTarget(null); setMotivoRejeicao(''); }}>
              Cancelar
            </Button>
            <Button variant="destructive" disabled={rejectLoading} onClick={handleRejeitar}>
              {rejectLoading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Confirmar rejeição
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
};

export default MeusRegistros;
