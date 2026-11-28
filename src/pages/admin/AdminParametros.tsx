import { useCallback, useEffect, useState } from 'react';
import { CircleCheck, CircleAlert, Loader2, Save, Search, Wand2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { getUserFriendlyError } from '@/lib/errorHandler';
import {
  CONFIG_RESERVA_PADRAO,
  carregarConfigsReserva,
  configuracaoCompleta,
  normalizarConfigReserva,
  reservaCvDisponivel,
  salvarConfigReserva,
  type ConfigsReserva,
} from '@/lib/reservaCvConfig';
import {
  TIPOS_SERIE,
  buscarTabelasCv,
  carregarParametrosCv,
  carregarSeriesCv,
  formaPadraoDoTipo,
  salvarParametrosCv,
  salvarSeriesCv,
  sugerirSeriesCv,
  type ParametrosCv,
  type TabelaCv,
} from '@/lib/reservaCvApi';

const FORMAS = ['pix', 'boleto'];

/** Séries do CV: idserie e forma de pagamento de cada tipo, e o tratamento de juros. */
function SecaoSeries({ parametros, aoSalvar }: { parametros: ParametrosCv; aoSalvar: (p: ParametrosCv) => void }) {
  const { toast } = useToast();
  const [ids, setIds] = useState<Record<string, string>>({});
  const [formas, setFormas] = useState<Record<string, string>>(parametros.formaPorTipo);
  const [juros, setJuros] = useState(parametros.jurosCondicao);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    carregarSeriesCv().then((s) => setIds(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, v == null ? '' : String(v)])))).catch(() => undefined);
  }, []);

  const sugerir = async () => {
    setOcupado(true);
    try {
      const sug = await sugerirSeriesCv([...TIPOS_SERIE]);
      setIds((atual) => ({ ...atual, ...Object.fromEntries(Object.entries(sug).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])) }));
      toast({ title: 'Sugestão aplicada', description: 'Confira os códigos e salve.' });
    } catch (e: unknown) {
      toast({ title: 'Não foi possível consultar o catálogo do CV', description: getUserFriendlyError(e), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  const salvar = async () => {
    setOcupado(true);
    try {
      await salvarSeriesCv(Object.fromEntries(Object.entries(ids).map(([k, v]) => [k, v.trim() === '' ? null : Number(v)])));
      aoSalvar(await salvarParametrosCv({ formaPorTipo: formas, jurosCondicao: juros, empreendimentoCv: parametros.empreendimentoCv }));
      toast({ title: 'Séries salvas' });
    } catch (e: unknown) {
      toast({ title: 'Erro ao salvar', description: getUserFriendlyError(e), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Séries do CV</CardTitle>
        <CardDescription>Código da série (idserie) de cada tipo e a forma de pagamento com que ela é lançada na reserva.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground"><th className="py-1">Tipo no simulador</th><th>idserie no CV</th><th>Forma de pagamento</th></tr>
            </thead>
            <tbody>
              {TIPOS_SERIE.map((t) => (
                <tr key={t} className="border-t">
                  <td className="py-2 pr-3 font-medium">{t}</td>
                  <td className="pr-3">
                    <Input className="h-8 w-28" inputMode="numeric" value={ids[t] ?? ''} onChange={(e) => setIds((a) => ({ ...a, [t]: e.target.value.replace(/\D/g, '') }))} />
                  </td>
                  <td>
                    <Select value={formas[t] || formaPadraoDoTipo(t)} onValueChange={(v) => setFormas((f) => ({ ...f, [t]: v }))}>
                      <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                      <SelectContent>{FORMAS.map((f) => <SelectItem key={f} value={f}>{f}</SelectItem>)}</SelectContent>
                    </Select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Juros nas condições (NC = não calcular)</Label>
            <Input className="h-8 w-28" value={juros} onChange={(e) => setJuros(e.target.value.toUpperCase())} maxLength={4} />
          </div>
          <Button size="sm" variant="outline" onClick={() => void sugerir()} disabled={ocupado} className="gap-1.5">
            <Wand2 className="h-3 w-3" /> Sugerir pelo catálogo do CV
          </Button>
          <Button size="sm" onClick={() => void salvar()} disabled={ocupado} className="gap-1.5">
            {ocupado ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} Salvar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/** Uma linha por empreendimento: id no CV, tabela de preço, tipo de venda e criação automática. */
function LinhaEmpreendimento({ id, nome, config, idCv, aoSalvar }: {
  id: string; nome: string; config: typeof CONFIG_RESERVA_PADRAO; idCv: string;
  aoSalvar: (id: string, idCv: string, config: typeof CONFIG_RESERVA_PADRAO) => Promise<void>;
}) {
  const { toast } = useToast();
  const [cv, setCv] = useState(idCv);
  const [tabela, setTabela] = useState(config.idtabela?.toString() ?? '');
  const [tipoVenda, setTipoVenda] = useState(config.idtipovenda?.toString() ?? '');
  const [auto, setAuto] = useState(config.automatica);
  const [tabelas, setTabelas] = useState<TabelaCv[] | null>(null);
  const [ocupado, setOcupado] = useState(false);

  const rascunho = normalizarConfigReserva({ idtabela: tabela, idtipovenda: tipoVenda, automatica: auto });
  const completa = configuracaoCompleta(rascunho);

  const buscar = async () => {
    setOcupado(true);
    try {
      const r = await buscarTabelasCv(cv.trim());
      setTabelas(r.usaveis);
      toast({ title: `${r.usaveis.length} tabela(s) utilizável(is) de ${r.total}`, description: 'Aprovadas, ativas, vigentes hoje e visíveis ao corretor.' });
    } catch (e: unknown) {
      toast({ title: 'Não foi possível buscar as tabelas', description: getUserFriendlyError(e), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  const salvar = async () => {
    setOcupado(true);
    try {
      await aoSalvar(id, cv.trim(), rascunho);
      toast({ title: `Reserva de ${nome} salva` });
    } catch (e: unknown) {
      toast({ title: 'Erro ao salvar', description: getUserFriendlyError(e), variant: 'destructive' });
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="space-y-3 border-t py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{nome}</p>
        <div className="flex items-center gap-2">
          {completa ? <Badge className="gap-1"><CircleCheck className="h-3 w-3" /> Completo</Badge> : <Badge variant="outline" className="gap-1"><CircleAlert className="h-3 w-3" /> Incompleto</Badge>}
          <Button size="sm" variant="outline" onClick={() => void salvar()} disabled={ocupado} className="h-8 gap-1.5">
            {ocupado ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />} Salvar
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-4">
        <div className="space-y-1">
          <Label className="text-xs">Código do empreendimento no CV</Label>
          <div className="flex gap-1">
            <Input value={cv} onChange={(e) => setCv(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="ex.: 32" />
            <Button size="icon" variant="outline" className="h-10 w-10 flex-none" title="Buscar tabelas de preço no CV" onClick={() => void buscar()} disabled={ocupado || !cv.trim()}>
              <Search className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Tabela de preço (idtabela)</Label>
          {tabelas ? (
            <Select value={tabela} onValueChange={setTabela}>
              <SelectTrigger><SelectValue placeholder="Escolha a tabela" /></SelectTrigger>
              <SelectContent>
                {tabelas.map((t) => <SelectItem key={t.idtabela} value={String(t.idtabela)}>{t.idtabela} · {t.nome}{t.maximoParcelas ? ` (até ${t.maximoParcelas}x)` : ''}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : (
            <Input value={tabela} onChange={(e) => setTabela(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="ex.: 55" />
          )}
        </div>
        <div className="space-y-1">
          <Label className="text-xs">Tipo de venda (idtipovenda)</Label>
          <Input value={tipoVenda} onChange={(e) => setTipoVenda(e.target.value.replace(/\D/g, ''))} inputMode="numeric" placeholder="ex.: 3" />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <Switch id={`auto-p-${id}`} checked={auto && completa} onCheckedChange={setAuto} disabled={!completa} />
          <Label htmlFor={`auto-p-${id}`} className="text-xs">Criar automaticamente ao assinar</Label>
        </div>
      </div>
    </div>
  );
}

/**
 * Parâmetros da integração com o CV (reserva). Por ora ficam só neste computador
 * (`.cv-local/`), até a migração ser autorizada; a tela já é a definitiva.
 */
export default function AdminParametros() {
  const { toast } = useToast();
  const { empreendimentos } = useEmpreendimentoData();
  const [parametros, setParametros] = useState<ParametrosCv | null>(null);
  const [configs, setConfigs] = useState<ConfigsReserva>({});

  const carregar = useCallback(async () => {
    try {
      const [p, c] = await Promise.all([carregarParametrosCv(), carregarConfigsReserva()]);
      setParametros(p);
      setConfigs(c);
    } catch (e: unknown) {
      toast({ title: 'Não foi possível ler os parâmetros', description: getUserFriendlyError(e), variant: 'destructive' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { void carregar(); }, [carregar]);

  if (!reservaCvDisponivel) {
    return <p className="p-4 text-sm text-muted-foreground">Os parâmetros da reserva no CV só estão disponíveis no ambiente local por enquanto.</p>;
  }
  if (!parametros) return <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Carregando…</p>;

  const salvarEmpreendimento = async (id: string, idCv: string, config: ReturnType<typeof normalizarConfigReserva>) => {
    const salvo = await salvarConfigReserva(id, config);
    const novo = await salvarParametrosCv({
      formaPorTipo: parametros.formaPorTipo, jurosCondicao: parametros.jurosCondicao,
      empreendimentoCv: { ...parametros.empreendimentoCv, [id]: idCv },
    });
    setConfigs((c) => ({ ...c, [id]: salvo }));
    setParametros(novo);
  };

  const { integracao } = parametros;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Integração com o CV</CardTitle>
          <CardDescription>Credenciais e trava de segurança ficam em supabase/functions/.env; aqui você só vê o estado.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2 text-sm">
          {integracao.credenciaisOk
            ? <Badge className="gap-1"><CircleCheck className="h-3 w-3" /> Credenciais preenchidas</Badge>
            : <Badge variant="destructive" className="gap-1"><CircleAlert className="h-3 w-3" /> Faltam: {integracao.faltam.join(', ')}</Badge>}
          {integracao.criacaoLiberada
            ? <Badge variant="destructive">Criação real LIBERADA</Badge>
            : <Badge variant="outline">Criação real travada (CVCRM_PERMITIR_CRIACAO)</Badge>}
        </CardContent>
      </Card>

      <SecaoSeries parametros={parametros} aoSalvar={setParametros} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Reserva por empreendimento</CardTitle>
          <CardDescription>
            Informe o código do empreendimento no CV e use a lupa para listar as tabelas aprovadas, ativas, vigentes hoje e visíveis ao corretor.
            O tipo de venda é informado à mão.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {empreendimentos.length === 0 && <p className="text-sm text-muted-foreground">Nenhum empreendimento cadastrado.</p>}
          {empreendimentos.map((e) => (
            <LinhaEmpreendimento
              key={e.id}
              id={e.id}
              nome={e.name}
              config={configs[e.id] ?? CONFIG_RESERVA_PADRAO}
              idCv={parametros.empreendimentoCv[e.id] ?? ''}
              aoSalvar={salvarEmpreendimento}
            />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
