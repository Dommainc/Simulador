import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CabecalhoPagina } from '@/components/layout/shell/CabecalhoPagina';
import { useEmpreendimentos, useMapaDisponibilidade, useUnidadeValores } from '@/hooks/useMapaDisponibilidade';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BlocoGrid } from '@/components/mapa/BlocoGrid';
import { UnidadeModal } from '@/components/mapa/UnidadeModal';
import { ImportarValoresDialog } from '@/components/mapa/ImportarValoresDialog';
import { FiltrosMapa } from '@/components/mapa/FiltrosMapa';
import { Upload, Loader2, AlertCircle, FileDown, Building2 } from 'lucide-react';
import { STATUS_LABEL, type MapaEmpreendimento, type MapaUnidade, type UnidadeStatus } from '@/types/mapa';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { exportMapaValoresPdf } from '@/lib/mapaValoresPdf';
import { unidadesDoMapa } from '@/lib/mapaTabela';
import { buscarDetalhesUnidades } from '@/lib/mapaDetalhes';
import { FILTROS_MAPA_VAZIOS, filtrarMapa, filtrarUnidades, opcoesDosFiltros, type FiltrosMapa as Filtros } from '@/lib/mapaFiltros';
import { toast } from '@/hooks/use-toast';

/**
 * Tipologia, vagas e área de cada unidade só vêm do CV consultando unidade por
 * unidade. A consulta é feita ao abrir os filtros de tipologia/vagas ou ao
 * exportar o PDF, e fica guardada por 5 minutos para o mesmo empreendimento.
 */
function consultaDetalhes(idEmpreendimento: string | null, mapa: MapaEmpreendimento | null | undefined) {
  return {
    queryKey: ['mapa-detalhes-cv', idEmpreendimento],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const ids = (mapa?.blocos ?? []).flatMap((b) => b.unidades.map((u) => u.id)).filter((id) => id != null) as (string | number)[];
      const resultado = await buscarDetalhesUnidades(idEmpreendimento!, ids);
      if (resultado.falhas > 0) {
        toast({
          title: 'Algumas unidades sem dados do CV',
          description: `${resultado.falhas} unidade(s) não puderam ser consultadas no CV CRM e saem com "—".`,
          variant: 'destructive',
        });
      }
      return resultado;
    },
  };
}

