/**
 * Armazenamento local do módulo de comissões (só no `vite serve`): as mesmas tabelas das migrations
 * `supabase/migrations/20261201*_comissoes_*.sql`, guardadas em `.comissoes-local/*.json` (fora do git), com as
 * funções do banco (`emitir_os`, `cancelar_os`, `marcar_pdf_salvo`, `salvar_regra`) e as regras de acesso por tabela
 * no lugar do RLS. Nada aqui fala com o Supabase nem com APIs externas.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { randomUUID } from 'node:crypto';
import { aoReivindicar, aoTerminar, liberarTravado, podeTentarDeNovo, proximoDaFila, type ModoRobo, type PedidoSubstituicao, type ResultadoExecucao } from '../../src/lib/comissoes/sienge/filaSubstituicao';

export type Linha = Record<string, unknown>;
export type NivelComissoes = 'ler' | 'lancar' | 'enviar' | 'configurar';

/** O que a pessoa pode no módulo (resolvido pelo servidor a partir do token). */
export type Acesso = { userId: string; email: string; lancar: boolean; enviar: boolean; configurar: boolean };

export class ErroArmazem extends Error {
  constructor(public code: string, mensagem: string, public status = 400) {
    super(mensagem);
  }
}

type Filtro = { op: 'eq' | 'neq' | 'in' | 'like' | 'gte' | 'lte' | 'is'; coluna: string; valor: unknown };
export type PedidoConsulta = {
  tabela: string;
  acao: 'select' | 'insert' | 'upsert' | 'update' | 'delete';
  colunas?: string;
  filtros?: Filtro[];
  ordem?: { coluna: string; asc: boolean }[];
  limite?: number;
  faixa?: [number, number];
  linhas?: Linha[];
  valores?: Linha;
  onConflict?: string;
  unico?: 'single' | 'maybeSingle';
  retornar?: boolean;
};

/** Chave primária / restrição única usada no upsert de cada tabela. */
const CHAVES: Record<string, string[]> = {
  regras: ['id'],
  regra_papeis: ['id'],
  configuracoes: ['chave'],
  ajustes_beneficiario: ['documento', 'campo'],
  ordens_servico: ['id'],
  contador_os: ['ano'],
  beneficiarios: ['id'],
  beneficiarios_pix_historico: ['id'],
  sienge_empreendimentos: ['empreendimento_chave'],
  sienge_empresas: ['codigo'],
  sienge_centros_custo: ['codigo'],
  sienge_substituicoes: ['id'],
  aprovacoes: ['id'],
};

/** Tabelas que o navegador nunca escreve direto (só pelas funções). */
const SO_POR_FUNCAO = new Set(['ordens_servico', 'contador_os', 'beneficiarios_pix_historico', 'aprovacoes']);

/** Chaves de `configuracoes` que quem envia ao CV/Sienge grava (estado de envio e pagamento). */
const CHAVES_DE_ENVIO = /^(sienge_titulo_|sienge_os_|sienge_anexo_|sienge_lote_|comissoes_pagamento_)/;

const agora = () => new Date().toISOString();

/** comissoes_regras → regras (as tabelas e funções do módulo têm o prefixo no banco real). */
export const semPrefixo = (nome: string) => nome.replace(/^comissoes_/, '');

function likeParaRegex(padrao: string): RegExp {
  const esc = padrao.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.');
  return new RegExp(`^${esc}$`, 's');
}

function comparar(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'pt-BR');
}

function passa(linha: Linha, f: Filtro): boolean {
  const v = linha[f.coluna];
  switch (f.op) {
    case 'eq': return v === f.valor || (v !== null && v !== undefined && String(v) === String(f.valor));
    case 'neq': return String(v) !== String(f.valor);
    case 'in': return Array.isArray(f.valor) && f.valor.some((x) => String(x) === String(v));
    case 'like': return typeof v === 'string' && likeParaRegex(String(f.valor)).test(v);
    case 'gte': return comparar(v, f.valor) >= 0 && v !== null && v !== undefined;
    case 'lte': return comparar(v, f.valor) <= 0 && v !== null && v !== undefined;
    case 'is': return f.valor === null ? v === null || v === undefined : v === f.valor;
  }
}

