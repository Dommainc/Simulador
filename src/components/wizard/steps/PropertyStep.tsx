import { useEffect, useMemo } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { CurrencyInput } from '@/components/ui/currency-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Building, MapPin, Home, AlertTriangle, Lock } from 'lucide-react';
import { formatCurrency } from '@/lib/calculations';
import { useEmpreendimentoData } from '@/hooks/useEmpreendimentoData';
import { useEmpreendimentos, useMapaDisponibilidade, useUnidadeValores } from '@/hooks/useMapaDisponibilidade';
import { idsCvDaUnidade } from '@/lib/reservaCvUnidade';

const MAX_PROPERTY_VALUE = 500000;

const normalizaNome = (s: string | null | undefined) => (s ?? '').trim().toLowerCase();
const ordenaNatural = (lista: string[]) =>
  [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));

export function PropertyStep() {
  const { state, dispatch } = useProposal();
  const { property } = state.proposal;
  const { empreendimentos } = useEmpreendimentoData();

  // Blocos e unidades reais do mapa de disponibilidade (CV CRM), pelo mesmo nome do empreendimento.
  const { data: mapasEmpreendimento = [] } = useEmpreendimentos();
  const idMapa = useMemo(() => {
    const alvo = normalizaNome(property.empreendimento_name);
    if (!alvo) return null;
    return mapasEmpreendimento.find((m) => normalizaNome(m.nome) === alvo)?.id_empreendimento ?? null;
  }, [mapasEmpreendimento, property.empreendimento_name]);
  const { data: mapa, isLoading: carregandoMapa, isError: erroNoMapa } = useMapaDisponibilidade(idMapa);
  // Preço cadastrado em cada unidade no mapa de disponibilidade.
  const { data: valores, isLoading: carregandoValores } = useUnidadeValores(idMapa);
  // Só aparecem para escolha as unidades disponíveis; blocos sem nenhuma disponível somem da lista.
  const blocos = useMemo(() => ordenaNatural(
    (mapa?.blocos ?? [])
      .filter((b) => b.unidades.some((u) => u.status === 'disponivel'))
      .map((b) => b.bloco),
  ), [mapa]);
  const unidadesDoBloco = useMemo(
    () => ordenaNatural((mapa?.blocos ?? [])
      .filter((b) => b.bloco === property.block)
      .flatMap((b) => b.unidades.filter((u) => u.status === 'disponivel').map((u) => u.unidade))),
    [mapa, property.block],
  );
  // Bloco e unidade só saem da lista do mapa (CV CRM): nunca digitados à mão.
  const usaSelectDoMapa = blocos.length > 0;
  const avisoDoMapa = !property.empreendimento_name
    ? 'Escolha o empreendimento primeiro.'
    : carregandoMapa
      ? 'Carregando o mapa de disponibilidade...'
      : erroNoMapa
        ? 'Não foi possível carregar o mapa de disponibilidade do CV. Tente de novo em instantes.'
        : !idMapa
          ? 'Este empreendimento não está no mapa de disponibilidade do CV.'
          : !usaSelectDoMapa
            ? 'Não há unidades disponíveis no mapa deste empreendimento.'
            : null;

  const updateField = (field: string, value: any) => {
    // Clamp property values
    if ((field === 'sale_value' || field === 'appraisal_value') && typeof value === 'number' && value > MAX_PROPERTY_VALUE) {
      value = MAX_PROPERTY_VALUE;
    }
    dispatch({
      type: 'UPDATE_PROPERTY',
      payload: {
        ...property,
        [field]: value,
      },
    });
  };

  const handleEmpreendimentoChange = (empreendimentoId: string) => {
    const selected = empreendimentos.find((e) => e.id === empreendimentoId);
    if (selected) {
      updateField('empreendimento_id', empreendimentoId);
      // Outro empreendimento: os ids do CV da unidade anterior deixam de valer.
      const trocou = selected.id !== property.empreendimento_id;
      // Bloco e unidade eram do empreendimento anterior: o corretor escolhe de novo na lista do novo.
      // Só limpa quando já havia um empreendimento, para não apagar o bloco vindo do mapa.
      const limpaBlocoUnidade = trocou && !!property.empreendimento_id;
      dispatch({
        type: 'UPDATE_PROPERTY',
        payload: {
          ...property,
          empreendimento_id: empreendimentoId,
          empreendimento_name: selected.name,
          ...(trocou ? { cv_idempreendimento: undefined, cv_idunidade: undefined } : {}),
          ...(limpaBlocoUnidade ? { block: '', unit: '', sale_value: 0 } : {}),
        },
      });
      dispatch({
        type: 'UPDATE_SIMULATION_PARAMS',
        payload: {
          ...state.proposal.simulation_params,
          construction_months: selected.constructionMonths,
        },
      });
    }
  };

  const fromMapa = (property as any)?._fromMapa === true;

  // Do mapa chega apenas o NOME do empreendimento: o mapa opera com o id do CVCRM
  // (empreendimentos_mapa.id_empreendimento), que pertence a outro espaço de ids e
  // não serve para o seletor abaixo. Resolvendo pelo nome gravamos o
  // empreendimento_id e, junto com ele, o cronograma de obra (construction_months)
  // que alimenta o cálculo do fluxo de pagamento.
  useEffect(() => {
    if (!fromMapa) return;
    if (property.empreendimento_id) return;
    if (!property.empreendimento_name || empreendimentos.length === 0) return;

    const alvo = property.empreendimento_name.trim().toLowerCase();
    const encontrado = empreendimentos.find((e) => e.name.trim().toLowerCase() === alvo);
    if (encontrado) handleEmpreendimentoChange(encontrado.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromMapa, property.empreendimento_id, property.empreendimento_name, empreendimentos]);

  // Só trava o seletor quando o empreendimento foi de fato resolvido. Se o nome não
  // casar com a lista, mantém liberado para o corretor escolher — travar vazio
  // impediria de avançar, já que o empreendimento é obrigatório.
  const lockEmpreendimento = fromMapa && !!property.empreendimento_id;

  const saleWarning = property.sale_value > MAX_PROPERTY_VALUE;
  const appraisalWarning = (property.appraisal_value || 0) > MAX_PROPERTY_VALUE;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">Dados do Imóvel</h2>
        <p className="text-muted-foreground mt-1">
          Informe as características e valores do imóvel
        </p>
      </div>

      {/* Summary */}
      {property.sale_value > 0 && (
        <Card className="bg-primary/5 border-primary/20">
          <CardContent className="flex items-center justify-between py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                <Home className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Valor de Venda</p>
                <p className="font-semibold text-xl">{formatCurrency(property.sale_value)}</p>
              </div>
            </div>
            {property.appraisal_value && property.appraisal_value !== property.sale_value && (
              <div className="text-right">
                <p className="text-sm text-muted-foreground">Avaliação</p>
                <p className="font-semibold">{formatCurrency(property.appraisal_value)}</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Empreendimento */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building className="h-5 w-5 text-primary" />
              Empreendimento
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="empreendimento" className="flex items-center gap-1">
                Selecione o Empreendimento <span className="text-destructive">*</span>
                {lockEmpreendimento && <Lock className="h-3 w-3 text-muted-foreground ml-1" />}
              </Label>
              <Select
                value={property.empreendimento_id || ''}
                onValueChange={handleEmpreendimentoChange}
                disabled={lockEmpreendimento}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione um empreendimento" />
                </SelectTrigger>
                <SelectContent>
                  {empreendimentos.map((emp) => (
                    <SelectItem key={emp.id} value={emp.id}>
                      {emp.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {lockEmpreendimento ? (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  Empreendimento travado — selecionado pelo mapa de disponibilidade.
                </p>
              ) : fromMapa && property.empreendimento_name ? (
                <p className="text-xs text-amber-600 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  "{property.empreendimento_name}" não foi encontrado no cadastro de
                  empreendimentos. Selecione o correspondente para continuar.
                </p>
              ) : null}
            </div>
          </CardContent>
        </Card>

        {/* Endereço */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <MapPin className="h-5 w-5 text-primary" />
              Localização
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="block" className="flex items-center gap-1">
                  Bloco / Torre <span className="text-destructive">*</span>
                  {fromMapa && <Lock className="h-3 w-3 text-muted-foreground ml-1" />}
                </Label>
                {!fromMapa ? (
                  <Select
                    value={property.block || ''}
                    disabled={!property.empreendimento_name || !usaSelectDoMapa}
                    onValueChange={(v) => dispatch({
                      type: 'UPDATE_PROPERTY',
                      payload: {
                        ...property, block: v, unit: '', cv_idunidade: undefined, cv_idempreendimento: undefined,
                        // O preço era da unidade anterior.
                        ...(property.unit ? { sale_value: 0 } : {}),
                      },
                    })}
                  >
                    <SelectTrigger id="block" aria-label="Bloco / Torre">
                      <SelectValue placeholder="Selecione o bloco" />
                    </SelectTrigger>
                    <SelectContent>
                      {property.block && !blocos.includes(property.block) && (
                        <SelectItem value={property.block}>{property.block}</SelectItem>
                      )}
                      {blocos.map((b) => (
                        <SelectItem key={b} value={b}>{b}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="block"
                    value={property.block || ''}
                    placeholder="Ex: Bloco A"
                    readOnly
                    className="bg-muted text-muted-foreground cursor-not-allowed"
                  />
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="unit" className="flex items-center gap-1">
                  Unidade / Apartamento <span className="text-destructive">*</span>
                  {fromMapa && <Lock className="h-3 w-3 text-muted-foreground ml-1" />}
                </Label>
                {!fromMapa ? (
                  <Select
                    value={property.unit || ''}
                    disabled={!usaSelectDoMapa || !property.block || carregandoValores}
                    onValueChange={(v) => {
                      // Guarda os ids da unidade no CV junto com o número: a reserva usa o id, não o nome.
                      const ids = idsCvDaUnidade(mapa, idMapa, property.block, v);
                      const cadastrado = valores?.[`${property.block}::${v}`];
                      dispatch({
                        type: 'UPDATE_PROPERTY',
                        payload: {
                          ...property,
                          unit: v,
                          cv_idempreendimento: ids?.cv_idempreendimento,
                          cv_idunidade: ids?.cv_idunidade,
                          // O valor de venda vem do mapa; a avaliação só se ainda estiver vazia.
                          ...(valores ? { sale_value: cadastrado?.valor_venda ?? 0 } : {}),
                          appraisal_value: property.appraisal_value || cadastrado?.valor_avaliacao || 0,
                        },
                      });
                    }}
                  >
                    <SelectTrigger id="unit" aria-label="Unidade / Apartamento">
                      <SelectValue placeholder={property.block ? 'Selecione a unidade' : 'Escolha o bloco primeiro'} />
                    </SelectTrigger>
                    <SelectContent>
                      {property.unit && !unidadesDoBloco.includes(property.unit) && (
                        <SelectItem value={property.unit}>{property.unit}</SelectItem>
                      )}
                      {unidadesDoBloco.map((u) => (
                        <SelectItem key={u} value={u}>{u}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id="unit"
                    value={property.unit || ''}
                    placeholder="Ex: 101"
                    readOnly
                    className="bg-muted text-muted-foreground cursor-not-allowed"
                  />
                )}
              </div>
            </div>
            {fromMapa ? (
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Lock className="h-3 w-3" />
                Bloco e unidade travados — selecionados pelo mapa de disponibilidade.
              </p>
            ) : avisoDoMapa ? (
              <p className="text-xs text-amber-600 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" />
                {avisoDoMapa} Bloco e unidade só podem ser escolhidos da lista do mapa.
              </p>
            ) : null}
          </CardContent>
        </Card>

        {/* Valores */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Valor de Venda <span className="text-destructive">*</span></CardTitle>
          </CardHeader>
          <CardContent>
            <CurrencyInput
              value={property.sale_value}
              maxDigits={8}
              onChange={(val) => updateField('sale_value', val)}
            />
            <p className="text-xs text-muted-foreground mt-2">
              Valor total do imóvel conforme tabela de vendas
            </p>
            {saleWarning && (
              <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                <AlertTriangle className="h-3 w-3" />
                O valor máximo permitido é {formatCurrency(MAX_PROPERTY_VALUE)}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Valor de Avaliação <span className="text-destructive">*</span>
              {fromMapa && <Lock className="h-3.5 w-3.5 text-muted-foreground" />}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <CurrencyInput
              value={property.appraisal_value || 0}
              maxDigits={8}
              onChange={(val) => !fromMapa && updateField('appraisal_value', val)}
              disabled={fromMapa}
            />
            {fromMapa ? (
              <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                <Lock className="h-3 w-3" /> Valor travado — definido pelo mapa de disponibilidade.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground mt-2">
                Valor de avaliação do banco (se diferente do valor de venda)
              </p>
            )}
            {appraisalWarning && (
              <p className="text-xs text-destructive flex items-center gap-1 mt-1">
                <AlertTriangle className="h-3 w-3" />
                O valor máximo permitido é {formatCurrency(MAX_PROPERTY_VALUE)}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
