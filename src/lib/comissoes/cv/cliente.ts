import { banco as supabase } from "@/lib/comissoes/banco";
import { centavosDoCV, mapearReserva, type ReservaCV, type VendaDoCV } from "./mapear";
import { ehCorretor, idsDeCorretores, idsDeUsuarios, montarPessoasCV, pessoasDasComissoes, type PessoaCV } from "./pessoas";
import { dadosDeCorretor, dadosDeUsuarioAdm, mesclarDados, type DadosPagamento } from "./cadastros";
import { coordenadoresDoTime, gerentesDoTime, lerTimeDoCorretor, pessoaCoordenador, pessoaGerente } from "./gerentes";
import { speDoEmpreendimento, type DadosDaSPE } from "./empresas";
import { lerComissoesDaResposta, resultadoDaCriacao, type ComissaoNoCV, type ResultadoCriacao } from "./comissoes-cv";

type Modo = "igual" | "contem" | "codigo" | "em";
export type Condicao = { campo: string; valor: string; modo?: Modo };
export type Recurso =
  | "reservas"
  | "condicoes"
  | "comissoesReserva"
  | "usuariosAdm"
  | "unidades"
  | "corretores"
  | "imobiliarias"
  | "corretorCadastro"
  | "imobiliariaCadastro"
  | "usuarioAdmCadastro"
  /** Empreendimentos e empresas (SPE) do CV: razão social, CNPJ e endereço do rodapé da OS (parametros: { id }). */
  | "empreendimentoCadastro"
  | "empresaCadastro"
  /** Gestão de times: o time do corretor e os usuários administrativos dele (parametros: { idcorretor }). */
  | "timeDoCorretor";
export type OpcoesBusca = {
  /** Devolve todas as linhas que combinam (ex.: séries de uma reserva), não só a primeira. */
  todos?: boolean;
  /** AAAA-MM-DD: o CV só devolve registros criados ou alterados a partir desta data (reduz as páginas lidas). */
  aPartirDe?: string;
  /** O CV devolve os dados a partir deste id (ordem decrescente): atalho para achar uma reserva pelo número. */
  aPartirReferencia?: number;
  /** Só nas consultas de cadastro (corretorCadastro, imobiliariaCadastro, usuarioAdmCadastro): filtros exatos, ex.: { id: "295" }. */
  parametros?: Record<string, string>;
};

export type RespostaBusca = {
  encontrado: ReservaCV | null;
  encontrados?: ReservaCV[];
  paginasLidas: number;
  totalPaginas: number;
  truncado: boolean;
  /** Resposta crua da consulta de cadastro (null = não encontrado). */
  consulta?: unknown;
};

export class ErroCV extends Error {
  constructor(
    public codigo: string,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

/** Chama a função cv-proxy (o token do CV nunca chega ao navegador). */
export async function buscarNoCV(recurso: Recurso, condicoes: Condicao[], maxPaginas?: number, opcoes: OpcoesBusca = {}): Promise<RespostaBusca> {
  return (await invocarProxy({ recurso, condicoes, maxPaginas, ...opcoes })) as RespostaBusca;
}

/** Comissões que a reserva já tem no CV (API v3, somente leitura). */
export async function lerComissoesV3(idReserva: string): Promise<ComissaoNoCV[]> {
  return lerComissoesDaResposta(await invocarProxy({ recurso: "comissoesReservaV3", parametros: { idReserva } }));
}

/**
 * Cria UMA comissão na reserva (API v3). Escrita de verdade no CV: só administradores, só nas reservas liberadas no proxy,
 * e o proxy recusa se a pessoa já tem comissão na reserva.
 */
export async function criarComissaoV3(idReserva: string, comissao: Record<string, unknown>): Promise<ResultadoCriacao> {
  return resultadoDaCriacao(await invocarProxy({ recurso: "criarComissaoReservaV3", parametros: { idReserva, comissao } }));
}

async function invocarProxy(body: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke("cv-proxy", { body });
  if (error) {
    // Erros HTTP da função trazem o corpo em error.context (Response).
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const corpo = await ctx.json();
        throw new ErroCV(corpo.erro ?? "cv_erro", corpo.mensagem ?? "Não foi possível consultar o CV.");
      } catch (e) {
        if (e instanceof ErroCV) throw e;
      }
    }
    throw new ErroCV("cv_rede", "Não foi possível falar com o servidor. Tente de novo.");
  }
  return data;
}

