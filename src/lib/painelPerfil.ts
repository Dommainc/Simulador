/**
 * Métricas dos painéis da tela Início, uma aba por perfil de acesso. Tudo é função pura
 * sobre as simulações que a tela já carregou, então cada pessoa vê só o que o seu acesso
 * permite (o banco decide quais simulações chegam: próprias, do time ou todas).
 */
import type { EscopoSimulacoes } from '@/lib/permissoes';

export interface RegistroPainel {
  id?: string;
  status: string;
  user_id: string;
  corretor_user_id: string | null;
  cliente_nome?: string | null;
  empreendimento: string | null;
  valor_venda: number | null;
  created_at: string;
  aprovado_em: string | null;
  /** Clientes e imóvel da simulação (vêm da lista de registros). */
  dados_completos?: {
    clients?: { cpf?: string; full_name?: string; isMainProponent?: boolean }[] | null;
    property?: { empreendimento_id?: string; block?: string; unit?: string; cv_idunidade?: string } | null;
  } | null;
}

export type ChaveAba = 'corretor' | 'gerente' | 'geral';

export interface AbaPainel {
  chave: ChaveAba;
  rotulo: string;
}

/** Uma aba por perfil, segundo o alcance de simulações que o acesso dá. */
export function abasDoPainel(escopo: EscopoSimulacoes): AbaPainel[] {
  if (escopo === 'todas') return [{ chave: 'geral', rotulo: 'Visão geral' }];
  if (escopo === 'time') return [{ chave: 'gerente', rotulo: 'Meu time' }];
  return [{ chave: 'corretor', rotulo: 'Meu painel' }];
}

const statusDe = (r: RegistroPainel) => r.status || 'rascunho';
const valorDe = (v: number | null) => Number(v) || 0;

const mesmoMes = (iso: string | null, agora: Date) => {
  if (!iso) return false;
  const d = new Date(iso);
  return !isNaN(d.getTime()) && d.getFullYear() === agora.getFullYear() && d.getMonth() === agora.getMonth();
};

const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export interface PontoMensal {
  chave: string;
  /** "nov" */
  rotulo: string;
  quantidade: number;
  valor: number;
  /** O mês em andamento. */
  atual: boolean;
}

const digitos = (s?: string | null) => (s ?? '').replace(/\D/g, '');

/** Cliente da simulação: o titular, pelo CPF (sem CPF, pelo nome). */
function chaveCliente(r: RegistroPainel): string {
  const clientes = r.dados_completos?.clients ?? [];
  const titular = clientes.find((c) => c.isMainProponent) ?? clientes[0];
  const cpf = digitos(titular?.cpf);
  if (cpf) return `cpf:${cpf}`;
  return `nome:${(titular?.full_name ?? r.cliente_nome ?? '').trim().toLowerCase()}`;
}

/** Unidade vendida. Null quando a simulação não diz qual é (não há como repetir a unidade). */
function chaveUnidade(r: RegistroPainel): string | null {
  const p = r.dados_completos?.property;
  if (p?.cv_idunidade) return `cv:${p.cv_idunidade}`;
  const bloco = (p?.block ?? '').trim().toLowerCase();
  const unidade = (p?.unit ?? '').trim().toLowerCase();
  if (!bloco && !unidade) return null;
  const empreendimento = (p?.empreendimento_id ?? r.empreendimento ?? '').trim().toLowerCase();
  return `${empreendimento}|${bloco}|${unidade}`;
}

/**
 * Um cliente não conta duas vezes a mesma unidade: entre as aprovadas, fica só a mais recente
 * de cada par cliente + unidade. Clientes diferentes, ou o mesmo cliente em unidades
 * diferentes, contam cada um.
 */
export function aprovadasSemRepetir(regs: RegistroPainel[]): RegistroPainel[] {
  const maisRecentes = [...regs].sort((a, b) => (b.aprovado_em ?? '').localeCompare(a.aprovado_em ?? ''));
  const vistos = new Set<string>();
  const contar: RegistroPainel[] = [];
  for (const r of maisRecentes) {
    const unidade = chaveUnidade(r);
    if (unidade === null) {
      contar.push(r);
      continue;
    }
    const par = `${chaveCliente(r)}#${unidade}`;
    if (vistos.has(par)) continue;
    vistos.add(par);
    contar.push(r);
  }
  return contar;
}

/** Aprovadas por mês (pela data de aprovação), os últimos `meses` meses até o atual. */
export function aprovadasPorMes(regs: RegistroPainel[], agora = new Date(), meses = 6): PontoMensal[] {
  const pontos: PontoMensal[] = [];
  // Regra única do painel: a repetição se decide sobre todo o histórico, para a soma dos meses
  // bater com o total da visão geral.
  const unicas = aprovadasSemRepetir(regs.filter((r) => statusDe(r) === 'aprovada'));
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(agora.getFullYear(), agora.getMonth() - i, 1);
    const doMes = unicas.filter((r) => mesmoMes(r.aprovado_em, d));
    pontos.push({
      chave: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      rotulo: MESES_CURTOS[d.getMonth()],
      quantidade: doMes.length,
      valor: doMes.reduce((s, r) => s + valorDe(r.valor_venda), 0),
      atual: i === 0,
    });
  }
  return pontos;
}

