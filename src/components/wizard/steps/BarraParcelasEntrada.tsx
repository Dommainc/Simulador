import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CurrencyInput } from '@/components/ui/currency-input';
import { AlertTriangle, ListPlus, Plus, Eraser } from 'lucide-react';
import { formatCurrency } from '@/lib/calculations';
import {
  conflitosDaSerie,
  parcelasAposLancamento,
  parcelasAposSerie,
  parcelasDisponiveis,
  mesDentroDoPrazo,
  resumoEntrada,
  serieCabeNoLimite,
  MES_MAXIMO_FLUXO,
  type ParametrosSerie,
} from '@/lib/parcelasEntrada';
import type { ManualFlowRow } from '@/hooks/useManualFlowEditor';

interface Props {
  fluxo: ManualFlowRow[];
  proSolutoTotal: number;
  /** Máximo de parcelas de entrada deste empreendimento. */
  limiteParcelas: number;
  onCriarSerie: (params: ParametrosSerie) => void;
  onLancarParcela: (mes: number, valor: number) => void;
  onLimparTodas: () => void;
}

/**
 * Barra de lançamento das parcelas de entrada.
 *
 * Existe porque a parcela de entrada deixou de ser um campo que o corretor
 * encontra na tabela e passou a ser algo que ele cria. A tabela esconde linhas
 * vazias, então sem estes botões os meses sem taxa de obra ficam inalcançáveis.
 */
