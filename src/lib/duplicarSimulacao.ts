import type { Client } from '@/types/proposal';
import type { CVCRMResult } from '@/hooks/useCVCRMLookup';
import { tipoDaSimulacao } from '@/lib/tiposDeVenda';

/**
 * Cópia de uma simulação para abrir no simulador como simulação NOVA (sem id),
 * com os dados atualizados do pré-cadastro do CV CRM.
 *
 * O que o pré-cadastro traz (clientes, intermediário, carta de aprovação e valor
 * de avaliação) é atualizado — os mesmos campos que a busca da etapa Clientes
 * preenche. O que ele não traz (RG, endereço, CEP, bairro, profissão) é mantido
 * da original quando o CPF é o mesmo. Imóvel, condições e fluxo ficam como na
 * original; o simulador recalcula os totais com os valores novos.
 */

export interface CopiaDuplicada {
  dados: any;
  /** Campos que vieram do CV e ficam travados no simulador, como na busca manual. */
  camposTravados: string[];
}

const CAMPOS_CLIENTE_CV = ['full_name', 'cpf', 'phone', 'email', 'birth_date', 'estado_civil', 'monthly_income'] as const;
const ESTADOS_CIVIS = ['Solteiro', 'Casado', 'Viúvo', 'Divorciado', 'Separado'];

const soDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');

const preenchido = (v: unknown) => (typeof v === 'number' ? v > 0 : String(v ?? '').trim() !== '');

function estadoCivilValido(v: unknown): string {
  return ESTADOS_CIVIS.find((o) => o.toLowerCase() === String(v ?? '').toLowerCase()) ?? '';
}

/** Cliente do CV sobre o cliente da original de mesmo CPF: o CV vence onde trouxe dado. */
function juntarCliente(cv: Partial<Client>, original: Client | undefined, principal: boolean): Client {
  const base: Client = original
    ? { ...original }
    : { full_name: '', cpf: '', rg: '', address: '', bairro: '', cep: '', profissao: '', monthly_income: 0, estado_civil: '' };
  const junto: Client = { ...base };
  for (const campo of CAMPOS_CLIENTE_CV) {
    const valor = campo === 'estado_civil' ? estadoCivilValido(cv.estado_civil) : cv[campo];
    if (preenchido(valor)) (junto as any)[campo] = valor;
  }
  junto.isMainProponent = principal;
  if (principal) delete junto.vinculo;
  else junto.vinculo = (cv.vinculo as Client['vinculo']) || original?.vinculo || 'Segundo Proponente';
  return junto;
}

export function montarCopiaComPreCadastro(
  dadosOriginais: any,
  cv: CVCRMResult,
  precadastroId: string,
  ccaId?: string,
): CopiaDuplicada {
  const dados = structuredClone(dadosOriginais ?? {});
  const originais: Client[] = Array.isArray(dados.clients) ? dados.clients : [];
  const porCpf = (cpf: unknown) => {
    const d = soDigitos(cpf);
    return d ? originais.find((c) => soDigitos(c.cpf) === d) : undefined;
  };
  // Sem CPF no CV, o titular é o mesmo da original; com CPF diferente, é outra
  // pessoa e não herda RG nem endereço de ninguém.
  const principalOriginal = originais.find((c) => c.isMainProponent) ?? originais[0];
  const titularOriginal = soDigitos(cv.clientePrincipal.cpf) ? porCpf(cv.clientePrincipal.cpf) : principalOriginal;

  dados.clients = [
    juntarCliente(cv.clientePrincipal, titularOriginal, true),
    ...cv.associados.map((a) => juntarCliente(a, porCpf(a.cpf), false)),
  ];

  const inter = cv.intermediario;
  dados.intermediary = {
    ...(dados.intermediary ?? {}),
    ...(inter.imobiliaria_name ? { imobiliaria_name: inter.imobiliaria_name } : {}),
    ...(inter.corretor_name ? { corretor_name: inter.corretor_name } : {}),
    ...(inter.cca_company_name ? { cca_company_name: inter.cca_company_name, cca_company_id: ccaId ?? '' } : {}),
  };

  // Venda Direta não tem financiamento: o pré-cadastro não preenche a carta de aprovação.
  const direta = tipoDaSimulacao(dados.simulation_params) === 'direta';
  const fin = cv.financeiro;
  if (!direta) {
    dados.approval_letter = {
      ...(dados.approval_letter ?? {}),
      approved_value: fin.valor_aprovado,
      financed_value: fin.valor_aprovado,
      subsidy: fin.valor_subsidio,
      fgts: fin.valor_fgts,
      first_installment: fin.valor_prestacao,
    };
  }

  if (fin.valor_avaliacao > 0) {
    dados.property = { ...(dados.property ?? {}), appraisal_value: fin.valor_avaliacao };
  }

  dados.precadastro_id = precadastroId;
  dados._duplicada = true;

  const camposTravados = [
    'intermediary.imobiliaria_name', 'intermediary.corretor_name', 'intermediary.cca_company_id',
    ...(direta ? [] : ['approval.financed_value', 'approval.subsidy', 'approval.fgts', 'approval.first_installment']),
    ...dados.clients.flatMap((_: Client, i: number) => CAMPOS_CLIENTE_CV.map((f) => `clients.${i}.${f}`)),
  ];
  return { dados, camposTravados };
}

/** Cópia sem consultar o CV: os dados como estavam, guardando o número se foi informado. */
export function montarCopiaSemConsulta(dadosOriginais: any, precadastroId?: string): CopiaDuplicada {
  const dados = structuredClone(dadosOriginais ?? {});
  if (precadastroId?.trim()) dados.precadastro_id = precadastroId.trim();
  dados._duplicada = true;
  return { dados, camposTravados: [] };
}
