import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CircleAlert, CircleCheck, Loader2, TriangleAlert } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { formatCurrency } from '@/lib/calculations';
import { assinaturaCompleta, type AssinaturaSimulacao } from '@/lib/assinatura';
import {
  carregarSeriesCv,
  criarReservaCv,
  salvarSeriesCv,
  simularReservaCv,
  sugerirSeriesCv,
  type PedidoReservaCv,
  type RespostaReserva,
} from '@/lib/reservaCvApi';

interface Props {
  aberto: boolean;
  onFechar: () => void;
  simulacao: { id: string; status?: string | null; dados_completos: Record<string, any> | null; user_id?: string; corretor_user_id?: string | null };
  assinatura?: AssinaturaSimulacao | null;
}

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
  const [enviando, setEnviando] = useState(false);
  const [series, setSeries] = useState<Record<string, string>>({});
  const [sugeridos, setSugeridos] = useState<string[]>([]);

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
      const salvas = Object.fromEntries(Object.entries(r.idseriePorTipo ?? {}).map(([k, v]) => [k, v == null ? '' : String(v)]));
      setSeries(salvas);
      // Tipos sem idserie salvo: já preenche com a sugestão do catálogo do CV (nome igual).
      // Fica só na tela até apertar "Salvar idserie", para você conferir.
      const faltam = [...new Set(r.resultado.series.map((s) => s.tipo))].filter((t) => !salvas[t]);
      if (faltam.length) {
        sugerirSeriesCv(faltam)
          .then((sug) => { setSugeridos(Object.keys(sug).filter((t) => sug[t] != null)); setSeries((atual) => ({ ...atual, ...Object.fromEntries(Object.entries(sug).filter(([t, v]) => v != null && !atual[t]).map(([t, v]) => [t, String(v)])) })); })
          .catch(() => undefined);
      }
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

  const salvarSeries = async () => {
    const limpo = Object.fromEntries(Object.entries(series).map(([k, v]) => [k, v.trim() === '' ? null : Number(v)]));
    await salvarSeriesCv(limpo as Record<string, number | null>);
    await verificar();
  };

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
  const podeCriar = !!resp && r?.ok && resp.criacaoLiberada && !jaCriada;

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
                <Badge variant="outline">{ROTULO_ESTADO[estado.status]}{estado.idReserva ? ` · ID ${estado.idReserva}` : ''}</Badge>
              )}
              <Button size="sm" variant="outline" onClick={() => void verificar()} disabled={carregando}>
                {carregando ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Verificar de novo'}
              </Button>
            </div>

            {r.bloqueios.length > 0 && (
              <ul className="list-disc space-y-1 pl-5 text-sm">{r.bloqueios.map((b) => <li key={b}>{b}</li>)}</ul>
            )}
            {resp.avisos.length > 0 && (
              <ul className="space-y-1 text-sm text-amber-700 dark:text-amber-400">
                {resp.avisos.map((a) => <li key={a} className="flex gap-2"><TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />{a}</li>)}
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

            <section className="space-y-1">
              <h4 className="text-sm font-semibold">Séries do fluxo</h4>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-muted-foreground"><th className="py-1">Tipo</th><th>Qtd.</th><th>Valor</th><th>1ª data</th><th className="text-right">Total</th></tr>
                </thead>
                <tbody>
                  {r.series.map((s, i) => (
                    <tr key={`${s.tipo}-${i}`} className="border-t">
                      <td className="py-1">{s.tipo}{s.gerencial && <span className="text-muted-foreground"> (gerencial)</span>}</td>
                      <td>{s.quantidade}</td><td>{formatCurrency(s.valor)}</td><td>{s.dataInicial ?? '—'}</td>
                      <td className="text-right">{formatCurrency(s.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="pt-1 text-xs text-muted-foreground">
                Soma das séries que o cliente paga: {formatCurrency(r.resumo.totalPago)} · esperado (venda − desconto + documentação): {formatCurrency(r.resumo.esperado)}
                {Math.abs(r.resumo.diferenca) >= 0.01 && ` · diferença ${formatCurrency(r.resumo.diferenca)}`}
              </p>
            </section>

            <section className="space-y-2">
              <h4 className="text-sm font-semibold">idserie do CV por tipo de série</h4>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {tiposDasSeries.map((t) => (
                  <label key={t} className="space-y-1 text-xs text-muted-foreground">
                    {t}
                    <Input value={series[t] ?? ''} inputMode="numeric" onChange={(e) => setSeries((s) => ({ ...s, [t]: e.target.value.replace(/\D/g, '') }))} className="h-8" />
                  </label>
                ))}
              </div>
              {sugeridos.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Sugeridos pelo catálogo do CV (nome igual ao do tipo): {sugeridos.join(', ')}. Confira e salve.
                </p>
              )}
              <Button size="sm" variant="outline" onClick={() => void salvarSeries()}>Salvar idserie</Button>
            </section>

            {estado?.erro && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">{estado.erro}</p>}

            <section className="space-y-2 border-t pt-3">
              <h4 className="text-sm font-semibold">Criar a reserva no CV</h4>
              {jaCriada ? (
                <p className="text-sm text-muted-foreground">Esta simulação já tem reserva criada no CV (ID {estado?.idReserva}).</p>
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
