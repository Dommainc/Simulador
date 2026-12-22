import { useCallback, useEffect, useState } from 'react';
import { Activity, Loader2, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { pedirAtualizacaoAndamento } from '@/lib/andamentoCv';

interface Situacao { id: number; nome: string }

/** Situações já vistas no CV; sem nenhuma leitura ainda, mostra só a padrão ("Vendida"). */
export function opcoesDeVenda(conhecidas: unknown, marcadas: number[]): Situacao[] {
  const lista = Array.isArray(conhecidas)
    ? conhecidas.filter((s): s is Situacao => Number.isFinite(Number(s?.id)) && typeof s?.nome === 'string').map((s) => ({ id: Number(s.id), nome: s.nome }))
    : [];
  for (const id of marcadas) if (!lista.some((s) => s.id === id)) lista.push({ id, nome: id === 3 ? 'Vendida' : `Situação ${id}` });
  return lista.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

const quando = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : 'nunca';

export function AndamentoCvConfig({ podeAgir }: { podeAgir: boolean }) {
  const { toast } = useToast();
  const [cfg, setCfg] = useState<{ situacoes_venda: number[]; situacoes_conhecidas: unknown; sincronizado_em: string | null; ultimo_erro: string | null } | null>(null);
  const [marcadas, setMarcadas] = useState<Set<number>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [lendo, setLendo] = useState(false);

  const carregar = useCallback(async () => {
    const { data } = await supabase
      .from('cv_andamento_config')
      .select('situacoes_venda, situacoes_conhecidas, sincronizado_em, ultimo_erro')
      .eq('id', true)
      .maybeSingle();
    if (data) {
      setCfg(data);
      setMarcadas(new Set(data.situacoes_venda ?? []));
    }
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  if (!cfg) return null;
  const opcoes = opcoesDeVenda(cfg.situacoes_conhecidas, cfg.situacoes_venda ?? []);
  const mudou = [...marcadas].sort().join() !== [...(cfg.situacoes_venda ?? [])].sort().join();

  const salvar = async () => {
    if (marcadas.size === 0) {
      toast({ title: 'Escolha ao menos uma situação', variant: 'destructive' });
      return;
    }
    setSalvando(true);
    const { error } = await supabase
      .from('cv_andamento_config')
      .update({ situacoes_venda: [...marcadas], atualizado_em: new Date().toISOString() })
      .eq('id', true);
    setSalvando(false);
    if (error) {
      toast({ title: 'Não foi possível salvar', description: error.message, variant: 'destructive' });
      return;
    }
    toast({ title: 'Salvo', description: 'Vale a partir da próxima leitura do CV.' });
    carregar();
  };

  const lerAgora = async () => {
    setLendo(true);
    await pedirAtualizacaoAndamento(true);
    setLendo(false);
    carregar();
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Activity className="h-5 w-5 text-primary" />
            Andamento do cliente no CV
          </CardTitle>
          {podeAgir && (
            <Button variant="outline" onClick={lerAgora} disabled={lendo} className="gap-2">
              {lendo ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Ler o CV agora
            </Button>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Última leitura: {quando(cfg.sincronizado_em)}. Lê uma vez por dia e ao abrir Meus registros (no máximo a cada 30 minutos).
        </p>
        {cfg.ultimo_erro && <p className="text-sm text-destructive">Última leitura falhou: {cfg.ultimo_erro}</p>}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-sm font-semibold">Situações da reserva que contam como venda</div>
        <div className="grid gap-2 sm:grid-cols-2">
          {opcoes.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={marcadas.has(s.id)}
                disabled={!podeAgir}
                onCheckedChange={(v) => setMarcadas((atual) => {
                  const nova = new Set(atual);
                  if (v) nova.add(s.id); else nova.delete(s.id);
                  return nova;
                })}
              />
              {s.nome}
            </label>
          ))}
        </div>
        {podeAgir && (
          <Button onClick={salvar} disabled={!mudou || salvando} className="gap-2">
            {salvando && <Loader2 className="h-4 w-4 animate-spin" />}
            Salvar
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