export function BarraParcelasEntrada({
  fluxo,
  proSolutoTotal,
  limiteParcelas,
  onCriarSerie,
  onLancarParcela,
  onLimparTodas,
}: Props) {
  const [serieAberta, setSerieAberta] = useState(false);
  const [avulsaAberta, setAvulsaAberta] = useState(false);

  const [valorSerie, setValorSerie] = useState(0);
  const [mesInicial, setMesInicial] = useState(1);
  const [quantidade, setQuantidade] = useState(1);

  const [mesAvulso, setMesAvulso] = useState(1);
  const [valorAvulso, setValorAvulso] = useState(0);

  const resumo = useMemo(
    () => resumoEntrada(fluxo, proSolutoTotal),
    [fluxo, proSolutoTotal]
  );

  // O fluxo é estendido quando a parcela cai além do seu fim, então o único teto de
  // mês é o prazo máximo; a quantidade de parcelas é regida só pelo limite.
  const ultimoMesDisponivel = MES_MAXIMO_FLUXO;

  /**
   * A entrada começa no mês 1: 30 dias após a simulação.
   *
   * A taxa de obra começa no mês 2 (60 dias), então a entrada sempre a antecede.
   * Antes isto era derivado do primeiro mês com taxa de obra — coincide no caso
   * comum, mas divergia quando a obra ainda não tinha andamento e a primeira
   * taxa caía lá na frente, levando a entrada junto.
   */
  const mesSugeridoParaEntrada = 1;

  /** Primeiro mês com taxa de obra: a entrada precisa vir antes dele. */
  const primeiroMesComTaxaDeObra = useMemo(() => {
    const meses = fluxo
      .filter((r) => (r.manualConstructionFee ?? r.constructionFee ?? 0) > 0)
      .map((r) => r.month);
    return meses.length > 0 ? Math.min(...meses) : null;
  }, [fluxo]);

  const abrirSerie = () => {
    setMesInicial(mesSugeridoParaEntrada);
    setSerieAberta(true);
  };

  const abrirAvulsa = () => {
    setMesAvulso(mesSugeridoParaEntrada);
    setAvulsaAberta(true);
  };

  // Calculado sobre o fluxo atual, antes de aplicar — é o que permite avisar
  // quantos meses serão substituídos enquanto o corretor ainda pode desistir.
  const conflitos = useMemo(
    () => conflitosDaSerie(fluxo, { mesInicial, quantidade }),
    [fluxo, mesInicial, quantidade]
  );

  const foraDoHorizonte = Math.max(0, mesInicial + quantidade - 1 - ultimoMesDisponivel);

  // Limite de parcelas do empreendimento: a série e o lançamento avulso não podem
  // levar a simulação além dele.
  const disponiveis = parcelasDisponiveis(fluxo, limiteParcelas);
  const totalComSerie = parcelasAposSerie(fluxo, { valor: valorSerie, mesInicial, quantidade });
  const serieExcedeLimite = valorSerie > 0 && !serieCabeNoLimite(fluxo, { valor: valorSerie, mesInicial, quantidade }, limiteParcelas);
  const vagasParaSerie = disponiveis + conflitos.length;
  const totalComAvulsa = parcelasAposLancamento(fluxo, mesAvulso, valorAvulso);
  const avulsaForaDoPrazo = !mesDentroDoPrazo(mesAvulso, limiteParcelas);
  const avulsaExcedeLimite = valorAvulso > 0 && (totalComAvulsa > limiteParcelas || avulsaForaDoPrazo);
  const acimaDoLimite = resumo.quantidadeParcelas > limiteParcelas || (resumo.ultimoMes ?? 0) > limiteParcelas;
  const fimDaSerie = mesInicial + quantidade - 1;

  const serieValida = valorSerie > 0 && quantidade >= 1 && mesInicial >= 1 && !serieExcedeLimite && foraDoHorizonte === 0;

  const confirmarSerie = () => {
    if (!serieValida) return;
    onCriarSerie({ valor: valorSerie, mesInicial, quantidade });
    setSerieAberta(false);
  };

  const confirmarAvulsa = () => {
    if (valorAvulso <= 0 || mesAvulso < 1 || avulsaExcedeLimite) return;
    onLancarParcela(mesAvulso, valorAvulso);
    setAvulsaAberta(false);
    setValorAvulso(0);
  };

  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" className="gap-2" onClick={abrirSerie}>
            <ListPlus className="h-4 w-4" />
            Criar série de parcelas
          </Button>
          <Button size="sm" variant="outline" className="gap-2" onClick={abrirAvulsa}>
            <Plus className="h-4 w-4" />
            Adicionar parcela
          </Button>
          {resumo.quantidadeParcelas > 0 && (
            <Button
              size="sm"
              variant="ghost"
              className="gap-2 text-muted-foreground hover:text-destructive"
              onClick={() => {
                if (confirm(`Limpar as ${resumo.quantidadeParcelas} parcelas de entrada lançadas?`)) {
                  onLimparTodas();
                }
              }}
            >
              <Eraser className="h-4 w-4" />
              Limpar todas
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span className="text-muted-foreground">
            {resumo.quantidadeParcelas} de {limiteParcelas} parcela(s)
            {resumo.ultimoMes !== null && <> · última no mês {resumo.ultimoMes}</>}
            {disponiveis === 0 && <> · limite atingido</>}
          </span>
          <span className="font-mono">{formatCurrency(resumo.totalLancado)}</span>
          {resumo.fechou ? (
            <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">
              Pró-soluto fechado
            </Badge>
          ) : (
            <Badge variant="outline" className="text-amber-700 border-amber-300">
              {resumo.saldo > 0 ? 'Falta ' : 'Excede '}
              {formatCurrency(Math.abs(resumo.saldo))}
            </Badge>
          )}
        </div>
      </div>

      {/* A entrada precisa anteceder a primeira taxa de obra. Só avisa depois que
          existe algum lançamento — antes disso o fluxo está vazio por natureza,
          e o aviso seria ruído em toda simulação nova. */}
      {resumo.quantidadeParcelas > 0
        && primeiroMesComTaxaDeObra !== null
        && resumo.primeiroMes !== null
        && resumo.primeiroMes >= primeiroMesComTaxaDeObra && (
        <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
          <span>
            A primeira parcela de entrada está no mês {resumo.primeiroMes}, mas a taxa de obra
            já começa no mês {primeiroMesComTaxaDeObra}. A entrada deve começar antes —
            no mês {mesSugeridoParaEntrada}, 30 dias após a simulação.
          </span>
        </div>
      )}

      {/* Mais parcelas do que o limite atual: só acontece se o limite foi reduzido
          depois de lançar. As existentes ficam; só as novas são bloqueadas. */}
      {acimaDoLimite && (
        <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">
          <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
          <span>
            Esta simulação tem {resumo.quantidadeParcelas} parcelas, com a última no mês {resumo.ultimoMes}, acima do
            limite de {limiteParcelas} deste empreendimento (entrada até o mês {limiteParcelas}). As existentes foram
            mantidas; não é possível criar novas fora do limite.
          </span>
        </div>
      )}

      {/* Série */}
      <Dialog open={serieAberta} onOpenChange={setSerieAberta}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar série de parcelas</DialogTitle>
            <DialogDescription>
              Gera parcelas de mesmo valor em meses consecutivos. Para valores diferentes,
              crie uma série para cada faixa.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Valor de cada parcela</Label>
              <CurrencyInput value={valorSerie} onChange={setValorSerie} maxDigits={8} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>Mês inicial</Label>
                <Input
                  type="number"
                  min={1}
                  max={ultimoMesDisponivel}
                  value={mesInicial}
                  onChange={(e) => setMesInicial(Math.max(1, parseInt(e.target.value) || 1))}
                />
                {mesInicial === mesSugeridoParaEntrada && (
                  <p className="text-[11px] text-muted-foreground">
                    Mês {mesSugeridoParaEntrada}: um mês antes do início da taxa de obra.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label>Quantidade de parcelas</Label>
                <Input
                  type="number"
                  min={1}
                  max={limiteParcelas}
                  value={quantidade}
                  onChange={(e) => setQuantidade(Math.min(limiteParcelas, Math.max(1, parseInt(e.target.value) || 1)))}
                />
              </div>
            </div>

            {valorSerie > 0 && quantidade >= 1 && (
              <p className="text-sm text-muted-foreground">
                Total da série: <strong className="font-mono">{formatCurrency(valorSerie * quantidade)}</strong>
                {' '}· meses {mesInicial} a {mesInicial + quantidade - 1}
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              Limite do empreendimento: {limiteParcelas} parcelas (entrada até o mês {limiteParcelas}) · vagas para esta série: {vagasParaSerie}
            </p>

            {conflitos.length > 0 && (
              <div className="flex items-start gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded p-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
                <span>
                  {conflitos.length} mês(es) já têm parcela e serão substituídos
                  (mês {conflitos.slice(0, 6).join(', ')}{conflitos.length > 6 ? '…' : ''}).
                </span>
              </div>
            )}

            {serieExcedeLimite && (
              <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded p-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
                <span>
                  {fimDaSerie > limiteParcelas
                    ? `A série iria até o mês ${fimDaSerie}, mas a entrada deste empreendimento vai até o mês ${limiteParcelas} (limite de ${limiteParcelas} parcelas). Reduza a quantidade ou antecipe o mês inicial.`
                    : quantidade > vagasParaSerie
                    ? `A série tem ${quantidade} parcelas, mas restam ${vagasParaSerie} vaga(s) no limite de ${limiteParcelas} deste empreendimento. Reduza a quantidade.`
                    : `A série levaria a simulação a ${totalComSerie} parcelas. O limite deste empreendimento é de ${limiteParcelas}.`}
                </span>
              </div>
            )}

            {foraDoHorizonte > 0 && (
              <div className="flex items-start gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded p-2">
                <AlertTriangle className="h-4 w-4 flex-shrink-0 mt-px" />
                <span>
                  {foraDoHorizonte} parcela(s) cairiam depois do mês {ultimoMesDisponivel},
                  o prazo máximo do fluxo, e não seriam criadas. Reduza a quantidade.
                </span>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSerieAberta(false)}>Cancelar</Button>
            <Button onClick={confirmarSerie} disabled={!serieValida}>
              {conflitos.length > 0 ? 'Substituir e criar' : 'Criar parcelas'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Avulsa */}
      <Dialog open={avulsaAberta} onOpenChange={setAvulsaAberta}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar parcela</DialogTitle>
            <DialogDescription>
              Para reforços pontuais. Se o mês já tiver parcela, o valor é substituído.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Mês (1 a {ultimoMesDisponivel})</Label>
              <Input
                type="number"
                min={1}
                max={ultimoMesDisponivel}
                value={mesAvulso}
                onChange={(e) => setMesAvulso(Math.max(1, parseInt(e.target.value) || 1))}
              />
            </div>
            <div className="space-y-2">
              <Label>Valor</Label>
              <CurrencyInput value={valorAvulso} onChange={setValorAvulso} maxDigits={8} />
            </div>
            {mesAvulso > ultimoMesDisponivel && (
              <p className="text-xs text-destructive">
                O prazo máximo do fluxo é o mês {ultimoMesDisponivel}.
              </p>
            )}
            {avulsaExcedeLimite && (
              <p className="text-xs text-destructive">
                {avulsaForaDoPrazo
                  ? `A entrada deste empreendimento vai até o mês ${limiteParcelas} (limite de ${limiteParcelas} parcelas).`
                  : `Esta parcela levaria a simulação a ${totalComAvulsa} parcelas. O limite deste empreendimento é de ${limiteParcelas}.`}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAvulsaAberta(false)}>Cancelar</Button>
            <Button
              onClick={confirmarAvulsa}
              disabled={valorAvulso <= 0 || mesAvulso > ultimoMesDisponivel || avulsaExcedeLimite}
            >
              Lançar parcela
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