export class Armazem {
  private tabelas = new Map<string, Linha[]>();

  constructor(private pasta: string) {
    mkdirSync(pasta, { recursive: true });
    for (const t of Object.keys(CHAVES)) {
      const arq = join(pasta, `${t}.json`);
      let linhas: Linha[] = [];
      try {
        if (existsSync(arq)) linhas = JSON.parse(readFileSync(arq, 'utf-8'));
      } catch {
        linhas = [];
      }
      this.tabelas.set(t, Array.isArray(linhas) ? linhas : []);
    }
    if (!existsSync(join(pasta, 'regras.json'))) semear(this);
  }

  linhas(tabela: string): Linha[] {
    const l = this.tabelas.get(tabela);
    if (!l) throw new ErroArmazem('42P01', `Tabela desconhecida: ${tabela}.`, 404);
    return l;
  }

  gravar(tabela: string) {
    writeFileSync(join(this.pasta, `${tabela}.json`), JSON.stringify(this.linhas(tabela), null, 1), 'utf-8');
  }

  // ---- Configurações (chave/valor), usadas também pelo servidor --------------------------------------------------
  lerConfig(chave: string): string | null {
    const l = this.linhas('configuracoes').find((c) => c.chave === chave);
    return l ? String(l.valor) : null;
  }
  gravarConfig(chave: string, valor: string) {
    const t = this.linhas('configuracoes');
    const i = t.findIndex((c) => c.chave === chave);
    if (i >= 0) t[i] = { chave, valor };
    else t.push({ chave, valor });
    this.gravar('configuracoes');
  }

  // ---- Consulta genérica ---------------------------------------------------------------------------------------
  consultar(pedido: PedidoConsulta, acesso: Acesso): { data: unknown; count?: number } {
    // O cliente manda o nome do banco real (comissoes_regras…); aqui os arquivos usam o nome lógico.
    const p: PedidoConsulta = { ...pedido, tabela: semPrefixo(pedido.tabela) };
    autorizar(p, acesso);
    const tabela = this.linhas(p.tabela);
    const filtros = p.filtros ?? [];
    const alvo = (l: Linha) => filtros.every((f) => passa(l, f));

    if (p.acao === 'select') {
      let res = tabela.filter(alvo);
      for (const o of [...(p.ordem ?? [])].reverse()) res = [...res].sort((a, b) => (o.asc ? 1 : -1) * comparar(a[o.coluna], b[o.coluna]));
      if (p.faixa) res = res.slice(p.faixa[0], p.faixa[1] + 1);
      if (p.limite !== undefined) res = res.slice(0, p.limite);
      const saida = res.map((l) => this.projetar(p.tabela, l, p.colunas ?? '*'));
      return { data: unico(saida, p.unico), count: res.length };
    }

    if (p.acao === 'delete') {
      const removidas = tabela.filter(alvo);
      if (p.tabela === 'regras') {
        const usadas = removidas.filter((r) => this.linhas('ordens_servico').some((o) => o.regra_id === r.id));
        if (usadas.length) throw new ErroArmazem('23503', 'A regra já foi usada em OS e não pode ser excluída; desative-a.', 409);
        const ids = new Set(removidas.map((r) => r.id));
        this.tabelas.set('regra_papeis', this.linhas('regra_papeis').filter((x) => !ids.has(x.regra_id)));
        this.gravar('regra_papeis');
      }
      this.tabelas.set(p.tabela, tabela.filter((l) => !alvo(l)));
      this.gravar(p.tabela);
      return { data: p.retornar ? removidas : null };
    }

    if (p.acao === 'update') {
      const mudadas: Linha[] = [];
      for (let i = 0; i < tabela.length; i++) {
        if (!alvo(tabela[i])) continue;
        const antes = tabela[i];
        tabela[i] = this.antesDeGravar(p.tabela, { ...antes, ...(p.valores ?? {}) }, acesso, antes);
        mudadas.push(tabela[i]);
      }
      this.gravar(p.tabela);
      return { data: p.retornar ? unico(mudadas, p.unico) : null };
    }

    // insert / upsert
    const chave = p.onConflict ? p.onConflict.split(',').map((s) => s.trim()) : CHAVES[p.tabela];
    const gravadas: Linha[] = [];
    for (const bruta of p.linhas ?? []) {
      const i = p.acao === 'upsert' ? tabela.findIndex((l) => chave.every((k) => bruta[k] !== undefined && bruta[k] !== null && String(l[k]) === String(bruta[k]))) : -1;
      if (i >= 0) {
        const antes = tabela[i];
        tabela[i] = this.antesDeGravar(p.tabela, { ...antes, ...bruta }, acesso, antes);
        gravadas.push(tabela[i]);
      } else {
        if (p.acao === 'insert' && chave.every((k) => bruta[k] !== undefined) && tabela.some((l) => chave.every((k) => String(l[k]) === String(bruta[k])))) {
          throw new ErroArmazem('23505', `Registro repetido em ${p.tabela}.`, 409);
        }
        const nova = this.antesDeGravar(p.tabela, { ...bruta }, acesso, null);
        tabela.push(nova);
        gravadas.push(nova);
      }
    }
    this.gravar(p.tabela);
    return { data: p.retornar ? unico(gravadas, p.unico) : null };
  }