export interface Variacao {
  direcao: 'alta' | 'queda' | 'igual';
  /** Variação em %, arredondada; nula quando o mês anterior foi zero. */
  percentual: number | null;
}

/** Variação do mês atual contra o anterior. Sem base (anterior zero) não há percentual. */
export function variacao(atual: number, anterior: number): Variacao {
  if (atual === anterior) return { direcao: 'igual', percentual: anterior === 0 ? null : 0 };
  return {
    direcao: atual > anterior ? 'alta' : 'queda',
    percentual: anterior === 0 ? null : Math.round(((atual - anterior) / anterior) * 100),
  };
}

/** Mês atual contra o anterior, a partir da série mensal. */
export function variacaoDoMes(pontos: PontoMensal[], campo: 'quantidade' | 'valor'): Variacao {
  const n = pontos.length;
  return variacao(pontos[n - 1]?.[campo] ?? 0, pontos[n - 2]?.[campo] ?? 0);
}

export interface Funil {
  criadas: number;
  rascunhos: number;
  aguardando: number;
  /** Já enviadas para aprovação (aguardando, aprovadas e rejeitadas). */
  enviadas: number;
  aprovadas: number;
  rejeitadas: number;
  /** % de aprovadas entre as que já tiveram decisão; nulo enquanto não houve nenhuma. */
  taxaAprovacao: number | null;
}

export function funilDeSimulacoes(regs: RegistroPainel[]): Funil {
  const conta = (s: string) => regs.filter((r) => statusDe(r) === s).length;
  const rascunhos = conta('rascunho');
  const aguardando = conta('aguardando_aprovacao');
  const aprovadas = conta('aprovada');
  const rejeitadas = conta('rejeitada');
  const decididas = aprovadas + rejeitadas;
  return {
    criadas: regs.length,
    rascunhos,
    aguardando,
    enviadas: aguardando + aprovadas + rejeitadas,
    aprovadas,
    rejeitadas,
    taxaAprovacao: decididas > 0 ? Math.round((aprovadas / decididas) * 100) : null,
  };
}

