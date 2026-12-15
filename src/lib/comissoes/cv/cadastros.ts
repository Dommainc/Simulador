/**
 * Dados de pagamento vindos dos cadastros do CV, uma pessoa por consulta (conforme a documentação do CV):
 *  - corretor: GET /api/v1/cadastros/corretores?id=  → `informacoes_bancarias` (array: banco, agencia, digito_agencia, conta,
 *    digito_conta, cpf_titular, favorecido); o nome da lista é `corretor` (com id) ou `corretores`;
 *  - imobiliária: GET /api/v1/cadastros/imobiliarias?nome= → campos soltos (banco, numero_agencia, numero_conta,
 *    nome_favorecido, cnpj_favorecido…);
 *  - usuário administrativo: GET /api/v1/configuracoes/usuariosadm?idusuario_cv= → `usuarios[]` com CPF e `dados_faturamento`
 *    (agência e conta em *_faturamento; o banco vem só como id, o nome está em /cvdw/usuarios_administrativos).
 * Nenhuma dessas APIs devolve chave Pix: ela continua manual.
 */
export type DadosPagamento = {
  nome: string;
  documento: string;
  banco: string;
  agencia: string;
  conta: string;
  pix: string;
  titular: string;
};

type Obj = Record<string, unknown>;

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const objeto = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const primeiro = (v: unknown): Obj | null => (Array.isArray(v) ? (objeto(v[0]) ?? null) : objeto(v));
const comDigito = (principal: unknown, digito: unknown) => {
  const p = texto(principal);
  const d = texto(digito);
  return p && d ? `${p}-${d}` : p;
};

/** 11 dígitos viram CPF e 14 viram CNPJ; qualquer outra coisa fica como veio. */
export function formatarDocumento(valor: unknown): string {
  const s = texto(valor);
  const d = s.replace(/\D/g, "");
  if (s !== d) return s; // já tem máscara
  if (d.length === 11) return d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4");
  if (d.length === 14) return d.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5");
  return s;
}

/** Códigos de compensação mais comuns (o CV guarda só o id do banco dos usuários administrativos). */
const BANCOS: Record<string, string> = {
  "1": "Banco do Brasil",
  "33": "Santander",
  "77": "Banco Inter",
  "104": "Caixa Econômica Federal",
  "212": "Banco Original",
  "237": "Bradesco",
  "260": "Nubank",
  "336": "C6 Bank",
  "341": "Itaú",
  "422": "Safra",
  "748": "Sicredi",
  "756": "Sicoob",
};
export const nomeDoBanco = (id: unknown): string => {
  const n = texto(id).replace(/^0+/, "");
  return n ? (BANCOS[n] ?? `Banco ${n}`) : "";
};

/** Percorre o objeto inteiro (inclusive listas e objetos aninhados) e devolve [nome do campo, valor] das folhas com valor. */
function folhas(v: unknown, saida: [string, string][] = [], nivel = 0): [string, string][] {
  if (nivel > 4 || v === null || v === undefined) return saida;
  if (Array.isArray(v)) {
    for (const x of v) folhas(x, saida, nivel + 1);
  } else if (typeof v === "object") {
    for (const [k, x] of Object.entries(v as Obj)) {
      if (x !== null && typeof x === "object") folhas(x, saida, nivel + 1);
      else if (typeof x !== "boolean" && texto(x)) saida.push([k.toLowerCase(), texto(x)]);
    }
  }
  return saida;
}

/**
 * Lê os dados de pagamento de qualquer cadastro do CV pelo NOME dos campos (banco, agência, conta, Pix, CPF/CNPJ,
 * titular), onde quer que estejam. Serve de reserva quando o formato esperado da resposta não bate com o que o CV devolve.
 */
export function extrairGenerico(cadastro: unknown): Partial<DadosPagamento> {
  const f = folhas(cadastro);
  const achar = (incluir: RegExp, excluir?: RegExp) => f.find(([k]) => incluir.test(k) && !(excluir && excluir.test(k)))?.[1] ?? "";
  const idBanco = achar(/^id_?banco/);
  const banco = achar(/^(nome_)?banco(_nome|_faturamento)?$/, /^id/) || achar(/^nome_banco/) || nomeDoBanco(idBanco);
  return {
    documento: formatarDocumento(achar(/(^|_)(cpf|cnpj|documento)($|_)/, /tipo/)),
    banco,
    agencia: comDigito(achar(/agencia/, /digito|nome/), achar(/digito_agencia/)),
    conta: comDigito(achar(/conta/, /digito|tipo|corrente|poupanca|contato|contabil/), achar(/digito_conta/)),
    pix: achar(/pix/),
    titular: achar(/(titular|favorecido)/, /cpf|cnpj|doc|tipo/),
  };
}