  /** Colunas padrão, datas e "quem alterou" (o que os triggers do banco fazem). */
  private antesDeGravar(tabela: string, l: Linha, acesso: Acesso, antes: Linha | null): Linha {
    if (CHAVES[tabela][0] === 'id' && !l.id) l.id = randomUUID();
    if (['regras', 'beneficiarios', 'sienge_empreendimentos', 'sienge_empresas', 'sienge_centros_custo'].includes(tabela)) {
      l.atualizado_em = agora();
      if (!l.criado_em && tabela !== 'sienge_empreendimentos') l.criado_em = antes?.criado_em ?? agora();
    }
    if (['beneficiarios', 'sienge_empreendimentos', 'sienge_empresas', 'sienge_centros_custo'].includes(tabela)) l.atualizado_por = acesso.email || null;
    if (tabela === 'ajustes_beneficiario') {
      if (!/^(\d{11}|\d{14})$/.test(String(l.documento ?? ''))) throw new ErroArmazem('23514', 'Documento do ajuste inválido.', 400);
      l.atualizado_por = acesso.userId;
      l.atualizado_em = agora();
    }
    if (tabela === 'beneficiarios') {
      for (const k of ['documento', 'banco', 'agencia', 'conta', 'titular', 'pix', 'codigo_sienge', 'sincronizado_em', 'banco_consultado_em', 'id_cv']) if (l[k] === undefined) l[k] = null;
      if (l.ativo === undefined) l.ativo = true;
      const pixAntes = antes ? String(antes.pix ?? '') : '';
      const pixDepois = String(l.pix ?? '');
      if (pixAntes !== pixDepois && (antes || pixDepois)) {
        const h = this.linhas('beneficiarios_pix_historico');
        h.push({ id: h.length + 1, beneficiario_id: l.id, pix_anterior: antes ? antes.pix ?? null : null, pix_novo: l.pix ?? null, alterado_por: acesso.email, alterado_em: agora() });
        this.gravar('beneficiarios_pix_historico');
      }
    }
    if (tabela === 'regras') {
      if (l.enviar_sienge === undefined) l.enviar_sienge = false;
      if (l.dia_pagamento === undefined) l.dia_pagamento = null;
    }
    if (tabela === 'sienge_substituicoes') {
      // Pela tela, um pedido existente só muda para voltar à fila ("tentar de novo").
      if (antes && !podeTentarDeNovo(antes as PedidoSubstituicao)) throw new ErroArmazem('42501', 'Este pedido de substituição não pode ser alterado.', 403);
      const ativo = (s: unknown) => s === 'pendente' || s === 'executando';
      if (ativo(l.status) && this.linhas(tabela).some((o) => o.id !== l.id && o.documento_prc === l.documento_prc && ativo(o.status))) {
        throw new ErroArmazem('23505', 'Já há uma substituição na fila para esta PRC.', 409);
      }
      if (!antes) {
        l.criado_em = agora();
        l.solicitado_por = acesso.userId;
      }
    }
    return l;
  }