function contarPor(regs: RegistroPainel[]): { nome: string; quantidade: number }[] {
  const mapa = new Map<string, number>();
  for (const r of regs) {
    if (!r.empreendimento) continue;
    mapa.set(r.empreendimento, (mapa.get(r.empreendimento) ?? 0) + 1);
  }
  return [...mapa.entries()]
    .map(([nome, quantidade]) => ({ nome, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome));
}

function aprovadasNoMes(regs: RegistroPainel[], agora: Date) {
  const unicas = aprovadasSemRepetir(regs.filter((r) => statusDe(r) === 'aprovada'));
  const doMes = unicas.filter((r) => mesmoMes(r.aprovado_em, agora));
  return { quantidade: doMes.length, valor: doMes.reduce((s, r) => s + valorDe(r.valor_venda), 0) };
}

export function painelCorretor(regs: RegistroPainel[], agora = new Date()) {
  const funil = funilDeSimulacoes(regs);
  const porMes = aprovadasPorMes(regs, agora);
  return {
    funil,
    pendencias: { rascunhos: funil.rascunhos, rejeitadas: funil.rejeitadas, aguardando: funil.aguardando },
    aprovadasNoMes: aprovadasNoMes(regs, agora),
    porMes,
    variacaoValor: variacaoDoMes(porMes, 'valor'),
    empreendimentos: contarPor(regs).slice(0, 5),
  };
}

export interface DesempenhoCorretor {
  id: string;
  nome: string;
  total: number;
  aguardando: number;
  aprovadas: number;
  rejeitadas: number;
  valorAprovado: number;
  taxaAprovacao: number | null;
}

export function painelGerente(regs: RegistroPainel[], nomes: Record<string, string>, agora = new Date()) {
  const porAutor = new Map<string, RegistroPainel[]>();
  for (const r of regs) porAutor.set(r.user_id, [...(porAutor.get(r.user_id) ?? []), r]);

  const porCorretor: DesempenhoCorretor[] = [...porAutor.entries()]
    .map(([id, lista]) => {
      const f = funilDeSimulacoes(lista);
      return {
        id,
        nome: nomes[id] || '—',
        total: f.criadas,
        aguardando: f.aguardando,
        aprovadas: f.aprovadas,
        rejeitadas: f.rejeitadas,
        valorAprovado: lista.filter((r) => statusDe(r) === 'aprovada').reduce((s, r) => s + valorDe(r.valor_venda), 0),
        taxaAprovacao: f.taxaAprovacao,
      };
    })
    .sort((a, b) => b.aprovadas - a.aprovadas || b.total - a.total);

  const funil = funilDeSimulacoes(regs);
  const porMes = aprovadasPorMes(regs, agora);
  return {
    funil,
    filaDeAprovacao: funil.aguardando,
    porCorretor,
    aprovadasNoMes: aprovadasNoMes(regs, agora),
    porMes,
    variacaoValor: variacaoDoMes(porMes, 'valor'),
  };
}

export interface PontoSafra {
  chave: string;
  rotulo: string;
  /** Valor de venda de todas as simulações criadas no mês. */
  simulado: number;
  /** Valor de venda das criadas no mês que já foram aprovadas. */
  aprovado: number;
  criadas: number;
  aprovadas: number;
  atual: boolean;
}

/** Safra mensal pela data de criação: quanto foi simulado e quanto disso já virou aprovação. */
export function safraPorMes(regs: RegistroPainel[], agora = new Date(), meses = 12): PontoSafra[] {
  const pontos: PontoSafra[] = Array.from({ length: meses }, (_, i) => {
    const d = new Date(agora.getFullYear(), agora.getMonth() - (meses - 1 - i), 1);
    return {
      chave: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      rotulo: MESES_CURTOS[d.getMonth()],
      simulado: 0,
      aprovado: 0,
      criadas: 0,
      aprovadas: 0,
      atual: i === meses - 1,
    };
  });
  const posicao = new Map(pontos.map((p, i) => [p.chave, i]));
  for (const r of regs) {
    const d = new Date(r.created_at);
    if (isNaN(d.getTime())) continue;
    const i = posicao.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    if (i === undefined) continue;
    const v = valorDe(r.valor_venda);
    pontos[i].simulado += v;
    pontos[i].criadas += 1;
    if (statusDe(r) === 'aprovada') {
      pontos[i].aprovado += v;
      pontos[i].aprovadas += 1;
    }
  }
  return pontos;
}

export interface LinhaEmpreendimento {
  nome: string;
  total: number;
  aguardando: number;
  aprovadas: number;
  rejeitadas: number;
  valorAprovado: number;
  valorAguardando: number;
  taxaAprovacao: number | null;
}

/** Uma linha por empreendimento, com o funil e os valores; maior valor aprovado primeiro. */
export function tabelaPorEmpreendimento(regs: RegistroPainel[]): LinhaEmpreendimento[] {
  const grupos = new Map<string, RegistroPainel[]>();
  for (const r of regs) {
    const nome = r.empreendimento || '—';
    grupos.set(nome, [...(grupos.get(nome) ?? []), r]);
  }
  return [...grupos.entries()]
    .map(([nome, lista]) => {
      const f = funilDeSimulacoes(lista);
      const soma = (s: string) => lista.filter((r) => statusDe(r) === s).reduce((t, r) => t + valorDe(r.valor_venda), 0);
      return {
        nome,
        total: f.criadas,
        aguardando: f.aguardando,
        aprovadas: f.aprovadas,
        rejeitadas: f.rejeitadas,
        valorAprovado: soma('aprovada'),
        valorAguardando: soma('aguardando_aprovacao'),
        taxaAprovacao: f.taxaAprovacao,
      };
    })
    .sort((a, b) => b.valorAprovado - a.valorAprovado || b.total - a.total || a.nome.localeCompare(b.nome));
}

export function painelVisaoGeral(regs: RegistroPainel[], agora = new Date()) {
  const porMes = aprovadasPorMes(regs, agora);
  // Mesma regra do card "Aprovado neste mês": um cliente não conta duas vezes a mesma unidade.
  const aprovadas = aprovadasSemRepetir(regs.filter((r) => statusDe(r) === 'aprovada'));
  const somaDe = (s: string) => {
    const lista = regs.filter((r) => statusDe(r) === s);
    return { quantidade: lista.length, valor: lista.reduce((t, r) => t + valorDe(r.valor_venda), 0) };
  };
  const mapa = new Map<string, { quantidade: number; valor: number }>();
  for (const r of aprovadas) {
    const nome = r.empreendimento || '—';
    const atual = mapa.get(nome) ?? { quantidade: 0, valor: 0 };
    mapa.set(nome, { quantidade: atual.quantidade + 1, valor: atual.valor + valorDe(r.valor_venda) });
  }
  return {
    funil: funilDeSimulacoes(regs),
    vgvAprovado: aprovadas.reduce((s, r) => s + valorDe(r.valor_venda), 0),
    aprovadasNoMes: aprovadasNoMes(regs, agora),
    porMes,
    variacaoValor: variacaoDoMes(porMes, 'valor'),
    porEmpreendimento: [...mapa.entries()]
      .map(([nome, v]) => ({ nome, ...v }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 6),
    cancelamentos: regs.filter((r) => statusDe(r) === 'cancelada').length,
    totalAprovadas: aprovadas.length,
    aguardando: somaDe('aguardando_aprovacao'),
    rascunhos: somaDe('rascunho'),
    rejeitadas: somaDe('rejeitada'),
    safra: safraPorMes(regs, agora),
    empreendimentos: tabelaPorEmpreendimento(regs),
  };
}