/** Completa só o que estiver vazio em `dados` com o que o leitor genérico achou no cadastro. */
function completar(dados: DadosPagamento, cadastro: unknown): DadosPagamento {
  const g = extrairGenerico(cadastro);
  const r = { ...dados };
  for (const k of Object.keys(r) as (keyof DadosPagamento)[]) if (!r[k] && g[k]) r[k] = g[k]!;
  return r;
}

/** Resposta de /cadastros/corretores → dados de pagamento; null se não veio o corretor. */
export function dadosDeCorretor(resposta: unknown): DadosPagamento | null {
  const r = objeto(resposta);
  if (!r) return null;
  const c = primeiro(r.corretor) ?? primeiro(r.corretores);
  if (!c) return null;
  const contas = Array.isArray(c.informacoes_bancarias) ? c.informacoes_bancarias.map(objeto).filter((x): x is Obj => !!x) : [];
  const b = contas.find((x) => texto(x.banco) || texto(x.conta) || texto(x.numero_conta)) ?? contas[0] ?? c;
  return completar(
    {
      nome: texto(c.nome),
      documento: formatarDocumento(c.documento),
      banco: texto(b.banco),
      agencia: comDigito(b.agencia ?? b.numero_agencia, b.digito_agencia),
      conta: comDigito(b.conta ?? b.numero_conta, b.digito_conta),
      pix: "",
      titular: texto(b.favorecido) || texto(b.nome_favorecido),
    },
    c,
  );
}

/** Resposta de /cadastros/imobiliarias → dados de pagamento. Com mais de uma, escolhe a de nome igual ao pedido. */
export function dadosDeImobiliaria(resposta: unknown, nome = ""): DadosPagamento | null {
  const r = objeto(resposta);
  if (!r) return null;
  const lista = [r.imobiliarias, r.imobiliaria, r.dados]
    .flatMap((x) => (Array.isArray(x) ? x : x ? [x] : []))
    .map(objeto)
    .filter((x): x is Obj => !!x);
  const alvo = nome.trim().toLowerCase();
  const i = lista.find((x) => texto(x.nome).toLowerCase() === alvo) ?? lista[0] ?? (r.nome ? r : null);
  if (!i) return null;
  return completar(
    {
      nome: texto(i.razao_social) || texto(i.nome),
      documento: formatarDocumento(i.cnpj_favorecido || i.cnpj_faturamento || i.cnpj),
      banco: texto(i.banco) || nomeDoBanco(i.idbanco),
      agencia: comDigito(i.numero_agencia, i.digito_agencia),
      conta: comDigito(i.numero_conta, i.digito_conta),
      pix: "",
      titular: texto(i.nome_favorecido),
    },
    i,
  );
}

/**
 * Resposta de /configuracoes/usuariosadm → dados de pagamento. `usuarioLista` é a linha do mesmo usuário em
 * /cvdw/usuarios_administrativos, que traz o nome do banco de faturamento.
 */
export function dadosDeUsuarioAdm(resposta: unknown, usuarioLista?: Obj | null): DadosPagamento | null {
  const r = objeto(resposta);
  if (!r) return null;
  const u = primeiro(r.usuarios) ?? primeiro(r.usuario);
  if (!u) return null;
  const f = objeto(u.dados_faturamento) ?? {};
  const nomeFat = Object.entries(f).find(([k, v]) => /^nome_/.test(k) && texto(v))?.[1];
  return completar(
    {
      nome: texto(u.nome),
      documento: formatarDocumento(f.cpf_faturamento || f.cnpj_faturamento || u.documento),
      banco: texto(usuarioLista?.banco_faturamento) || nomeDoBanco(f.idbanco_faturamento),
      agencia: comDigito(f.numero_agencia_faturamento, f.digito_agencia_faturamento),
      conta: comDigito(f.numero_conta_faturamento, f.digito_conta_faturamento),
      pix: "",
      titular: texto(nomeFat) || texto(u.nome),
    },
    u,
  );
}

/** Une dois conjuntos de dados: o cadastro só sobrescreve o que traz preenchido. */
export function mesclarDados<T extends Partial<DadosPagamento>>(base: T, cadastro: Partial<DadosPagamento> | null | undefined): T {
  if (!cadastro) return base;
  const novo = { ...base } as Record<string, string>;
  for (const [k, v] of Object.entries(cadastro)) if (texto(v)) novo[k] = texto(v);
  return novo as T;
}
