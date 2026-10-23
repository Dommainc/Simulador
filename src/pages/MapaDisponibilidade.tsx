import { useEffect, useMemo, useState } from 'react';
import { useEmpreendimentos, useMapaDisponibilidade, useUnidadeValores } from '@/hooks/useMapaDisponibilidade';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BlocoGrid } from '@/components/mapa/BlocoGrid';
import { UnidadeModal } from '@/components/mapa/UnidadeModal';
import { ImportarValoresDialog } from '@/components/mapa/ImportarValoresDialog';
import { FiltrosMapa } from '@/components/mapa/FiltrosMapa';
import { Upload, Loader2, AlertCircle, FileDown } from 'lucide-react';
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

  const [selectedId, setSelectedId] = useState<string | null>(null);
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
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Mapa de Disponibilidade</h1>
        <p className="text-sm text-muted-foreground">
          Visualize as unidades dos empreendimentos integrados ao CVCRM e inicie simulações.
        </p>
      </div>

      <Card>
        <CardContent className="p-4">
          <div className="space-y-1 max-w-sm">
            <label className="text-xs uppercase text-muted-foreground">Empreendimento</label>
            <Select value={selectedId ?? ''} onValueChange={(v) => setSelectedId(v || null)}>
              <SelectTrigger><SelectValue placeholder="Selecione um empreendimento..." /></SelectTrigger>
              <SelectContent>
                {empreendimentos.map((e) => (
                  <SelectItem key={e.id_empreendimento} value={e.id_empreendimento}>
                    {e.nome} {e.cidade ? `· ${e.cidade}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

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
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 mt-3 text-sm">
                <Stat label="Total"                    value={mapa.totais.total}        color="text-foreground" />
                <Stat label={STATUS_LABEL.disponivel}  value={mapa.totais.disponivel}   color="text-emerald-600" />
                <Stat label={STATUS_LABEL.reservada}   value={mapa.totais.reservada}    color="text-amber-600" />
                <Stat label={STATUS_LABEL.vendida}     value={mapa.totais.vendida}      color="text-rose-600" />
                {!isOnlyCorretor && (
                  <Stat label={STATUS_LABEL.bloqueada} value={mapa.totais.bloqueada}    color="text-gray-600" />
                )}
                <Stat label={STATUS_LABEL.em_processo} value={mapa.totais.em_processo}  color="text-blue-600" />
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
