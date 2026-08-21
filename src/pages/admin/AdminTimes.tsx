import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Loader2, ChevronDown, ChevronUp, Users, UserCog, Building2,
  RefreshCw, AlertCircle, CheckCircle2, Link2,
} from 'lucide-react';

/**
 * Espelho dos times do CVCRM.
 *
 * O CVCRM é a fonte da verdade da estrutura comercial: times, corretores e
 * gerentes são cadastrados lá. Esta tela mostra essa estrutura como ela está,
 * em vez de manter um cadastro paralelo que divergiria com o tempo.
 *
 * Os corretores de cada time vêm do cadastro de corretores (que traz idtime em
 * cada registro); os gerentes vêm do detalhe do time, porque no CVCRM gerente é
 * "usuário", não corretor, e não aparece naquele cadastro.
 */

interface CorretorDoTime {
  idcorretor: number;
  nome: string;
  email: string;
  ativo: boolean;
  imobiliaria: string | null;
}

interface GerenteDoTime {
  idusuario: number;
  nome: string;
  nivel: string | null;
  categoria: string | null;
}

interface TimeCvcrm {
  idtime: string;
  nome: string;
  corretores: CorretorDoTime[];
  gerentes: GerenteDoTime[];
  empreendimentos: string[];
  totalCorretores: number;
  totalGerentes: number;
  /** Times de viabilizacao nao usam o simulador: ninguem ali recebe acesso. */
  semAcessoAoSimulador?: boolean;
}

