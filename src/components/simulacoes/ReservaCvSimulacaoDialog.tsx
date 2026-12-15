import { Fragment, useCallback, useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CircleAlert, CircleCheck, Loader2, Plus, TriangleAlert } from 'lucide-react';
import {
  CODIGO_INDEXADOR_INCC,
  codigoDoIndexador,
  indexadorDoCodigo,
  rotuloIndexador,
  type IndexadorReserva,
  type ParteSerie,
} from '@/lib/reservaCv';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/calculations';
import { assinaturaCompleta, type AssinaturaSimulacao } from '@/lib/assinatura';
import { checklistReserva, prontaParaReservar, type FatosReserva } from '@/lib/reservaCvProntidao';
import { useAuth } from '@/contexts/AuthContext';
import { podeConfigurarReservaCv } from '@/lib/reservaCvConfig';
import {
  confirmarPessoaCv,
  criarReservaCv,
  idDaReservaCv,
  linkReservaCv,
  salvarAjustesCv,
  simularReservaCv,
  type AjusteSerieApi,
  type PedidoReservaCv,
  type RespostaReserva,
} from '@/lib/reservaCvApi';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  simulacao: { id: string; status?: string | null; dados_completos: Record<string, any> | null; user_id?: string; corretor_user_id?: string | null };
  assinatura?: AssinaturaSimulacao | null;
}

/** Uma parte de uma série dividida, em edição (campos como texto, para o input). */
interface ParteAjuste { quantidade: string; dataInicial: string; indexador: IndexadorReserva }

/** Uma série da reserva em edição: vencimento e indexador mudam; a parcela mensal pode ser dividida em partes. */
interface LinhaAjuste {
  chave: string;
  tipo: string;
  quantidade: number;
  valor: number;
  dataInicial: string;
  indexador: IndexadorReserva;
  /** Null: a série fica inteira. Lista: a série é dividida nestas partes. */
  partes: ParteAjuste[] | null;
}

const somaDasPartes = (partes: ParteAjuste[]) =>
  partes.reduce((total, p) => total + (Number(p.quantidade) || 0), 0);

/** Seletor do indexador: Real (padrão) ou INCC. O INCC fica desabilitado enquanto o código não estiver definido. */
function SeletorIndexador({ value, onChange }: { value: IndexadorReserva; onChange: (v: IndexadorReserva) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as IndexadorReserva)}>
      <SelectTrigger className="h-8 w-40" aria-label="Indexador"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="real">Real</SelectItem>
        <SelectItem value="incc" disabled={CODIGO_INDEXADOR_INCC == null}>
          {CODIGO_INDEXADOR_INCC == null ? 'INCC (código pendente)' : 'INCC'}
        </SelectItem>
      </SelectContent>
    </Select>
  );
}

/** Bloqueios que o checklist não cobre e que precisam aparecer: soma das séries e segundo proponente. */
const bloqueioVisivel = (b: string) =>
  b.includes('soma das séries') || b.includes('menor que a documentação') || b.includes('associado') || b.includes('segundo proponente');

const ROTULO_ESTADO: Record<string, string> = {
  nao_iniciada: 'Não iniciada',
  concluida: 'Reserva criada no CV',
  id_pendente: 'Criada no CV, ID pendente',
  series_pendentes: 'Reserva criada, faltam séries',
  erro: 'Erro ao criar',
};

/**
 * Reserva no CV. "Verificar" só consulta o CV (pré-cadastro e mapa) e mostra o que seria
 * enviado. A criação real exige: trava no .env, nenhuma pendência e a confirmação
 * digitando o id da unidade.
 */