  // ---- Fila de substituição da PRC pela NF (usada pelas rotas do robô) -------------------------------------------
  private alterarSubstituicao(id: unknown, mudancas: Partial<PedidoSubstituicao>): PedidoSubstituicao {
    const t = this.linhas('sienge_substituicoes');
    const i = t.findIndex((p) => p.id === id);
    if (i < 0) throw new ErroArmazem('P0002', 'Pedido de substituição não encontrado.', 404);
    t[i] = { ...t[i], ...mudancas };
    this.gravar('sienge_substituicoes');
    return t[i] as PedidoSubstituicao;
  }

  /** Libera o que travou e entrega ao robô o pedido pendente mais antigo, já marcado como em execução. */
  reivindicarSubstituicao(modo: ModoRobo, quando = new Date(), id?: string): PedidoSubstituicao | null {
    for (const p of this.linhas('sienge_substituicoes') as PedidoSubstituicao[]) {
      const solta = liberarTravado(p, quando);
      if (solta) this.alterarSubstituicao(p.id, solta);
    }
    if (modo === 'desligado') return null;
    const fila = this.linhas('sienge_substituicoes') as PedidoSubstituicao[];
    const p = proximoDaFila(id ? fila.filter((x) => x.id === id) : fila);
    return p ? this.alterarSubstituicao(p.id, aoReivindicar(p, modo, quando)) : null;
  }

  terminarSubstituicao(id: string, resultado: ResultadoExecucao, print: Buffer | null, quando = new Date()): PedidoSubstituicao {
    const p = (this.linhas('sienge_substituicoes') as PedidoSubstituicao[]).find((x) => x.id === id);
    if (!p || p.status !== 'executando') throw new ErroArmazem('P0002', 'Este pedido não está em execução.', 409);
    const mudancas = aoTerminar(p, resultado, quando);
    if (print) {
      const caminho = `substituicoes/${p.id.replace(/[^\w-]/g, '')}-${quando.getTime()}.png`;
      const alvo = this.caminhoArquivo('comissoes-os-pdfs', caminho);
      mkdirSync(dirname(alvo), { recursive: true });
      writeFileSync(alvo, print);
      mudancas.print_caminho = caminho;
    }
    return this.alterarSubstituicao(id, mudancas);
  }

  /** `*`, colunas simples e a relação `regra_papeis(*)` das regras. */
  private projetar(tabela: string, l: Linha, colunas: string): Linha {
    const partes = colunas.split(',').map((s) => s.trim()).filter(Boolean);
    const saida: Linha = partes.includes('*') ? { ...l } : {};
    for (const c of partes) {
      if (c === '*') continue;
      // `regra_papeis(*)` ou, com o nome do banco real, `regra_papeis:comissoes_regra_papeis(*)`.
      const rel = /^(?:(\w+):)?(\w+)\(\*\)$/.exec(c);
      if (rel && tabela === 'regras' && semPrefixo(rel[2]) === 'regra_papeis') saida[rel[1] ?? 'regra_papeis'] = this.linhas('regra_papeis').filter((p) => p.regra_id === l.id);
      else if (!rel) saida[c] = l[c] ?? null;
    }
    return saida;
  }

  // ---- Funções do banco ------------------------------------------------------------------------------------------
  rpc(nomeFisico: string, a: Linha, acesso: Acesso): unknown {
    const nome = semPrefixo(nomeFisico);
    if (nome === 'salvar_regra') {
      if (!acesso.configurar) throw new ErroArmazem('42501', 'Só quem configura o módulo pode alterar regras.', 403);
      return this.salvarRegra(a.p_regra as Linha, (a.p_papeis as Linha[]) ?? []);
    }
    if (!acesso.lancar) throw new ErroArmazem('42501', 'Acesso não autorizado.', 403);
    if (nome === 'emitir_os') return this.emitirOS(a, acesso);
    if (nome === 'cancelar_os') return this.cancelarOS(String(a.p_id ?? ''), String(a.p_motivo ?? ''), acesso);
    if (nome === 'marcar_pdf_salvo') {
      const os = this.linhas('ordens_servico').find((o) => o.id === a.p_id);
      if (os) {
        os.pdf_salvo = true;
        os.pdf_path = a.p_path ?? null;
        this.gravar('ordens_servico');
      }
      return null;
    }
    throw new ErroArmazem('42883', `Função desconhecida: ${nome}.`, 404);
  }