export default function MapaDisponibilidade() {
  const { can } = useAuth();
  // Ver o mapa por inteiro, incluindo status bloqueada, e manter o cadastro
  // local do empreendimento.
  const canManage = can('mapa.gerenciar');
  // Exportar é permissão própria — o corretor também exporta, mesmo sem
  // gerenciar o mapa.
  const podeExportar = can('mapa.exportar_pdf');
  // Gravar valor de unidade vale para os dois caminhos — edição unitária e carga
  // por planilha. Os dois gravam na mesma tabela, sob a mesma policy.
  const podeEditarValores = can('mapa.editar_valores');
  const qc = useQueryClient();

  // O início pode abrir o mapa já num empreendimento (cartões da faixa azul).
  const location = useLocation();
  const [selectedId, setSelectedId] = useState<string | null>(
    () => (location.state as { empreendimentoId?: string } | null)?.empreendimentoId ?? null
  );
  const [unidadeAtiva, setUnidadeAtiva] = useState<MapaUnidade | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exportando, setExportando] = useState(false);

  const { data: empreendimentos = [] } = useEmpreendimentos();
  const { data: mapaRaw, isLoading, error } = useMapaDisponibilidade(selectedId);
  const { data: valores = {} } = useUnidadeValores(selectedId);

  // Sem gerenciar o mapa, unidade bloqueada aparece como vendida
  const isOnlyCorretor = !canManage;
  const mapa = useMemo(() => {
    if (!mapaRaw || !isOnlyCorretor) return mapaRaw;
    return {
      ...mapaRaw,
      blocos: mapaRaw.blocos.map((b) => ({
        ...b,
        unidades: b.unidades.map((u) =>
          u.status === 'bloqueada' ? { ...u, status: 'vendida' as const } : u
        ),
      })),
      totais: {
        ...mapaRaw.totais,
        vendida:   mapaRaw.totais.vendida   + mapaRaw.totais.bloqueada,
        bloqueada: 0,
      },
    };
  }, [mapaRaw, isOnlyCorretor]);

  const empAtual = useMemo(
    () => empreendimentos.find((e) => e.id_empreendimento === selectedId),
    [empreendimentos, selectedId]
  );

  const empNome = mapa?.nome || empAtual?.nome || selectedId || '';

  // ── Filtros ──────────────────────────────────────────────────────────────
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_MAPA_VAZIOS);
  const [precisaDetalhes, setPrecisaDetalhes] = useState(false);
  useEffect(() => {
    setFiltros(FILTROS_MAPA_VAZIOS);
    setPrecisaDetalhes(false);
  }, [selectedId]);

  const detalhesQuery = useQuery({
    ...consultaDetalhes(selectedId, mapa),
    enabled: !!selectedId && !!mapa && precisaDetalhes,
  });

  const completas = useMemo(
    () => unidadesDoMapa(mapa, valores, detalhesQuery.data?.detalhes),
    [mapa, valores, detalhesQuery.data],
  );
  const opcoes = useMemo(() => opcoesDosFiltros(completas), [completas]);
  const filtradas = useMemo(() => filtrarUnidades(completas, filtros), [completas, filtros]);
  const mapaVisivel = useMemo(() => (mapa ? filtrarMapa(mapa, filtradas) : mapa), [mapa, filtradas]);
  const statusDisponiveis: UnidadeStatus[] = canManage
    ? ['disponivel', 'reservada', 'vendida', 'bloqueada', 'em_processo']
    : ['disponivel', 'reservada', 'vendida', 'em_processo'];

  // Registra localmente apenas após mapa carregar com sucesso
  const handleRegistrarLocal = async (id: string, nome: string) => {
    if (!canManage) return;
    if (empreendimentos.some((e) => e.id_empreendimento === id)) return;
    const { error } = await (supabase as any).from('empreendimentos_mapa').upsert({ id_empreendimento: id, nome });
    if (!error) qc.invalidateQueries({ queryKey: ['empreendimentos-mapa'] });
  };

  useMemo(() => {
    if (mapa && selectedId && mapa.nome) handleRegistrarLocal(selectedId, mapa.nome);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapa?.nome, selectedId]);

  const errMsg = error
    ? isEdgeFunctionError(error)
      ? 'A função de integração com o CVCRM não está acessível. Verifique se a Edge Function cv-crm-mapa está publicada no Supabase.'
      : `Falha ao carregar o mapa: ${(error as any).message ?? 'erro desconhecido'}`
    : null;

  return (
    <div className="space-y-6 animate-fade-in">
      <CabecalhoPagina
        sobretitulo="Integração CVCRM"
        titulo="Mapa de disponibilidade"
        descricao="Visualize as unidades dos empreendimentos integrados ao CVCRM e inicie simulações."
      />

      <div className="flex flex-col gap-2.5">
        <div className="text-[12.5px] font-semibold text-[#5a6f92]">Empreendimento</div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {empreendimentos.map((e) => {
            const ativo = e.id_empreendimento === selectedId;
            return (
              <button
                key={e.id_empreendimento}
                type="button"
                onClick={() => setSelectedId(e.id_empreendimento)}
                aria-pressed={ativo}
                className={`flex items-center gap-3 rounded-2xl border bg-white p-4 text-left transition ${
                  ativo
                    ? 'border-[#1d3658] shadow-[0_8px_20px_-14px_rgba(29,54,88,.6)]'
                    : 'border-[#d6e3f5] hover:border-[#b9cfee]'
                }`}
              >
                <span
                  className={`grid h-[38px] w-[38px] flex-none place-items-center rounded-[10px] ${
                    ativo ? 'bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-white' : 'bg-[#e9f1fc] text-[#5a6f92]'
                  }`}
                >
                  <Building2 className="h-[19px] w-[19px]" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className={`truncate text-[15px] ${ativo ? 'font-bold text-[#1d3658]' : 'font-semibold text-[#14223d]'}`}>{e.nome}</span>
                  {e.cidade && <span className="truncate text-[12.5px] text-[#5a6f92]">{e.cidade}</span>}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!selectedId && (
        <p className="text-sm text-muted-foreground">Selecione um empreendimento para carregar o mapa.</p>
      )}

      {selectedId && isLoading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Carregando mapa...
        </div>
      )}

      {errMsg && (
        <Card className="border-amber-400/60 bg-amber-50 dark:bg-amber-950/20">
          <CardContent className="p-4 flex gap-3">
            <AlertCircle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-medium text-amber-800 dark:text-amber-400">Não foi possível carregar o mapa</p>
              <p className="text-sm text-amber-700 dark:text-amber-500 mt-1">{errMsg}</p>
            </div>
          </CardContent>
        </Card>
      )}

      {mapa && (
        <>
          <Card>
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-lg">{empNome}</div>
                {(podeExportar || podeEditarValores) && (
                  <div className="flex items-center gap-2">
                    {podeExportar && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={exportando || !mapa || filtradas.length === 0}
                        onClick={async () => {
                          if (!mapa || !selectedId) return;
                          setExportando(true);
                          try {
                            // Antes de gerar, busca no CV CRM área privativa, vagas, tipologia e
                            // pavimento de cada unidade — a lista do mapa não traz esses dados.
                            // Reaproveita a consulta dos filtros se ela já foi feita.
                            // Usa `mapa` (e não `mapaRaw`): corretor não enxerga status bloqueada.
                            const { detalhes } = await qc.fetchQuery(consultaDetalhes(selectedId, mapa));
                            // Exporta o que está filtrado na tela; sem filtro, o empreendimento inteiro.
                            await exportMapaValoresPdf(empNome, filtrarUnidades(unidadesDoMapa(mapa, valores, detalhes), filtros));
                          } catch {
                            toast({ title: 'Erro ao gerar o PDF', description: 'Não foi possível gerar a tabela. Tente novamente.', variant: 'destructive' });
                          } finally {
                            setExportando(false);
                          }
                        }}
                      >
                        {exportando
                          ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Buscando dados no CV...</>
                          : <><FileDown className="h-4 w-4 mr-1" /> Exportar PDF</>}
                      </Button>
                    )}
                    {podeEditarValores && (
                      <Button variant="outline" size="sm" onClick={() => setImportOpen(true)}>
                        <Upload className="h-4 w-4 mr-1" /> Importar valores
                      </Button>
                    )}
                  </div>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-[#44587c]">
                <span>Total <b className="text-[#14223d]">{mapa.totais.total}</b></span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-emerald-600 bg-emerald-500" />
                  {STATUS_LABEL.disponivel} <b className="text-[#14223d]">{mapa.totais.disponivel}</b>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-amber-500 bg-amber-400" />
                  {STATUS_LABEL.reservada} <b className="text-[#14223d]">{mapa.totais.reservada}</b>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-rose-600 bg-rose-500" />
                  {STATUS_LABEL.vendida} <b className="text-[#14223d]">{mapa.totais.vendida}</b>
                </span>
                {!isOnlyCorretor && (
                  <span className="flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded border border-gray-500 bg-gray-400" />
                    {STATUS_LABEL.bloqueada} <b className="text-[#14223d]">{mapa.totais.bloqueada}</b>
                  </span>
                )}
                <span className="flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded border border-blue-600 bg-blue-500" />
                  {STATUS_LABEL.em_processo} <b className="text-[#14223d]">{mapa.totais.em_processo}</b>
                </span>
              </div>
            </CardContent>
          </Card>

          {mapa.blocos.length > 0 && (
            <Card>
              <CardContent className="p-4">
                <FiltrosMapa
                  filtros={filtros}
                  onChange={setFiltros}
                  opcoes={opcoes}
                  statusDisponiveis={statusDisponiveis}
                  carregandoDetalhes={detalhesQuery.isFetching}
                  onAbrirFiltroDoCv={() => setPrecisaDetalhes(true)}
                  mostrando={filtradas.length}
                  total={completas.length}
                />
              </CardContent>
            </Card>
          )}

          {mapa.blocos.length === 0 ? (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                Nenhuma unidade retornada para este empreendimento.
              </CardContent>
            </Card>
          ) : !mapaVisivel || mapaVisivel.blocos.length === 0 ? (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                Nenhuma unidade com esses filtros.
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-4">
              {mapaVisivel.blocos.map((b, i) => (
                <BlocoGrid
                  key={`${b.fase}-${b.bloco}-${i}`}
                  bloco={b}
                  valores={valores}
                  onSelect={setUnidadeAtiva}
                  hideBloqueada={isOnlyCorretor}
                />
              ))}
            </div>
          )}
        </>
      )}

      {selectedId && mapa && podeEditarValores && (
        <ImportarValoresDialog
          open={importOpen}
          onClose={() => setImportOpen(false)}
          idEmpreendimento={selectedId}
          unidades={mapa.blocos.flatMap((b) => b.unidades.map((u) => ({ bloco: u.bloco, unidade: u.unidade })))}
        />
      )}

      <UnidadeModal
        open={!!unidadeAtiva}
        onClose={() => setUnidadeAtiva(null)}
        unidade={unidadeAtiva}
        empreendimentoId={selectedId ?? ''}
        empreendimentoNome={empNome}
        valorRow={unidadeAtiva ? (valores[`${unidadeAtiva.bloco}::${unidadeAtiva.unidade}`] ?? null) : null}
      />
    </div>
  );
}

function isEdgeFunctionError(error: unknown): boolean {
  const msg = String((error as any)?.message ?? '').toLowerCase();
  return msg.includes('non-2xx') || msg.includes('edge function') || msg.includes('function not found');
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={`text-xl font-bold ${color}`}>{value ?? 0}</div>
    </div>
  );
}