export function ReservaCvSimulacaoDialog({ aberto, onFechar, simulacao, assinatura }: Props) {
  const [resp, setResp] = useState<RespostaReserva | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erroTela, setErroTela] = useState<string | null>(null);
  const [corretorCv, setCorretorCv] = useState<string | null>(null);
  const [corretorPronto, setCorretorPronto] = useState(false);
  const [confirmando, setConfirmando] = useState(false);
  const [editandoFluxo, setEditandoFluxo] = useState(false);
  const [linhasFluxo, setLinhasFluxo] = useState<LinhaAjuste[]>([]);
  const { can } = useAuth();
  // Mesma regra da tela de Parâmetros (enquanto a permissão não existe no banco, vale quem gerencia empreendimentos).
  const podeEditarFluxo = podeConfigurarReservaCv(can);
  const [enviando, setEnviando] = useState(false);

  const pedido = useCallback(
    (extra?: Partial<PedidoReservaCv>): PedidoReservaCv => ({
      simulacao: { id: simulacao.id, status: simulacao.status, dados_completos: simulacao.dados_completos },
      assinaturaCompleta: assinaturaCompleta(assinatura),
      corretorCv,
      ...extra,
    }),
    [simulacao, assinatura, corretorCv],
  );

  // Corretor da simulação: o vinculado, ou quem a criou.
  useEffect(() => {
    if (!aberto) return;
    const dono = simulacao.corretor_user_id ?? simulacao.user_id;
    if (!dono) { setCorretorPronto(true); return; }
    supabase.from('profiles').select('cvcrm_corretor_id').eq('user_id', dono).maybeSingle()
      .then(({ data }) => setCorretorCv((data as any)?.cvcrm_corretor_id ?? null))
      .then(() => setCorretorPronto(true), () => setCorretorPronto(true));
  }, [aberto, simulacao.corretor_user_id, simulacao.user_id]);

  const verificar = useCallback(async () => {
    setCarregando(true);
    setErroTela(null);
    try {
      const r = await simularReservaCv(pedido());
      setResp(r);
    } catch (e: any) {
      setErroTela(e?.message ?? 'Falha ao verificar.');
    } finally {
      setCarregando(false);
    }
  }, [pedido]);

  useEffect(() => {
    if (aberto && corretorPronto) void verificar();
    // verificar muda com o corretor; só roda quando ele já foi resolvido.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, corretorPronto]);

  const criar = async () => {
    setEnviando(true);
    setErroTela(null);
    try {
      const r = await criarReservaCv(pedido({ confirmar: true }));
      setResp(r);
      if (r.erro) setErroTela(r.erro);
      setConfirmando(false);
    } catch (e: any) {
      setErroTela(e?.message ?? 'Falha ao criar.');
    } finally {
      setEnviando(false);
      setConfirmando(false);
    }
  };

  const r = resp?.resultado;
  const tiposDasSeries = [...new Set((r?.series ?? []).map((s) => s.tipo))];
  const estado = resp?.estado;
  const jaCriada = estado?.status === 'concluida';
  const idReservaCv = idDaReservaCv(estado);
  const linkCv = resp?.dominioCv && idReservaCv ? linkReservaCv(resp.dominioCv, idReservaCv) : null;
  const podeCriar = !!resp && r?.ok && resp.criacaoLiberada && !jaCriada;

  // Checklist: o que falta para reservar, em linguagem simples (ver reservaCvProntidao).
  const pessoaConfirmada = resp?.diagnostico?.campoDaPessoa === 'confirmado pelo corretor'
    ? String(r?.corpo.idpessoa_cv ?? '') : null;
  const fatos: FatosReserva | null = r ? {
    simulacaoAprovada: simulacao.status === 'aprovada',
    assinaturaCompleta: assinaturaCompleta(assinatura),
    faltamCredenciais: resp?.credenciaisOk ? [] : ['CVCRM_DOMAIN', 'CVCRM_EMAIL', 'CVCRM_TOKEN', 'CVCRM_TOKEN_V3'],
    criacaoLiberada: !!resp?.criacaoLiberada,
    tabelaConfigurada: r.corpo.idtabela != null,
    tipoVendaConfigurado: r.corpo.idtipovenda != null,
    seriesSemId: tiposDasSeries.filter((t) => resp?.idseriePorTipo?.[t] == null),
    unidadeGuardada: !!simulacao.dados_completos?.property?.cv_idunidade,
    unidadeNoCv: r.corpo.idunidade != null,
    pessoaConfirmada,
    pessoaNoCv: pessoaConfirmada ? null : (resp?.diagnostico?.idpessoaNoCv != null ? String(resp.diagnostico.idpessoaNoCv) : null),
    corretorNoCv: r.corpo.idcorretor != null,
  } : null;
  const checklist = fatos ? checklistReserva(fatos) : [];

  const confirmarCliente = async () => {
    if (!fatos?.pessoaNoCv) return;
    setErroTela(null);
    try {
      await confirmarPessoaCv(simulacao.id, fatos.pessoaNoCv);
      await verificar();
    } catch (e: any) {
      setErroTela(e?.message ?? 'Não foi possível confirmar o cliente.');
    }
  };

  const abrirEdicaoFluxo = () => {
    if (!r) return;
    const dataPadrao = r.fluxo.find((x) => x.dataInicial)?.dataInicial ?? '';
    setLinhasFluxo(r.fluxo.map((x) => ({
      chave: x.chave,
      tipo: x.tipo,
      quantidade: x.quantidade,
      valor: x.valor,
      dataInicial: x.dataInicial ?? dataPadrao,
      indexador: indexadorDoCodigo(x.idindexador),
      partes: x.partes
        ? x.partes.map((p) => ({
          quantidade: String(p.quantidade),
          dataInicial: p.dataInicial ?? x.dataInicial ?? dataPadrao,
          indexador: indexadorDoCodigo(p.idindexador),
        }))
        : null,
    })));
    setEditandoFluxo(true);
  };
  const atualizarLinha = (i: number, mudanca: Partial<Pick<LinhaAjuste, 'dataInicial' | 'indexador'>>) =>
    setLinhasFluxo((ls) => ls.map((l, j) => (j === i ? { ...l, ...mudanca } : l)));
  const atualizarParte = (i: number, k: number, mudanca: Partial<ParteAjuste>) =>
    setLinhasFluxo((ls) => ls.map((l, j) => (j !== i || !l.partes
      ? l
      : { ...l, partes: l.partes.map((p, m) => (m === k ? { ...p, ...mudanca } : p)) })));
  const dividirLinha = (i: number) =>
    setLinhasFluxo((ls) => ls.map((l, j) => (j !== i ? l : {
      ...l,
      partes: [{ quantidade: String(l.quantidade), dataInicial: l.dataInicial, indexador: l.indexador }],
    })));
  const juntarLinha = (i: number) =>
    setLinhasFluxo((ls) => ls.map((l, j) => (j === i ? { ...l, partes: null } : l)));
  const adicionarParte = (i: number) =>
    setLinhasFluxo((ls) => ls.map((l, j) => {
      if (j !== i || !l.partes) return l;
      const falta = l.quantidade - somaDasPartes(l.partes);
      const ultima = l.partes[l.partes.length - 1];
      const nova: ParteAjuste = {
        quantidade: String(falta > 0 ? falta : 1),
        dataInicial: ultima?.dataInicial ?? l.dataInicial,
        indexador: ultima?.indexador ?? l.indexador,
      };
      return { ...l, partes: [...l.partes, nova] };
    }));
  const removerParte = (i: number, k: number) =>
    setLinhasFluxo((ls) => ls.map((l, j) => (j !== i || !l.partes ? l : { ...l, partes: l.partes.filter((_, m) => m !== k) })));
  const salvarAjustes = async (ajustes: Record<string, AjusteSerieApi>) => {
    setErroTela(null);
    try {
      await salvarAjustesCv(simulacao.id, ajustes);
      setEditandoFluxo(false);
      await verificar();
    } catch (e: any) {
      setErroTela(e?.message ?? 'Não foi possível salvar os ajustes.');
    }
  };
  const salvarEdicao = () => {
    const ajustes: Record<string, AjusteSerieApi> = {};
    for (const l of linhasFluxo) {
      if (!l.partes) {
        ajustes[l.chave] = { dataInicial: l.dataInicial || null, idindexador: codigoDoIndexador(l.indexador) };
        continue;
      }
      const partes: ParteSerie[] = l.partes.map((p) => ({
        quantidade: Number(p.quantidade),
        dataInicial: p.dataInicial || null,
        idindexador: codigoDoIndexador(p.indexador),
      }));
      if (partes.some((p) => !Number.isInteger(p.quantidade) || p.quantidade < 1)) {
        setErroTela(`Cada parte de ${l.tipo} precisa ter pelo menos 1 parcela.`);
        return;
      }
      const soma = somaDasPartes(l.partes);
      if (soma !== l.quantidade) {
        setErroTela(`As partes de ${l.tipo} somam ${soma} parcelas, mas a série tem ${l.quantidade}. Ajuste as quantidades.`);
        return;
      }
      if (partes.some((p) => !p.dataInicial)) {
        setErroTela(`Informe o vencimento de cada parte de ${l.tipo}.`);
        return;
      }
      ajustes[l.chave] = { partes };
    }
    void salvarAjustes(ajustes);
  };

  return (
    <Dialog open={aberto} onOpenChange={(o) => !o && onFechar()}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Reserva no CV</DialogTitle>
          <DialogDescription>
            Conferência com os dados reais do CV (só leitura). A criação só acontece depois da confirmação abaixo.
          </DialogDescription>
        </DialogHeader>

        {carregando && !resp && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Consultando o CV…</p>
        )}
        {erroTela && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{erroTela}</p>}

        {resp && r && (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {r.ok ? (
                <Badge className="gap-1"><CircleCheck className="h-3 w-3" /> Pronta para enviar</Badge>
              ) : (
                <Badge variant="destructive" className="gap-1"><CircleAlert className="h-3 w-3" /> Há pendências</Badge>
              )}
              {estado && estado.status !== 'nao_iniciada' && (
                <Badge variant="outline">{ROTULO_ESTADO[estado.status]}{idReservaCv ? ` · ID ${idReservaCv}` : ''}</Badge>
              )}
              <Button size="sm" variant="outline" onClick={() => void verificar()} disabled={carregando}>
                {carregando ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Verificar de novo'}
              </Button>
            </div>

            <section className="space-y-2">
              <h4 className="text-sm font-semibold">O que falta para reservar</h4>
              <ul className="space-y-1.5 text-sm">
                {checklist.map((item) => (
                  <li key={item.id} className="flex gap-2">
                    {item.ok
                      ? <CircleCheck className="mt-0.5 h-4 w-4 flex-none text-emerald-600" />
                      : <CircleAlert className="mt-0.5 h-4 w-4 flex-none text-destructive" />}
                    <span>
                      {item.rotulo}
                      {!item.ok && item.dica && <span className="block text-xs text-muted-foreground">{item.dica}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              {fatos?.pessoaNoCv && !pessoaConfirmada && (
                <Button size="sm" onClick={() => void confirmarCliente()}>
                  Confirmar cliente (pessoa {fatos.pessoaNoCv})
                </Button>
              )}
            </section>
            {r.bloqueios.filter(bloqueioVisivel).length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {r.bloqueios.filter(bloqueioVisivel).map((b) => <li key={b}>{b}</li>)}
              </ul>
            )}
            {resp.avisos.filter((a) => !a.includes('tomada de cliente.id')).length > 0 && (
              <ul className="space-y-1 text-sm text-amber-700 dark:text-amber-400">
                {resp.avisos.filter((a) => !a.includes('tomada de cliente.id')).map((a) => <li key={a} className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />{a}</li>)}
              </ul>
            )}
            {!!resp.diagnostico?.chavesDoPrecadastro && (
              <p className="rounded-md bg-muted p-2 text-xs">
                Campos do pré-cadastro no CV (para achar o identificador da pessoa): {JSON.stringify(resp.diagnostico.chavesDoPrecadastro)}
              </p>
            )}

            <section className="space-y-1">
              <h4 className="text-sm font-semibold">Corpo da reserva</h4>
              <dl className="grid grid-cols-[11rem_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted-foreground">Identificador próprio</dt><dd>{r.corpo.idreserva_int}</dd>
                <dt className="text-muted-foreground">Pessoa (CV)</dt><dd>{r.corpo.idpessoa_cv ?? '—'}</dd>
                <dt className="text-muted-foreground">Empreendimento / unidade</dt><dd>{r.corpo.idempreendimento ?? '—'} / {r.corpo.idunidade ?? '—'}</dd>
                <dt className="text-muted-foreground">Corretor (CV)</dt><dd>{r.corpo.idcorretor ?? '—'}</dd>
                <dt className="text-muted-foreground">Tabela / tipo de venda</dt><dd>{r.corpo.idtabela ?? '—'} / {r.corpo.idtipovenda ?? '—'}</dd>
              </dl>
            </section>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-semibold">
                  Séries do fluxo {resp.diagnostico?.ajustesDeSerie && <span className="text-xs font-normal text-amber-700">(vencimento ou indexador ajustado)</span>}
                </h4>
                {podeEditarFluxo && !editandoFluxo && !jaCriada && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={abrirEdicaoFluxo}>Editar fluxo</Button>
                    {resp.diagnostico?.ajustesDeSerie && (
                      <Button size="sm" variant="ghost" onClick={() => void salvarAjustes({})}>Voltar ao calculado</Button>
                    )}
                  </div>
                )}
              </div>

              {!editandoFluxo ? (
                <>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground"><th className="py-1">Tipo</th><th>Qtd.</th><th>Valor</th><th>1ª data</th><th>Indexador</th><th className="text-right">Total</th></tr>
                    </thead>
                    <tbody>
                      {r.series.map((x, i) => (
                        <tr key={`${x.tipo}-${i}`} className="border-t">
                          <td className="py-1">{x.tipo}{x.gerencial && <span className="text-muted-foreground"> (gerencial)</span>}</td>
                          <td>{x.quantidade}</td><td>{formatCurrency(x.valor)}</td><td>{x.dataInicial ?? '—'}</td>
                          <td>{rotuloIndexador(x.idindexador)}</td>
                          <td className="text-right">{formatCurrency(x.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="pt-1 text-xs text-muted-foreground">
                    Soma das séries que o cliente paga: {formatCurrency(r.resumo.totalPago)} · esperado (venda − desconto + documentação): {formatCurrency(r.resumo.esperado)}
                    {Math.abs(r.resumo.diferenca) >= 0.01 && ` · diferença ${formatCurrency(r.resumo.diferenca)}`}
                  </p>
                </>
              ) : (
                <div className="space-y-2">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-muted-foreground"><th className="py-1">Tipo</th><th>Qtd.</th><th>Valor</th><th>Vencimento</th><th>Indexador</th><th /></tr>
                    </thead>
                    <tbody>
                      {linhasFluxo.map((l, i) => (
                        <Fragment key={l.chave}>
                          <tr className="border-t">
                            <td className="py-1 pr-2">{l.tipo}</td>
                            <td className="pr-2">{l.quantidade}</td>
                            <td className="pr-2">{formatCurrency(l.valor)}</td>
                            {l.partes ? (
                              <td colSpan={2} className="pr-2 text-xs text-muted-foreground">
                                dividida em {l.partes.length} {l.partes.length === 1 ? 'parte' : 'partes'} (abaixo)
                              </td>
                            ) : (
                              <>
                                <td className="pr-2"><Input className="h-8 w-40" type="date" value={l.dataInicial} onChange={(e) => atualizarLinha(i, { dataInicial: e.target.value })} /></td>
                                <td className="pr-2"><SeletorIndexador value={l.indexador} onChange={(v) => atualizarLinha(i, { indexador: v })} /></td>
                              </>
                            )}
                            <td className="whitespace-nowrap text-right">
                              {l.tipo === 'Parcela Mensal' && (
                                l.partes
                                  ? <Button size="sm" variant="ghost" onClick={() => juntarLinha(i)}>Juntar</Button>
                                  : <Button size="sm" variant="ghost" onClick={() => dividirLinha(i)}>Dividir</Button>
                              )}
                            </td>
                          </tr>
                          {l.partes && l.partes.map((p, k) => (
                            <tr key={k} className="bg-muted/40">
                              <td className="py-1 pl-4 text-xs text-muted-foreground">Parte {k + 1}</td>
                              <td className="pr-2"><Input className="h-8 w-20" inputMode="numeric" aria-label={`Parcelas da parte ${k + 1}`} value={p.quantidade} onChange={(e) => atualizarParte(i, k, { quantidade: e.target.value.replace(/\D/g, '') })} /></td>
                              <td className="pr-2 text-xs text-muted-foreground">{formatCurrency(l.valor)} cada</td>
                              <td className="pr-2"><Input className="h-8 w-40" type="date" aria-label={`Vencimento da parte ${k + 1}`} value={p.dataInicial} onChange={(e) => atualizarParte(i, k, { dataInicial: e.target.value })} /></td>
                              <td className="pr-2"><SeletorIndexador value={p.indexador} onChange={(v) => atualizarParte(i, k, { indexador: v })} /></td>
                              <td className="text-right">
                                {l.partes && l.partes.length > 1 && (
                                  <Button size="sm" variant="ghost" onClick={() => removerParte(i, k)}>Remover</Button>
                                )}
                              </td>
                            </tr>
                          ))}
                          {l.partes && (
                            <tr className="bg-muted/40">
                              <td colSpan={6} className="pb-2 pl-4 pt-1">
                                <div className="flex flex-wrap items-center gap-3">
                                  <Button size="sm" variant="outline" className="gap-1" onClick={() => adicionarParte(i)}>
                                    <Plus className="h-3 w-3" /> Adicionar parte
                                  </Button>
                                  <span className={`text-xs ${somaDasPartes(l.partes) === l.quantidade ? 'text-muted-foreground' : 'text-destructive'}`}>
                                    {somaDasPartes(l.partes)} de {l.quantidade} parcelas distribuídas
                                  </span>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                  <p className="text-xs text-muted-foreground">
                    Valores e tipos não mudam aqui. Dividir: a parcela mensal pode ser separada em partes, cada uma com seu vencimento e indexador; a soma das partes precisa ser igual à quantidade da série. Indexador: Real (padrão) ou INCC.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" onClick={salvarEdicao}>Salvar vencimento e indexador</Button>
                    <Button size="sm" variant="outline" onClick={() => setEditandoFluxo(false)}>Cancelar</Button>
                  </div>
                </div>
              )}
            </section>

            {estado?.erro && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{estado.erro}</p>}

            <section className="space-y-2 border-t pt-3">
              <h4 className="text-sm font-semibold">Criar a reserva no CV</h4>
              {jaCriada ? (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-500/5 p-3 text-sm">
                  <p className="font-semibold text-emerald-700 dark:text-emerald-400">Reserva criada com sucesso no CV.</p>
                  <p>ID da reserva no CV: <strong>{idReservaCv ?? 'não informado pelo CV'}</strong></p>
                  {linkCv && (
                    <a href={linkCv} target="_blank" rel="noreferrer" className="mt-1 inline-block font-medium text-primary underline">
                      Abrir a reserva no CV
                    </a>
                  )}
                </div>
              ) : !resp.criacaoLiberada ? (
                <p className="text-sm text-muted-foreground">
                  A criação real está travada. Para liberar, coloque <code>CVCRM_PERMITIR_CRIACAO=sim</code> em supabase/functions/.env.
                </p>
              ) : !r.ok ? (
                <p className="text-sm text-muted-foreground">Resolva as pendências acima para liberar a criação.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  {!confirmando ? (
                    <Button variant="destructive" disabled={!podeCriar || enviando} onClick={() => setConfirmando(true)}>
                      {estado && estado.status !== 'nao_iniciada' ? 'Tentar de novo' : 'Criar reserva no CV'}
                    </Button>
                  ) : (
                    <>
                      <span className="text-sm">
                        Criar de verdade no CV a reserva da unidade {r.corpo.idunidade}? A unidade é conferida de novo no CV agora.
                      </span>
                      <Button variant="destructive" disabled={enviando} onClick={() => void criar()}>
                        {enviando ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar'}
                      </Button>
                      <Button variant="outline" disabled={enviando} onClick={() => setConfirmando(false)}>Cancelar</Button>
                    </>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