  private emitirOS(a: Linha, acesso: Acesso): Linha {
    const oss = this.linhas('ordens_servico');
    if (oss.some((o) => o.venda_chave === a.p_venda_chave && o.tipo === a.p_tipo && o.status === 'gerada')) {
      throw new ErroArmazem('23505', 'Já existe OS gerada para esta venda e tipo.', 409);
    }
    const ano = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));
    const cont = this.linhas('contador_os');
    let c = cont.find((x) => x.ano === ano);
    if (!c) cont.push((c = { ano, ultimo: 0 }));
    c.ultimo = Number(c.ultimo) + 1;
    this.gravar('contador_os');
    const os: Linha = {
      id: randomUUID(),
      numero: `OS-${ano}-${String(c.ultimo).padStart(5, '0')}`,
      tipo: a.p_tipo,
      venda_chave: a.p_venda_chave,
      venda_cv_id: a.p_venda_cv_id ?? null,
      regra_id: a.p_regra_id ?? null,
      status: 'gerada',
      pdf_salvo: false,
      pdf_path: null,
      snapshot: a.p_snapshot,
      motivo_cancelamento: null,
      criado_por: acesso.userId,
      criado_em: agora(),
      cancelado_por: null,
      cancelado_em: null,
    };
    oss.push(os);
    this.gravar('ordens_servico');
    return os;
  }

  private cancelarOS(id: string, motivo: string, acesso: Acesso): Linha {
    if (!motivo.trim()) throw new ErroArmazem('22023', 'Informe o motivo do cancelamento.', 400);
    const os = this.linhas('ordens_servico').find((o) => o.id === id && o.status === 'gerada');
    if (!os) throw new ErroArmazem('P0002', 'OS não encontrada ou já cancelada.', 404);
    Object.assign(os, { status: 'cancelada', motivo_cancelamento: motivo, cancelado_por: acesso.userId, cancelado_em: agora() });
    this.gravar('ordens_servico');
    return os;
  }

  private salvarRegra(r: Linha, papeis: Linha[]): string {
    const regras = this.linhas('regras');
    const vazio = (v: unknown) => (v === '' || v === undefined ? null : v);
    const campos: Linha = {
      nome: r.nome, tipo: r.tipo, canal: r.canal, variante: vazio(r.variante), empreendimento_chave: vazio(r.empreendimento_chave),
      vigencia_inicio: r.vigencia_inicio, vigencia_fim: vazio(r.vigencia_fim),
      domma_minimo_centavos: r.domma_minimo_centavos ?? null, ativa: r.ativa !== false,
    };
    if (!['comissao', 'premio'].includes(String(campos.tipo)) || !['house', 'imob'].includes(String(campos.canal))) throw new ErroArmazem('23514', 'Tipo ou canal inválido.', 400);
    let id = r.id ? String(r.id) : '';
    if (campos.ativa) {
      const ini = String(campos.vigencia_inicio);
      const fim = campos.vigencia_fim ? String(campos.vigencia_fim) : '9999-12-31';
      const conflito = regras.find((x) => x.id !== id && x.ativa && x.tipo === campos.tipo && x.canal === campos.canal
        && (x.variante ?? '') === (campos.variante ?? '') && (x.empreendimento_chave ?? '') === (campos.empreendimento_chave ?? '')
        && String(x.vigencia_inicio) <= fim && ini <= String(x.vigencia_fim ?? '9999-12-31'));
      if (conflito) throw new ErroArmazem('23P01', `Já existe outra regra ativa para o mesmo caso no período ("${conflito.nome}").`, 409);
    }
    if (!id) {
      id = randomUUID();
      regras.push({ id, ...campos, enviar_sienge: false, dia_pagamento: null, criado_em: agora(), atualizado_em: agora() });
    } else {
      const atual = regras.find((x) => x.id === id);
      if (!atual) throw new ErroArmazem('P0002', 'Regra não encontrada.', 404);
      Object.assign(atual, campos, { atualizado_em: agora() });
    }
    const outros = this.linhas('regra_papeis').filter((p) => p.regra_id !== id);
    for (const p of papeis) {
      outros.push({
        id: randomUUID(), regra_id: id, papel: p.papel, base: p.base, percentual: Number(p.percentual ?? 0),
        valor_fixo_centavos: p.valor_fixo_centavos ?? null, pct_antecipacao: Number(p.pct_antecipacao ?? 0),
        ordem_antecipacao: Number(p.ordem_antecipacao ?? 0), beneficiario_id: p.beneficiario_id ?? null,
      });
    }
    this.tabelas.set('regra_papeis', outros);
    this.gravar('regras');
    this.gravar('regra_papeis');
    return id;
  }

  // ---- Arquivos (PDF das OS) -------------------------------------------------------------------------------------
  private caminhoArquivo(bucket: string, caminho: string): string {
    const base = join(this.pasta, 'arquivos', bucket.replace(/[^\w-]/g, ''));
    const alvo = normalize(join(base, caminho));
    if (!alvo.startsWith(base)) throw new ErroArmazem('pedido', 'Caminho inválido.', 400);
    return alvo;
  }
  enviarArquivo(bucket: string, caminho: string, base64: string, acesso: Acesso) {
    if (!acesso.lancar) throw new ErroArmazem('42501', 'Acesso não autorizado.', 403);
    const alvo = this.caminhoArquivo(bucket, caminho);
    if (existsSync(alvo)) throw new ErroArmazem('409', 'The resource already exists', 409);
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, Buffer.from(base64, 'base64'));
    return { path: caminho };
  }
  lerArquivo(bucket: string, caminho: string): Buffer {
    const alvo = this.caminhoArquivo(bucket, caminho);
    if (!existsSync(alvo)) throw new ErroArmazem('404', 'Arquivo não encontrado.', 404);
    return readFileSync(alvo);
  }
}

