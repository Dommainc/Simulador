import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Map as MapIcon, Zap } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CurrencyInput } from '@/components/ui/currency-input';
import { useAuth } from '@/contexts/AuthContext';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { formatCurrency } from '@/lib/calculations';
import { acharEmpreendimentoPorNome, calcularSimulacaoRapida, montarDadosRapida, type UnidadeDoMapa } from '@/lib/simulacaoRapida';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FluxoRapido } from '@/components/simulacoes/FluxoRapido';

const MAX_DIGITOS = 8;

function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[13px] font-semibold text-[#33496e]">{rotulo}</Label>
      {children}
      {dica && <p className="text-xs text-[#74849c]">{dica}</p>}
    </div>
  );
}

function Linha({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-[#eef2f8] py-2 last:border-0">
      <span className="text-sm text-[#5a6f92]">{rotulo}</span>
      <span className={destaque ? 'text-lg font-bold text-[#14223d]' : 'text-[14px] font-semibold text-[#14223d]'}>{valor}</span>
    </div>
  );
}

/**
 * Simulação rápida: começa escolhendo a unidade no mapa de disponibilidade (que traz o
 * valor de venda), pede só renda, carta de financiamento, subsídio, FGTS e ato, e mostra
 * o fluxo mês a mês com as mesmas regras do cálculo completo. Nada é salvo.
 */
export default function SimulacaoRapida() {
  const navigate = useNavigate();
  const { can } = useAuth();
  const unidadeDoMapa = (useLocation().state as { unidade?: UnidadeDoMapa } | null)?.unidade ?? null;
  const { empreendimentos } = useEmpreendimentoData();

  const [renda, setRenda] = useState(0);
  const [financiamento, setFinanciamento] = useState(0);
  const [primeiraPrestacao, setPrimeiraPrestacao] = useState(0);
  const [subsidio, setSubsidio] = useState(0);
  const [fgts, setFgts] = useState(0);
  const [ato, setAto] = useState(0);
  const [comAvalista, setComAvalista] = useState(false);
  const [comDocumentacao, setComDocumentacao] = useState(false);

  // Do mapa vem só o NOME do empreendimento; o id do cadastro (e com ele o cronograma de
  // obra e o limite de parcelas) é resolvido pelo nome, como no passo Imóvel da completa.
  // Se o nome não casar, quem simula escolhe o empreendimento na própria página.
  const [empreendimentoEscolhido, setEmpreendimentoEscolhido] = useState<string | undefined>();
  const empreendimentoId = useMemo(
    () => empreendimentoEscolhido ?? acharEmpreendimentoPorNome(unidadeDoMapa?.empreendimento_name, empreendimentos)?.id,
    [empreendimentoEscolhido, unidadeDoMapa, empreendimentos],
  );
  const empreendimentoDoCadastro = empreendimentos.find((e) => e.id === empreendimentoId);
  const semCronograma = !!empreendimentoDoCadastro && empreendimentoDoCadastro.monthlyEvolutionPercentages.length === 0;

  const dados = useMemo(
    () =>
      unidadeDoMapa
        ? montarDadosRapida(
            { ...unidadeDoMapa, empreendimento_id: empreendimentoId },
            { financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao, primeiraPrestacao },
          )
        : null,
    [unidadeDoMapa, empreendimentoId, financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao, primeiraPrestacao],
  );

  const r = useMemo(
    () =>
      calcularSimulacaoRapida({
        valorImovel: unidadeDoMapa?.sale_value ?? 0,
        valorAvaliacao: unidadeDoMapa?.appraisal_value,
        renda, financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao,
      }),
    [unidadeDoMapa, renda, financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao],
  );

  const escolherNoMapa = () => navigate('/dashboard/mapa-disponibilidade', { state: { modo: 'rapida' } });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
      <header className="flex items-start gap-3">
        <div className="grid h-11 w-11 flex-none place-items-center rounded-[12px] bg-gradient-to-br from-[#2c5fb3] to-[#3b7ae0] text-white">
          <Zap className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-[#14223d]">Simulação rápida</h1>
          <p className="text-sm text-[#5a6f92]">Sem dados do cliente e sem salvar: escolha a unidade e veja o fluxo da entrada.</p>
        </div>
      </header>

      {!unidadeDoMapa ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
            <MapIcon className="h-8 w-8 text-[#2c5fb3]" />
            <p className="max-w-sm text-sm text-[#5a6f92]">
              Comece escolhendo a unidade no mapa de disponibilidade. O valor de venda vem de lá.
            </p>
            <Button onClick={escolherNoMapa} className="gap-2">
              <MapIcon className="h-4 w-4" /> Escolher unidade no mapa
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#7d90b0]">Unidade escolhida</p>
                <p className="text-base font-semibold text-[#14223d]">
                  {unidadeDoMapa.empreendimento_name} · {[unidadeDoMapa.bloco, unidadeDoMapa.unit].filter(Boolean).join(' / ')}
                </p>
                <p className="text-sm text-[#5a6f92]">
                  Venda {formatCurrency(unidadeDoMapa.sale_value)}
                  {!!unidadeDoMapa.appraisal_value && unidadeDoMapa.appraisal_value !== unidadeDoMapa.sale_value && ` · Avaliação ${formatCurrency(unidadeDoMapa.appraisal_value)}`}
                </p>
                {unidadeDoMapa.sale_value <= 0 && (
                  <p className="text-xs text-destructive">Esta unidade está sem valor de venda no mapa.</p>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-[#33496e]">Empreendimento do cadastro:</span>
                  <Select value={empreendimentoId ?? ''} onValueChange={setEmpreendimentoEscolhido}>
                    <SelectTrigger className="h-8 w-64 text-xs">
                      <SelectValue placeholder="Selecione para aplicar a taxa de obra" />
                    </SelectTrigger>
                    <SelectContent>
                      {empreendimentos.map((e) => (
                        <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {!empreendimentoId && (
                  <p className="mt-1 text-xs text-destructive">
                    Não achei este empreendimento no cadastro. Selecione acima: sem ele, a taxa de obra não é calculada.
                  </p>
                )}
                {semCronograma && (
                  <p className="mt-1 text-xs text-destructive">
                    Este empreendimento não tem evolução de obra cadastrada, então a taxa de obra sai zerada.
                  </p>
                )}
                {primeiraPrestacao <= 0 && empreendimentoId && (
                  <p className="mt-1 text-xs text-[#74849c]">Informe a primeira prestação do financiamento para calcular a taxa de obra.</p>
                )}
              </div>
              <Button variant="outline" size="sm" onClick={escolherNoMapa} className="gap-2">
                <MapIcon className="h-4 w-4" /> Trocar unidade
              </Button>
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
            <Card>
              <CardContent className="space-y-4 p-5">
                <Campo rotulo="Renda familiar" dica="Define o teto mensal de comprometimento.">
                  <CurrencyInput value={renda} onChange={setRenda} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Financiamento (carta de aprovação)">
                  <CurrencyInput value={financiamento} onChange={setFinanciamento} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Primeira prestação do financiamento" dica="Base da taxa de obra e da prestação após a obra.">
                  <CurrencyInput value={primeiraPrestacao} onChange={setPrimeiraPrestacao} maxDigits={MAX_DIGITOS} />
                </Campo>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  <Campo rotulo="Subsídio">
                    <CurrencyInput value={subsidio} onChange={setSubsidio} maxDigits={MAX_DIGITOS} />
                  </Campo>
                  <Campo rotulo="FGTS">
                    <CurrencyInput value={fgts} onChange={setFgts} maxDigits={MAX_DIGITOS} />
                  </Campo>
                </div>
                <Campo rotulo="Ato">
                  <CurrencyInput value={ato} onChange={setAto} maxDigits={MAX_DIGITOS} />
                </Campo>
                <div className="flex items-center justify-between gap-3 pt-1">
                  <Label htmlFor="rapida-avalista" className="text-sm text-[#33496e]">Com fiador (teto de 35%)</Label>
                  <Switch id="rapida-avalista" checked={comAvalista} onCheckedChange={setComAvalista} />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="rapida-doc" className="text-sm text-[#33496e]">Incluir documentação (5% da avaliação)</Label>
                  <Switch id="rapida-doc" checked={comDocumentacao} onCheckedChange={setComDocumentacao} />
                </div>

                <div className="border-t border-[#eef2f8] pt-2">
                  {r.documentacao > 0 && <Linha rotulo="Documentação" valor={formatCurrency(r.documentacao)} />}
                  <Linha rotulo="Total a pagar na entrada" valor={formatCurrency(r.totalAPagar)} />
                  <Linha rotulo="Ato" valor={formatCurrency(r.atoEfetivo)} />
                  <Linha rotulo="Pró-soluto a parcelar" valor={formatCurrency(r.proSoluto)} destaque />
                </div>
                {can('simulacoes.criar_livre') && (
                  <Button
                    variant="outline"
                    className="w-full gap-2"
                    onClick={() =>
                      navigate('/dashboard/nova-simulacao', {
                        state: { resetKey: Date.now(), loadSimulation: { _fromMapa: true, property: unidadeDoMapa } },
                      })
                    }
                  >
                    Fazer a simulação completa <ArrowRight className="h-4 w-4" />
                  </Button>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.08em] text-[#7d90b0]">Fluxo de pagamento</h2>
                {unidadeDoMapa.sale_value > 0 && dados ? (
                  <FluxoRapido
                    key={`${unidadeDoMapa.bloco}-${unidadeDoMapa.unit}`}
                    property={dados.property}
                    approvalLetter={dados.approvalLetter}
                    simulationParams={dados.simulationParams}
                    renda={renda}
                  />
                ) : (
                  <p className="py-8 text-center text-sm text-[#74849c]">Escolha uma unidade com valor de venda para ver o fluxo.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