export type PedidoVenda = { idreserva: string } | { empreendimento: string; bloco: string; unidade: string };

/** `venda` só vem preenchida quando `achou` (o projeto não usa strictNullChecks, então não é uma união). */
export type ResultadoVenda = {
  achou: boolean;
  mensagem: string;
  venda: VendaDoCV | null;
  reserva: ReservaCV | null;
  avisos: string[];
  /** Pessoas da Domma que recebem comissão nesta reserva (usuário administrativo, coordenador do produto). */
  pessoas: PessoaCV[];
  /** Respostas do CV sem tratamento (para o administrador conferir os campos; mostrar sempre com os dados pessoais ocultos). */
  brutos: { reserva: ReservaCV; condicoes: ReservaCV[]; comissoes: ReservaCV[]; usuarios: ReservaCV[]; corretores: ReservaCV[]; cadastros?: unknown[] } | null;
};

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

/** Um dia antes da criação da reserva, no formato do CV (AAAA-MM-DD). Sem a data, não filtra. */
export function aPartirDeDaReserva(reserva: ReservaCV): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(reserva.data_cad ?? reserva.referencia_data ?? ""));
  if (!m) return undefined;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Pausa antes de repetir uma consulta de cadastro que falhou (0 nos testes). */
const ESPERA_NOVA_TENTATIVA_MS = import.meta.env.MODE === "test" ? 0 : 4000;
const dormir = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const condicoesDoPedido = (p: PedidoVenda): Condicao[] =>
  "idreserva" in p
    ? [{ campo: "idreserva", valor: p.idreserva.trim() }]
    : [
        { campo: "empreendimento", valor: p.empreendimento, modo: "contem" },
        { campo: "bloco", valor: p.bloco, modo: "codigo" },
        { campo: "unidade", valor: p.unidade, modo: "codigo" },
      ];

/**
 * Acha a reserva e, em seguida, a unidade (para o Valor de avaliação). As consultas são feitas uma por vez
 * porque o CV limita a cerca de 20 chamadas por minuto.
 */
export type Etapa = "reserva" | "unidade" | "condicoes" | "pessoas";