export default function AdminTimes() {
  const { toast } = useToast();

  const [times, setTimes] = useState<TimeCvcrm[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [expandido, setExpandido] = useState<string | null>(null);
  const [busca, setBusca] = useState('');

  /** Quem, entre os corretores do CVCRM, já tem acesso ao simulador. */
  const [idsComAcesso, setIdsComAcesso] = useState<Set<string>>(new Set());

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const { data, error } = await supabase.functions.invoke('cv-crm-sync', {
        body: { action: 'listar-times-completo' },
        headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
      });

      if (error) {
        let detalhe = error.message;
        try {
          const corpo = await (error as any)?.context?.json?.();
          if (corpo?.error) detalhe = corpo.error;
        } catch { /* sem corpo legível */ }
        throw new Error(detalhe);
      }

      setTimes((data as any)?.times ?? []);

      // Cruzamos com os perfis para mostrar quem já consegue entrar no simulador
      // — é o que diferencia "está no time" de "tem acesso à ferramenta".
      const { data: perfis } = await (supabase as any)
        .from('profiles')
        .select('cvcrm_corretor_id')
        .not('cvcrm_corretor_id', 'is', null);
      setIdsComAcesso(new Set((perfis ?? []).map((p: any) => String(p.cvcrm_corretor_id))));
    } catch (e: any) {
      setErro(e?.message ?? 'Não foi possível carregar os times do CVCRM.');
      toast({
        title: 'Erro ao carregar times',
        description: e?.message ?? 'Verifique a integração com o CVCRM.',
        variant: 'destructive',
        duration: 6000,
      });
    } finally {
      setCarregando(false);
    }
  }, [toast]);

  useEffect(() => { carregar(); }, [carregar]);

  const termo = busca.trim().toLowerCase();

  const filtrados = useMemo(() => {
    if (!termo) return times;
    return times.filter((t) =>
      t.nome.toLowerCase().includes(termo) ||
      t.gerentes.some((g) => (g.nome ?? '').toLowerCase().includes(termo)) ||
      t.corretores.some((c) =>
        (c.nome ?? '').toLowerCase().includes(termo) ||
        (c.email ?? '').toLowerCase().includes(termo)
      )
    );
  }, [times, termo]);

  const totais = useMemo(() => {
    const corretores = times.reduce((s, t) => s + t.totalCorretores, 0);
    const comAcesso = times.reduce(
      (s, t) => t.semAcessoAoSimulador
        ? s
        : s + t.corretores.filter((c) => idsComAcesso.has(String(c.idcorretor))).length,
      0
    );
    return {
      times: times.length,
      corretores,
      gerentes: times.reduce((s, t) => s + t.totalGerentes, 0),
      comAcesso,
    };
  }, [times, idsComAcesso]);

  if (carregando) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-muted-foreground">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm">Carregando times do CVCRM…</p>
      </div>
    );
  }

  if (erro) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="flex items-start gap-3 p-6">
          <AlertCircle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
          <div className="space-y-2">
            <p className="font-medium">Não foi possível carregar os times</p>
            <p className="text-sm text-muted-foreground">{erro}</p>
            <Button variant="outline" size="sm" onClick={carregar} className="gap-2">
              <RefreshCw className="h-4 w-4" /> Tentar novamente
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Times', value: totais.times, icon: <Users className="h-4 w-4" />, cor: 'text-primary bg-primary/10' },
          { label: 'Gerentes', value: totais.gerentes, icon: <UserCog className="h-4 w-4" />, cor: 'text-violet-600 bg-violet-100' },
          { label: 'Corretores', value: totais.corretores, icon: <Users className="h-4 w-4" />, cor: 'text-blue-600 bg-blue-100' },
          { label: 'Com acesso ao simulador', value: totais.comAcesso, icon: <Link2 className="h-4 w-4" />, cor: 'text-emerald-600 bg-emerald-100' },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`flex h-9 w-9 items-center justify-center rounded-lg flex-shrink-0 ${s.cor}`}>
                {s.icon}
              </div>
              <div>
                <p className="text-xs text-muted-foreground">{s.label}</p>
                <p className="text-xl font-bold leading-tight">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <Input
          placeholder="Buscar por time, gerente ou corretor…"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          className="max-w-sm"
        />
        <div className="flex items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {termo ? `${filtrados.length} de ${times.length} times` : `${times.length} time(s)`}
          </span>
          <Button variant="outline" size="sm" className="gap-2" onClick={carregar}>
            <RefreshCw className="h-4 w-4" /> Atualizar
          </Button>
        </div>
      </div>

      <p className="text-xs text-muted-foreground mb-4 flex items-center gap-1.5">
        <Building2 className="h-3.5 w-3.5" />
        Estrutura espelhada do CVCRM. Para alterar times ou vínculos, edite no CVCRM e clique em Atualizar.
      </p>

      <div className="space-y-3">
        {filtrados.length === 0 && (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground text-sm">
              {termo ? 'Nenhum time corresponde à busca.' : 'Nenhum time encontrado no CVCRM.'}
            </CardContent>
          </Card>
        )}

        {filtrados.map((t) => {
          const aberto = expandido === t.idtime;
          const comAcesso = t.corretores.filter((c) => idsComAcesso.has(String(c.idcorretor))).length;

          return (
            <Card key={t.idtime}>
              <CardContent className="p-0">
                <button
                  className="w-full flex items-center justify-between gap-4 p-4 text-left hover:bg-muted/40 transition-colors"
                  onClick={() => setExpandido(aberto ? null : t.idtime)}
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate">{t.nome}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t.gerentes.length > 0
                        ? `Gerência: ${t.gerentes.map((g) => g.nome).join(', ')}`
                        : 'Sem gerente cadastrado no CVCRM'}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-shrink-0">
                    <Badge variant="secondary" className="text-xs">
                      {t.totalCorretores} corretor(es)
                    </Badge>
                    {t.semAcessoAoSimulador ? (
                      <Badge variant="outline" className="text-xs text-muted-foreground">
                        Não usa o simulador
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className={`text-xs ${comAcesso === t.totalCorretores && comAcesso > 0
                          ? 'text-emerald-700 border-emerald-300 bg-emerald-50'
                          : 'text-amber-700 border-amber-300 bg-amber-50'}`}
                      >
                        {comAcesso} com acesso
                      </Badge>
                    )}
                    {aberto ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                  </div>
                </button>

                {aberto && (
                  <div className="border-t px-4 py-4 space-y-4">
                    {t.gerentes.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                          Gerência
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {t.gerentes.map((g) => (
                            <Badge key={g.idusuario} variant="secondary" className="gap-1.5 py-1">
                              <UserCog className="h-3 w-3" />
                              {g.nome}
                              {g.nivel && <span className="text-muted-foreground">· {g.nivel}</span>}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    {t.empreendimentos.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                          Empreendimentos
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {t.empreendimentos.map((e) => (
                            <Badge key={e} variant="outline" className="text-xs font-normal">{e}</Badge>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                        Corretores ({t.totalCorretores})
                      </p>
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {t.corretores.map((c) => {
                          const temAcesso = idsComAcesso.has(String(c.idcorretor));
                          return (
                            <div
                              key={c.idcorretor}
                              className="flex items-start gap-2 rounded-md border px-2.5 py-2 text-xs"
                            >
                              {temAcesso
                                ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0 mt-0.5" />
                                : <span className="h-3.5 w-3.5 rounded-full border border-dashed border-muted-foreground/50 flex-shrink-0 mt-0.5" />}
                              <div className="min-w-0">
                                <p className={`font-medium truncate ${!c.ativo ? 'text-muted-foreground line-through' : ''}`}>
                                  {c.nome}
                                </p>
                                <p className="text-muted-foreground truncate">{c.email}</p>
                                {!c.ativo && (
                                  <span className="text-[10px] text-destructive">inativo no CVCRM</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        indica corretor que já tem acesso ao simulador
                      </p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