function unico(linhas: Linha[], modo?: 'single' | 'maybeSingle'): unknown {
  if (!modo) return linhas;
  if (linhas.length > 1) throw new ErroArmazem('PGRST116', 'Mais de uma linha encontrada.', 406);
  if (linhas.length === 0) {
    if (modo === 'single') throw new ErroArmazem('PGRST116', 'Nenhuma linha encontrada.', 406);
    return null;
  }
  return linhas[0];
}

/** O mesmo que o RLS das migrations faria, por tabela e ação. */
export function autorizar(p: PedidoConsulta, a: Acesso) {
  const ler = a.lancar || a.enviar || a.configurar;
  if (!ler) throw new ErroArmazem('42501', 'Acesso ao módulo de comissões não liberado.', 403);
  if (p.acao === 'select') {
    if (p.tabela === 'beneficiarios_pix_historico' && !a.configurar) throw new ErroArmazem('42501', 'Só quem configura o módulo vê o histórico de Pix.', 403);
    if (p.tabela === 'contador_os') throw new ErroArmazem('42501', 'Tabela interna.', 403);
    return;
  }
  if (SO_POR_FUNCAO.has(p.tabela)) throw new ErroArmazem('42501', `A tabela ${p.tabela} só muda pelas funções do módulo.`, 403);
  if (p.tabela === 'ajustes_beneficiario') {
    if (!a.lancar) throw new ErroArmazem('42501', 'Sem permissão para lançar vendas.', 403);
    return;
  }
  if (p.tabela === 'sienge_substituicoes') {
    // Quem envia ao Sienge cria o pedido e o devolve à fila; o andamento é do robô, e nada é apagado.
    if (!a.enviar) throw new ErroArmazem('42501', 'Só quem envia ao Sienge pede a substituição de títulos.', 403);
    const status = p.acao === 'update' ? [p.valores?.status] : (p.linhas ?? []).map((l) => l.status);
    if (p.acao === 'delete' || p.acao === 'upsert' || !status.every((s) => s === 'pendente' || s === 'erro')) {
      throw new ErroArmazem('42501', 'O andamento da substituição só é alterado pelo robô.', 403);
    }
    return;
  }
  if (p.tabela === 'configuracoes') {
    const chaves = [...(p.linhas ?? []).map((l) => String(l.chave ?? '')), ...(p.filtros ?? []).filter((f) => f.coluna === 'chave').map((f) => String(f.valor))];
    const soDeEnvio = chaves.length > 0 && chaves.every((c) => CHAVES_DE_ENVIO.test(c));
    if (soDeEnvio ? a.enviar || a.configurar : a.configurar) {
      // A trava de envio nunca é apagada pelo navegador.
      if (p.acao === 'delete' && chaves.some((c) => c.startsWith('sienge_titulo_'))) throw new ErroArmazem('42501', 'O registro de envio ao Sienge não pode ser apagado.', 403);
      return;
    }
    throw new ErroArmazem('42501', 'Sem permissão para alterar estes parâmetros.', 403);
  }
  if (!a.configurar) throw new ErroArmazem('42501', 'Só quem configura o módulo pode alterar este cadastro.', 403);
}