export async function buscarVenda(
  pedido: PedidoVenda,
  busca: typeof buscarNoCV = buscarNoCV,
  aoProgredir: (etapa: Etapa) => void = () => {},
): Promise<ResultadoVenda> {
  aoProgredir("reserva");
  let r: RespostaBusca | null = null;
  // Atalho: pelo número, pede ao CV a lista já a partir dele. Só vale se a reserva certa vier; senão, busca completa.
  if ("idreserva" in pedido && /^\d+$/.test(pedido.idreserva.trim())) {
    try {
      const rapida = await busca("reservas", condicoesDoPedido(pedido), 1, { aPartirReferencia: Number(pedido.idreserva.trim()) });
      if (rapida.encontrado) r = rapida;
    } catch (e) {
      if (e instanceof ErroCV && ["cv_nao_configurado", "cv_credenciais", "cv_endereco", "cv_segredo_invalido"].includes(e.codigo)) throw e;
    }
  }
  if (!r) r = await busca("reservas", condicoesDoPedido(pedido));
  if (!r.encontrado) {
    const onde = r.truncado ? `nas ${r.paginasLidas} primeiras páginas de ${r.totalPaginas}` : "em todas as reservas";
    return {
      achou: false,
      mensagem: `Não encontrei essa venda no CV (procurei ${onde}). Confira o número ou o empreendimento, bloco e unidade${
        r.truncado ? "; reservas mais antigas podem estar fora do alcance da busca" : ""
      }.`,
      venda: null,
      reserva: null,
      avisos: [],
      pessoas: [],
      brutos: null,
    };
  }

  const avisos: string[] = [];
  let unidade: ReservaCV | null = null;
  const idunidade = r.encontrado.idunidade;
  if (centavosDoCV(r.encontrado.vgv_tabela) !== null) {
    // O valor de tabela já está na reserva: não precisa varrer a tabela de unidades (é a parte mais lenta).
  } else if (idunidade !== undefined && idunidade !== null && String(idunidade) !== "") {
    aoProgredir("unidade");
    try {
      unidade = (await busca("unidades", [{ campo: "idunidade", valor: String(idunidade) }], 3)).encontrado;
      if (!unidade) avisos.push("Não achei a unidade no CV: informe o Valor de avaliação e o bônus.");
    } catch {
      avisos.push("Não consegui ler o preço da unidade no CV: informe o Valor de avaliação e o bônus.");
    }
  } else {
    avisos.push("A reserva não indica a unidade: informe o Valor de avaliação e o bônus.");
  }

  // Séries de pagamento (ato, desconto) e regras de comissão (quem recebe) da reserva, lidas ao mesmo tempo.
  const idreserva = String(r.encontrado.idreserva ?? "");
  const aPartirDe = aPartirDeDaReserva(r.encontrado);
  aoProgredir("condicoes");
  const [resCondicoes, resComissoes] = await Promise.allSettled([
    busca("condicoes", [{ campo: "idreserva", valor: idreserva }], 12, { todos: true, aPartirDe }),
    busca("comissoesReserva", [{ campo: "idreserva", valor: idreserva }], 12, { todos: true, aPartirDe }),
  ]);

  let condicoes: ReservaCV[] | null = null;
  if (resCondicoes.status === "fulfilled") {
    const c = resCondicoes.value;
    condicoes = c.encontrados ?? [];
    if (condicoes.length === 0) {
      avisos.push(
        c.truncado
          ? `Não achei as condições de pagamento no CV (li ${c.paginasLidas} de ${c.totalPaginas} páginas): informe o valor do ato e o bônus.`
          : "A reserva não tem condições de pagamento no CV: informe o valor do ato e o bônus.",
      );
      condicoes = null;
    } else if (c.truncado) avisos.push("As condições de pagamento podem estar incompletas (a busca atingiu o limite de páginas): confira o ato e o bônus.");
  } else {
    avisos.push("Não consegui ler as condições de pagamento no CV: informe o valor do ato e o bônus.");
  }

  // Quem recebe: regras de comissão da reserva + cadastro dos usuários administrativos citados nelas.
  let comissoes: ReservaCV[] = [];
  let usuarios: ReservaCV[] = [];
  let corretores: ReservaCV[] = [];
  const cadastros: Record<string, DadosPagamento> = {};
  const brutosCadastros: unknown[] = [];
  if (resComissoes.status === "fulfilled") {
    comissoes = resComissoes.value.encontrados ?? [];
  }
  // A comissão é calculada aqui, pelas regras Domma: sem as linhas de comissão do CV (falha ou reserva sem elas) não há
  // o que avisar, e o corretor sai da própria reserva.
  const idCorretorDaReserva = texto(r.encontrado.idcorretor);
  const linhas: ReservaCV[] = comissoes.length > 0 ? comissoes : idCorretorDaReserva ? [{ para: "CR", quem: idCorretorDaReserva }] : [];
  const opcoes = { corretorDaReserva: true };
  const idsUsuarios = idsDeUsuarios(linhas, opcoes);
  const idsCorretores = idsDeCorretores(linhas, opcoes);
  if (idsUsuarios.length > 0 || idsCorretores.length > 0) {
    aoProgredir("pessoas");
    // Dados de pagamento: o cadastro de cada pessoa (corretor → /cadastros/corretores; usuário administrativo →
    // /configuracoes/usuariosadm), consultado por id DEPOIS das listas de nome e perfil abaixo.
    const alvos = pessoasDasComissoes(linhas, opcoes);
    // Cadastro de usuários (nome e perfil) e de corretores (nome, CPF, banco, agência, conta), lidos ao mesmo tempo.
    const [resUsuarios, resCorretores] = await Promise.allSettled([
      idsUsuarios.length > 0
        ? busca("usuariosAdm", [{ campo: "idusuario", valor: idsUsuarios.join(","), modo: "em" }], 6, { todos: true })
        : Promise.resolve(null),
      idsCorretores.length > 0
        ? busca("corretores", [{ campo: "idcorretor", valor: idsCorretores.join(","), modo: "em" }], 6, { todos: true })
        : Promise.resolve(null),
    ]);
    if (idsUsuarios.length > 0) {
      if (resUsuarios.status === "fulfilled") {
        usuarios = resUsuarios.value?.encontrados ?? [];
        if (usuarios.length === 0) avisos.push("Não achei os usuários das comissões no cadastro do CV: escolha ou preencha os beneficiários.");
      } else avisos.push("Não consegui ler o cadastro dos usuários no CV: preencha os beneficiários.");
    }
    if (idsCorretores.length > 0) {
      if (resCorretores.status === "fulfilled") {
        corretores = resCorretores.value?.encontrados ?? [];
        if (corretores.length === 0) avisos.push("Não achei o cadastro do corretor no CV: preencha os dados dele.");
      } else avisos.push("Não consegui ler o cadastro do corretor no CV: preencha os dados dele.");
    }
    // Uma pessoa por vez (o CV aceita cerca de 20 consultas por minuto; em paralelo, algumas voltavam recusadas e a
    // pessoa ficava sem dados). Se a consulta falhar, tenta mais uma vez depois de uma pausa.
    let recusadas = 0;
    for (const a of alvos) {
      const consultar = () =>
        ehCorretor(a.para)
          ? busca("corretorCadastro", [], undefined, { parametros: { id: a.quem } })
          : busca("usuarioAdmCadastro", [], undefined, { parametros: { idusuario_cv: a.quem } });
      let consulta: unknown = null;
      try {
        consulta = (await consultar()).consulta ?? null;
      } catch {
        await dormir(ESPERA_NOVA_TENTATIVA_MS);
        try {
          consulta = (await consultar()).consulta ?? null;
        } catch {
          recusadas++;
        }
      }
      const dados = ehCorretor(a.para)
        ? dadosDeCorretor(consulta)
        : dadosDeUsuarioAdm(consulta, usuarios.find((u) => String(u.idusuario ?? u.referencia ?? "") === a.quem));
      if (dados) cadastros[a.chave] = dados;
      brutosCadastros.push(consulta);
    }
    if (recusadas > 0) {
      avisos.push(
        `O CV recusou ${recusadas === 1 ? "a consulta de 1 cadastro" : `a consulta de ${recusadas} cadastros`} (limite de consultas por minuto): busque a reserva de novo daqui a um minuto para trazer os dados bancários.`,
      );
    }
  }
  const pessoas = montarPessoasCV(linhas, usuarios, corretores, cadastros, { corretorDaReserva: true });

  // Gerente: o usuário administrativo do time (Gestão de Times) a que o corretor da reserva pertence.
  const idCorretor = texto(linhas.find((l) => texto(l.para).toUpperCase() === "CR" && texto(l.ativo).toUpperCase() !== "N")?.quem) || texto(r.encontrado.idcorretor);
  if (idCorretor) {
    aoProgredir("pessoas");
    try {
      const time = lerTimeDoCorretor((await busca("timeDoCorretor", [], undefined, { parametros: { idcorretor: idCorretor } })).consulta);
      if (time && !time.encontrado) {
        avisos.push(
          time.incompleto
            ? "Não consegui conferir todos os times no CV para achar o gerente (limite de consultas): busque de novo daqui a um minuto ou escolha o gerente."
            : "O corretor da reserva não está em nenhum time na Gestão de Times do CV: escolha o gerente.",
        );
      } else if (time) {
        const ids = time.usuarios.map((u) => u.idusuario).filter(Boolean);
        let perfis: ReservaCV[] = [];
        if (ids.length > 0) {
          try {
            perfis = (await busca("usuariosAdm", [{ campo: "idusuario", valor: ids.join(","), modo: "em" }], 6, { todos: true })).encontrados ?? [];
          } catch {
            /* sem os perfis, a categoria e o nível do time ainda podem indicar o gerente */
          }
        }
        const gerentes = gerentesDoTime(time, perfis);
        const nomeTime = time.time?.time ?? "";
        // Coordenador do mesmo time (só se existir): recebe o valor fixo do papel de coordenador.
        const coordenador = coordenadoresDoTime(time, perfis)[0];
        if (coordenador && !pessoas.some((p) => p.chave === `UA|${coordenador.idusuario}`)) {
          pessoas.push(pessoaCoordenador(coordenador));
        }
        if (gerentes.length === 0) {
          avisos.push(`O time ${nomeTime ? `"${nomeTime}" ` : ""}do corretor não tem um usuário com perfil de gerente: escolha o gerente.`);
        } else {
          const g = gerentes[0];
          if (!pessoas.some((p) => p.chave === `UA|${g.idusuario}`)) {
            const pessoa = pessoaGerente(g, nomeTime);
            try {
              const consulta = (await busca("usuarioAdmCadastro", [], undefined, { parametros: { idusuario_cv: g.idusuario } })).consulta ?? null;
              const dados = dadosDeUsuarioAdm(consulta, perfis.find((u) => texto(u.idusuario ?? u.referencia) === g.idusuario));
              if (dados) Object.assign(pessoa, mesclarDados(pessoa, dados));
              brutosCadastros.push(consulta);
            } catch {
              /* os dados bancários do gerente ficam para preencher na OS */
            }
            pessoas.push(pessoa);
          }
          if (gerentes.length > 1) {
            avisos.push(`O time${nomeTime ? ` "${nomeTime}"` : ""} tem ${gerentes.length} gerentes (${gerentes.map((x) => x.usuario).join(", ")}): usei ${g.usuario}; confira.`);
          }
        }
      }
    } catch (e) {
      if (e instanceof ErroCV && ["cv_nao_configurado", "cv_credenciais", "cv_endereco", "cv_segredo_invalido"].includes(e.codigo)) throw e;
      avisos.push("Não consegui consultar a Gestão de Times no CV para achar o gerente: escolha ou preencha o gerente.");
    }
  }
  // Quem continua sem conta nem Pix depois de todas as consultas: o aviso diz os nomes para a pessoa saber o que preencher.
  const semPagamento = pessoas.filter((p) => !p.conta && !p.pix).map((p) => p.nome || p.perfil || p.descricao || p.para);
  if (semPagamento.length > 0) {
    avisos.push(`O CV não trouxe os dados bancários de ${semPagamento.join(", ")}: preencha na OS uma vez (ficam salvos para as próximas).`);
  }

  const venda = mapearReserva(r.encontrado, unidade, condicoes);

  // SPE do empreendimento (razão social, CNPJ e endereço do rodapé da OS), pelo cadastro de empreendimentos e de empresas do CV.
  let spe: DadosDaSPE | null = null;
  try {
    const idEmp = texto(r.encontrado.idempreendimento) || "0";
    const [empreendimentos, empresas] = await Promise.all([
      busca("empreendimentoCadastro", [], undefined, { parametros: { id: idEmp } }),
      busca("empresaCadastro", [], undefined, { parametros: { id: idEmp } }),
    ]);
    spe = speDoEmpreendimento(empreendimentos.consulta, empresas.consulta, { idempreendimento: r.encontrado.idempreendimento, nome: r.encontrado.empreendimento });
  } catch (e) {
    if (e instanceof ErroCV && ["cv_nao_configurado", "cv_credenciais", "cv_endereco", "cv_segredo_invalido"].includes(e.codigo)) throw e;
  }
  if (spe) {
    for (const campo of ["razaoSocial", "cnpj", "endereco"] as const) {
      if (spe[campo]) {
        venda.campos[campo] = spe[campo];
        venda.doCV.push(campo);
      }
    }
    if (!spe.cnpj) avisos.push("O CV não tem o CNPJ da SPE deste empreendimento: preencha o CNPJ na OS.");
  } else {
    avisos.push("Não consegui ler a SPE do empreendimento no CV: preencha a razão social, o CNPJ e o endereço na OS.");
  }
  return {
    achou: true,
    mensagem: "",
    venda,
    reserva: r.encontrado,
    avisos: [...avisos, ...venda.avisos],
    pessoas,
    brutos: { reserva: r.encontrado, condicoes: condicoes ?? [], comissoes, usuarios, corretores, cadastros: brutosCadastros },
  };
}

