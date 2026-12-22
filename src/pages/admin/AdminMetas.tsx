import { useCallback, useEffect, useState } from 'react';
import { Loader2, Target } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CurrencyInput } from '@/components/ui/currency-input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { formatCurrency } from '@/lib/calculations';
import { buscarMetas, mesesRecentes, nomeDoMes, paraCentavos, percentual, primeiroDoMes, salvarMeta, type MetaDoGerente } from '@/lib/metas';

interface Linha { user_id: string; nome: string; vgv: number; qtd: number; meta?: MetaDoGerente }

/** Aba "Metas": meta mensal de VGV e de quantidade de cada gerente, e o atingido no mês. */
export default function AdminMetas() {
  const { toast } = useToast();
  const { can } = useAuth();
  const podeGravar = can('simulacoes.gerenciar_todas');
  // O mês que vem também, para lançar a meta antes de virar.
  const meses = [...mesesRecentes(1, new Date(Date.now() + 32 * 86400000)), ...mesesRecentes(12)].filter((m, i, a) => a.indexOf(m) === i);
  const [mes, setMes] = useState(primeiroDoMes());
  const [linhas, setLinhas] = useState<Linha[] | null>(null);
  const [indisponivel, setIndisponivel] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setLinhas(null);
    const [{ data: gerentes }, metas] = await Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      supabase.rpc('listar_gerentes' as any),
      buscarMetas(mes),
    ]);
    if (metas === null) {
      setIndisponivel(true);
      setLinhas([]);
      return;
    }
    setIndisponivel(false);
    const porId = new Map(metas.map((m) => [m.gerente_user_id, m]));
    const lista = ((gerentes as { user_id: string; full_name: string }[]) ?? []).map((g) => {
      const m = porId.get(g.user_id);
      return { user_id: g.user_id, nome: g.full_name, vgv: (m?.vgv_meta_centavos ?? 0) / 100, qtd: m?.qtd_meta ?? 0, meta: m };
    });
    setLinhas(lista);
  }, [mes]);

  useEffect(() => { carregar(); }, [carregar]);

  const alterar = (id: string, campo: 'vgv' | 'qtd', valor: number) =>
    setLinhas((atual) => atual?.map((l) => (l.user_id === id ? { ...l, [campo]: valor } : l)) ?? null);

  const salvar = async (l: Linha) => {
    setSalvando(l.user_id);
    const erro = await salvarMeta(l.user_id, mes, paraCentavos(l.vgv), l.qtd);
    setSalvando(null);
    if (erro) {
      toast({ title: 'Não foi possível salvar', description: erro, variant: 'destructive' });
      return;
    }
    toast({ title: 'Meta salva', description: `${l.nome} · ${nomeDoMes(mes)}` });
    carregar();
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Target className="h-5 w-5 text-primary" />
            Metas dos gerentes
          </CardTitle>
          <Select value={mes} onValueChange={setMes}>
            <SelectTrigger className="w-[200px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {meses.map((m) => <SelectItem key={m} value={m}>{nomeDoMes(m)}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <p className="text-sm text-muted-foreground">
          Atingido: vendas do time no mês pela etapa no CV. Cada pré-cadastro conta uma vez; VGV é o valor de venda menos o desconto.
        </p>
      </CardHeader>
      <CardContent>
        {linhas === null ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : indisponivel ? (
          <p className="text-sm text-muted-foreground">As metas ainda não estão disponíveis neste banco (falta a migração das metas).</p>
        ) : linhas.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum gerente encontrado.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-b text-left text-[12px] uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-3">Gerente</th>
                  <th className="py-2 pr-3">Meta de VGV</th>
                  <th className="py-2 pr-3">Meta de vendas</th>
                  <th className="py-2 pr-3">Atingido</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const vgvOk = (l.meta?.vgv_atingido_centavos ?? 0) / 100;
                  const qtdOk = l.meta?.qtd_atingida ?? 0;
                  const pv = percentual(vgvOk, l.vgv);
                  const pq = percentual(qtdOk, l.qtd);
                  const mudou = paraCentavos(l.vgv) !== (l.meta?.vgv_meta_centavos ?? 0) || l.qtd !== (l.meta?.qtd_meta ?? 0);
                  return (
                    <tr key={l.user_id} className="border-b last:border-0">
                      <td className="py-2 pr-3 font-semibold">{l.nome}</td>
                      <td className="py-2 pr-3">
                        <CurrencyInput value={l.vgv} onChange={(v) => alterar(l.user_id, 'vgv', v)} maxDigits={11} disabled={!podeGravar} className="w-[170px]" />
                      </td>
                      <td className="py-2 pr-3">
                        <Input
                          type="number" min={0} step={1} value={l.qtd} disabled={!podeGravar} className="w-[90px]"
                          onChange={(e) => alterar(l.user_id, 'qtd', Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                        />
                      </td>
                      <td className="py-2 pr-3 leading-tight">
                        <div>{formatCurrency(vgvOk)}{pv.pct !== null && <span className="text-muted-foreground"> · {pv.pct.toLocaleString('pt-BR')}%</span>}</div>
                        <div className="text-[13px] text-muted-foreground">
                          {qtdOk} {qtdOk === 1 ? 'venda' : 'vendas'}{pq.pct !== null && ` · ${pq.pct.toLocaleString('pt-BR')}%`}
                        </div>
                      </td>
                      <td className="py-2 text-right">
                        {podeGravar && (
                          <Button size="sm" onClick={() => salvar(l)} disabled={!mudou || salvando === l.user_id} className="gap-2">
                            {salvando === l.user_id && <Loader2 className="h-4 w-4 animate-spin" />}
                            Salvar
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