/** Regras por cargo da Domma e beneficiários fixos (as mesmas das migrations), na primeira vez. */
function semear(arm: Armazem) {
  const regras = arm.linhas('regras');
  const papeis = arm.linhas('regra_papeis');
  const tabela: [string, string, string, string, number, number, number, number | null][] = [
    ['IMOB · padrão', 'imob', 'padrão', 'imobiliaria', 4.2, 0.6, 0.15, null],
    ['IMOB · Patrimóvel', 'imob', 'Patrimóvel', 'imobiliaria', 4.7, 0.6, 0.15, null],
    ['HOUSE · corretor novo · Caxias', 'house', 'corretor novo · Caxias', 'corretor', 2.3, 0.8, 0.1, 0.55],
    ['HOUSE · corretor novo · Inhaúma', 'house', 'corretor novo · Inhaúma', 'corretor', 2.3, 0.8, 0.1, 0.45],
    ['HOUSE · corretor antigo · Caxias', 'house', 'corretor antigo · Caxias', 'corretor', 2.5, 0.8, 0.1, 0.55],
    ['HOUSE · corretor antigo · Inhaúma', 'house', 'corretor antigo · Inhaúma', 'corretor', 2.5, 0.8, 0.1, 0.45],
  ];
  const papel = (regra_id: string, nome: string, percentual: number, pct_antecipacao: number, ordem_antecipacao: number) =>
    papeis.push({ id: randomUUID(), regra_id, papel: nome, base: 'venda', percentual, valor_fixo_centavos: null, pct_antecipacao, ordem_antecipacao, beneficiario_id: null });
  for (const [nome, canal, variante, principal, pPrinc, pGer, pCoord, pDir] of tabela) {
    const id = randomUUID();
    regras.push({ id, nome, tipo: 'comissao', canal, variante, empreendimento_chave: null, vigencia_inicio: '2026-01-01', vigencia_fim: null, domma_minimo_centavos: 200000, ativa: true, enviar_sienge: false, dia_pagamento: null, criado_em: agora(), atualizado_em: agora() });
    papel(id, principal, pPrinc, 90, 1);
    papel(id, 'gerente', pGer, 10, 2);
    papel(id, 'coordenador', pCoord, 0, 0);
    if (pDir !== null) {
      papel(id, 'diretor', pDir, 0, 0);
      papel(id, 'diretorVendas', 0.3, 0, 0);
    }
  }
  const benef = arm.linhas('beneficiarios');
  for (const nome of ['Carolina Salgado', 'Yuri Ricardo Salvador', 'Marcos Antônio da Silva Tomé']) {
    benef.push({ id: randomUUID(), tipo: 'fixo', id_cv: null, nome, documento: null, banco: null, agencia: null, conta: null, titular: null, pix: null, codigo_sienge: null, ativo: true, sincronizado_em: null, banco_consultado_em: null, criado_em: agora(), atualizado_em: agora(), atualizado_por: null });
  }
  arm.gravar('regras');
  arm.gravar('regra_papeis');
  arm.gravar('beneficiarios');
}
