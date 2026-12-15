import { tipoDaSimulacao, validarAtoDireta, validarEscolhaTipo, type PendenciaVenda } from '@/lib/tiposDeVenda';

/** O que o envio para aprovação lê da simulação (o mesmo formato gravado em dados_completos). */
export interface DadosDoEnvio {
  clients?: any[];
  property?: any;
  intermediary?: any;
  approval_letter?: any;
  simulation_params?: any;
  precadastro_id?: string | number | null;
}

const vazio = (v: unknown) => v == null || String(v).trim() === '';
const positivo = (v: unknown) => Number(v) > 0;

/** Campos obrigatórios que ainda faltam, na ordem do assistente. Venda Direta não tem Carta de Aprovação. */
export function camposFaltando(dados: DadosDoEnvio): string[] {
  const faltam: string[] = [];
  const params = dados.simulation_params ?? {};
  const direta = tipoDaSimulacao(params) === 'direta';

  const clientes = dados.clients ?? [];
  if (clientes.length === 0) faltam.push('Cliente');
  clientes.forEach((c, i) => {
    const falta: string[] = [];
    if (vazio(c.full_name)) falta.push('Nome');
    if (vazio(c.cpf)) falta.push('CPF');
    if (vazio(c.rg)) falta.push('RG');
    if (vazio(c.birth_date)) falta.push('Data de nascimento');
    if (vazio(c.estado_civil)) falta.push('Estado civil');
    if (vazio(c.cep)) falta.push('CEP');
    if (vazio(c.phone)) falta.push('Telefone');
    if (vazio(c.email)) falta.push('E-mail');
    if (vazio(c.address)) falta.push('Endereço');
    if (vazio(c.bairro)) falta.push('Bairro');
    if (!positivo(c.monthly_income)) falta.push('Renda');
    if (!c.isMainProponent && clientes.length > 1 && vazio(c.vinculo)) falta.push('Vínculo');
    if (falta.length > 0) faltam.push(clientes.length > 1 ? `Cliente ${i + 1}: ${falta.join(', ')}` : falta.join(', '));
  });

  const inter = dados.intermediary ?? {};
  if (vazio(inter.imobiliaria_name)) faltam.push('Imobiliária');
  if (vazio(inter.corretor_name)) faltam.push('Corretor');
  if (vazio(inter.manager_name)) faltam.push('Gerente');
  if (vazio(inter.cca_company_id) && vazio(inter.cca_company_name)) faltam.push('CCA responsável');

  const imovel = dados.property ?? {};
  if (vazio(imovel.empreendimento_id) && vazio(imovel.empreendimento_name)) faltam.push('Empreendimento');
  if (vazio(imovel.block)) faltam.push('Bloco / torre');
  if (vazio(imovel.unit)) faltam.push('Unidade');
  if (!positivo(imovel.sale_value)) faltam.push('Valor de venda');
  if (!positivo(imovel.appraisal_value)) faltam.push('Valor de avaliação');

  if (!direta) {
    const carta = dados.approval_letter ?? {};
    if (!positivo(carta.financed_value)) faltam.push('Valor financiado');
    if (!positivo(carta.first_installment)) faltam.push('Primeira prestação');
    if (vazio(carta.approval_observation)) faltam.push('Observação da aprovação');
  }

  if (vazio(params.payment_day)) faltam.push('Data de vencimento da parcela');
  if (!direta) {
    if (vazio(params.modalidade)) faltam.push('Modalidade de venda');
    if (params.has_guarantor) {
      if (vazio(params.guarantor_name)) faltam.push('Nome do fiador');
      if (vazio(params.guarantor_email)) faltam.push('E-mail do fiador');
    }
  }
  return faltam;
}

/**
 * O motivo que impede enviar a simulação para aprovação, ou null se pode enviar.
 * Mostra um motivo só, o primeiro que falha. Venda Futura não exige pré-cadastro.
 */
export function motivoQueImpedeEnvio(dados: DadosDoEnvio | null | undefined): string | null {
  if (!dados) return 'Esta simulação ainda não tem dados. Salve a simulação antes de enviar.';
  const params = dados.simulation_params ?? {};
  const tipo = tipoDaSimulacao(params);

  if (tipo !== 'futura' && vazio(dados.precadastro_id)) return 'Vincule um pré-cadastro para continuar.';

  const pendencias = validarEscolhaTipo(tipo, (params.pendencias_venda ?? []) as PendenciaVenda[]);
  if (pendencias) return pendencias;

  const ato = Number(params.entry_ato) || 0;
  const atoInvalido = tipo === 'direta'
    ? validarAtoDireta(ato, Number(dados.property?.sale_value) || 0, Number(params.discount) || 0)
    : ato < 1000 ? 'O valor mínimo de Ato permitido é R$ 1.000,00.' : null;
  if (atoInvalido) return atoInvalido;

  const faltam = camposFaltando(dados);
  if (faltam.length > 0) return `Preencha todos os campos da simulação: ${faltam.join('; ')}.`;
  return null;
}

/** Traduz o erro do banco ao enviar: a trava do banco usa o mesmo texto do pré-cadastro. */
export function mensagemDoErroDeEnvio(erro: unknown): string {
  const texto = String((erro as { message?: unknown })?.message ?? '');
  if (/pré-cadastro/i.test(texto)) return 'Vincule um pré-cadastro para continuar.';
  return 'Não foi possível enviar para aprovação. Confira a simulação e tente novamente.';
}
