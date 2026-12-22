import { useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Download, Loader2, Map as MapIcon, Zap } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { CurrencyInput } from '@/components/ui/currency-input';
import { useAuth } from '@/contexts/AuthContext';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { formatCurrency } from '@/lib/calculations';
import { acharEmpreendimentoPorNome, calcularSimulacaoRapida, descontoValido, LIMITE_DESCONTO, montarDadosRapida, type UnidadeDoMapa } from '@/lib/simulacaoRapida';
import { baixarPdfSimulacaoRapida, type LinhaFluxoRapido } from '@/lib/pdfSimulacaoRapida';
import { useToast } from '@/hooks/use-toast';
import { FluxoRapido } from '@/components/simulacoes/FluxoRapido';

const MAX_DIGITOS = 8;

/** Campo com altura fixa para rótulo (2 linhas) e dica (2 linhas): os campos da mesma linha ficam alinhados. */
function Campo({ rotulo, dica, children }: { rotulo: string; dica?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col">
      <Label className="flex min-h-[2.5rem] items-end text-[13px] font-semibold leading-tight text-[#33496e]">{rotulo}</Label>
      <div className="mt-1.5">{children}</div>
      <p className="mt-1.5 min-h-[2rem] text-xs leading-4 text-[#74849c]">{dica ?? ''}</p>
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
  const [desconto, setDesconto] = useState(0);
  const fluxoRef = useRef<LinhaFluxoRapido[]>([]);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const { toast } = useToast();
  const [comAvalista, setComAvalista] = useState(false);
  const [comDocumentacao, setComDocumentacao] = useState(false);

  // Do mapa vem só o NOME do empreendimento; o id do cadastro (e com ele o cronograma de
  // obra e o limite de parcelas) é resolvido pelo nome, como no passo Imóvel da completa.
  // O empreendimento não se troca aqui: ele acompanha a unidade escolhida no mapa.
  const empreendimentoId = useMemo(
    () => acharEmpreendimentoPorNome(unidadeDoMapa?.empreendimento_name, empreendimentos)?.id,
    [unidadeDoMapa, empreendimentos],
  );

  const dados = useMemo(
    () =>
      unidadeDoMapa
        ? montarDadosRapida(
            { ...unidadeDoMapa, empreendimento_id: empreendimentoId },
            { financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao, primeiraPrestacao, desconto },
          )
        : null,
    [unidadeDoMapa, empreendimentoId, financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao, primeiraPrestacao, desconto],
  );

  const r = useMemo(
    () =>
      calcularSimulacaoRapida({
        valorImovel: unidadeDoMapa?.sale_value ?? 0,
        valorAvaliacao: unidadeDoMapa?.appraisal_value,
        renda, financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao, desconto,
      }),
    [unidadeDoMapa, renda, financiamento, subsidio, fgts, ato, comAvalista, comDocumentacao, desconto],
  );

  const baixarPdf = async () => {
    if (!unidadeDoMapa) return;
    setGerandoPdf(true);
    try {
      await baixarPdfSimulacaoRapida({
        empreendimento: unidadeDoMapa.empreendimento_name ?? '',
        bloco: unidadeDoMapa.bloco,
        unidade: unidadeDoMapa.unit,
        valorVenda: unidadeDoMapa.sale_value,
        desconto: r.desconto,
        valorFinal: r.valorFinal,
        financiamento, subsidio, fgts,
        documentacao: r.documentacao,
        ato: r.atoEfetivo,
        proSoluto: r.proSoluto,
        renda,
        tetoMensal: r.tetoMensal,
        fluxo: fluxoRef.current,
      });
    } catch {
      toast({ variant: 'destructive', title: 'Não foi possível gerar o PDF', description: 'Tente de novo em instantes.' });
    } finally {
      setGerandoPdf(false);
    }
  };

  const escolherNoMapa = () => navigate('/dashboard/mapa-disponibilidade', { state: { modo: 'rapida' } });

  return (
    <div className="mx-auto w-full max-w-7xl space-y-5 p-4 md:p-6">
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
                {primeiraPrestacao <= 0 && empreendimentoId && (
                  <p className="mt-1 text-xs text-[#74849c]">Informe a primeira prestação do financiamento para calcular a taxa de obra.</p>
                )}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <Card>
              <CardContent className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
                <Campo rotulo="Renda familiar" dica="Define o teto mensal de comprometimento.">
                  <CurrencyInput value={renda} onChange={setRenda} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Financiamento (carta de aprovação)">
                  <CurrencyInput value={financiamento} onChange={setFinanciamento} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Primeira prestação do financiamento" dica="Base da taxa de obra e da prestação após a obra.">
                  <CurrencyInput value={primeiraPrestacao} onChange={setPrimeiraPrestacao} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Subsídio">
                  <CurrencyInput value={subsidio} onChange={setSubsidio} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="FGTS">
                  <CurrencyInput value={fgts} onChange={setFgts} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Ato">
                  <CurrencyInput value={ato} onChange={setAto} maxDigits={MAX_DIGITOS} />
                </Campo>
                <Campo rotulo="Desconto" dica={`Até ${formatCurrency(LIMITE_DESCONTO)}, como na simulação completa.`}>
                  <CurrencyInput value={desconto} onChange={(v) => setDesconto(descontoValido(v))} maxDigits={MAX_DIGITOS} />
                </Campo>
                <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-[#eef2f8] pt-4 sm:col-span-2 xl:col-span-3">
                  <div className="flex items-center gap-2">
                    <Switch id="rapida-avalista" checked={comAvalista} onCheckedChange={setComAvalista} />
                    <Label htmlFor="rapida-avalista" className="text-sm text-[#33496e]">Com fiador (teto de 35%)</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch id="rapida-doc" checked={comDocumentacao} onCheckedChange={setComDocumentacao} />
                    <Label htmlFor="rapida-doc" className="text-sm text-[#33496e]">Incluir documentação (5% da avaliação)</Label>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="flex flex-col gap-4 p-5">
                <div className="border-b border-[#eef2f8] pb-2">
                  {r.desconto > 0 && <Linha rotulo="Desconto" valor={formatCurrency(r.desconto)} />}
                  {r.desconto > 0 && <Linha rotulo="Valor final" valor={formatCurrency(r.valorFinal)} />}
                  {r.documentacao > 0 && <Linha rotulo="Documentação" valor={formatCurrency(r.documentacao)} />}
                  <Linha rotulo="Total a pagar na entrada" valor={formatCurrency(r.totalAPagar)} />
                  <Linha rotulo="Ato" valor={formatCurrency(r.atoEfetivo)} />
                  <Linha rotulo="Pró-soluto a parcelar" valor={formatCurrency(r.proSoluto)} destaque />
                </div>
                <Button
                  className="w-full gap-2"
                  onClick={baixarPdf}
                  disabled={gerandoPdf || unidadeDoMapa.sale_value <= 0}
                >
                  {gerandoPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                  Baixar PDF
                </Button>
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
          </div>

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
                  onFluxo={(l) => { fluxoRef.current = l; }}
                />
              ) : (
                <p className="py-8 text-center text-sm text-[#74849c]">Escolha uma unidade com valor de venda para ver o fluxo.</p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
