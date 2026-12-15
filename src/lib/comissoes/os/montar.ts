import { calcular } from "@/lib/comissoes/motor/calcular";
import type { Regra, TipoRegra } from "@/lib/comissoes/motor/tipos";
import { rotuloPapel } from "@/lib/comissoes/regras/papeis";
import type { Configuracoes } from "@/lib/comissoes/regras/repositorio";
import { apenasDigitos, normalizar, vendaChave } from "./chave";
import { aplicarCadastro, type CadastroPessoa } from "@/lib/comissoes/beneficiarios/completar";
import { CAMPOS_PESSOA, type AjusteBeneficiario, type BeneficiarioOS, type Campo, type DadosOS, type Pessoa, type PessoaDados, type SpeOS, type VendaOS } from "./tipos";

export type EntradaOS = {
  tipo: TipoRegra;
  regra: Regra;
  venda: VendaOS;
  /** Pessoas por papel. Cada pessoa de um papel recebe o valor inteiro do papel (ex.: dois coordenadores). */
  pessoas: Record<string, Pessoa[]>;
  ajustes: AjusteBeneficiario[];
  /** Cadastro de beneficiários (Pix e dados de pagamento); completa as pessoas depois das correções salvas. */
  cadastros?: CadastroPessoa[];
  config: Configuracoes;
  /** Usar os valores das regras de comissão da reserva no CV (por pessoa e do destinatário principal). */
  valoresDoCV?: boolean;
  /** Valor do destinatário principal segundo o CV (corretor ou imobiliária). */
  principalCvCentavos?: number | null;
  /** Valores alterados à mão, em centavos, por `papel:índice` (índice da pessoa dentro do papel). Valem mais que a regra e o CV. */
  valoresEditados?: Record<string, number>;
  spe: SpeOS;
};

/** Chave do valor editado de uma pessoa: o papel e a posição dela dentro do papel (o principal é sempre posição 0). */
export const chaveValor = (papel: string, indice: number) => `${papel}:${indice}`;

/** Papéis que o modelo de OS chama de "bonificação" em vez de "comissão". */
const PAPEIS_BONIFICACAO = new Set(["gerenciaDomma", "coordenador"]);

const vazio = (): Campo => ({ valor: "", origem: "manual" });

export function pessoaVazia(): Pessoa {
  return Object.fromEntries(CAMPOS_PESSOA.map((c) => [c, vazio()])) as PessoaDados;
}

/** Aplica as correções salvas para o CPF/CNPJ da pessoa, marcando os campos como editados. */
export function aplicarAjustes(pessoa: Pessoa, ajustes: AjusteBeneficiario[], cadastros: CadastroPessoa[] = []): Pessoa {
  return aplicarCadastro(aplicarCorrecoes(pessoa, ajustes), cadastros);
}

function aplicarCorrecoes(pessoa: Pessoa, ajustes: AjusteBeneficiario[]): Pessoa {
  let doc = apenasDigitos(pessoa.documento.valor);
  const resultado = { ...pessoa };
  // O cadastro do CV nem sempre traz o CPF: nesse caso acha a pessoa pelo nome já salvo numa OS anterior.
  if (!doc && pessoa.nome.valor.trim()) {
    const nome = normalizar(pessoa.nome.valor);
    const salvo = ajustes.find((a) => a.campo === "nome" && normalizar(a.valor) === nome);
    if (salvo) {
      doc = apenasDigitos(salvo.documento);
      resultado.documento = { valor: doc, origem: "editado" };
    }
  }
  if (!doc) return pessoa;
  for (const a of ajustes) {
    if (apenasDigitos(a.documento) === doc) resultado[a.campo] = { valor: a.valor, origem: "editado" };
  }
  return resultado;
}

function escolherPrincipal(regra: Regra, comissoes: Map<string, number>): string {
  if (comissoes.has("imobiliaria")) return "imobiliaria";
  if (comissoes.has("corretor")) return "corretor";
  return [...comissoes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? regra.papeis[0]?.papel ?? "";
}

/** Papel que recebe pela nota fiscal (destinatário principal): imobiliária no canal imob, corretor no house. */
export function papelPrincipalDaRegra(regra: Regra): string {
  const papeis = regra.papeis.map((p) => p.papel);
  if (papeis.includes("imobiliaria")) return "imobiliaria";
  if (papeis.includes("corretor")) return "corretor";
  return papeis[0] ?? "";
}

export function montarDadosOS(e: EntradaOS): DadosOS {
  const v = e.venda;
  const calculo = calcular(
    {
      canal: v.canal,
      valorAtoCentavos: v.valorAtoCentavos.valor,
      valorUnidadeCentavos: v.valorUnidadeCentavos.valor,
      descontoCentavos: v.descontoCentavos.valor,
      valorVendaCentavos: v.valorVendaCentavos.valor,
      dataVenda: v.dataVenda,
      empreendimentoChave: v.empreendimentoChave,
    },
    e.regra,
  );

  const comissoes = new Map(calculo.porPapel.map((p) => [p.papel, p.comissaoCentavos]));
  const principal = escolherPrincipal(e.regra, comissoes);

  // Quem recebe o valor principal: a pessoa informada/vinda do CV; sem ela, o nome que está na venda (corretor ou imobiliária).
  const nomeNaVenda = principal === "corretor" ? v.corretor : principal === "imobiliaria" ? v.imobiliaria : null;
  const pessoaPrincipal = e.pessoas[principal]?.[0] ?? pessoaVazia();
  const principalPessoa = aplicarAjustes(!pessoaPrincipal.nome.valor && nomeNaVenda?.valor ? { ...pessoaPrincipal, nome: nomeNaVenda } : pessoaPrincipal, e.ajustes, e.cadastros);

  const usarCV = e.valoresDoCV === true;
  const editados = e.valoresEditados ?? {};
  const principalRegra = comissoes.get(principal) ?? 0;
  const principalEditado = editados[chaveValor(principal, 0)];
  const principalValor = principalEditado !== undefined ? principalEditado : usarCV && e.principalCvCentavos != null ? e.principalCvCentavos : principalRegra;

  const beneficiarios: BeneficiarioOS[] = [];
  const semComissaoNoCV: DadosOS["semComissaoNoCV"] = [];
  // Um papel pode aparecer mais de uma vez na regra (ex.: dois coordenadores, cada um com a sua taxa).
  // Com várias linhas do mesmo papel, a linha k recebe a k-ésima pessoa desse papel (e não a lista toda).
  const quantasLinhas = new Map<string, number>();
  for (const x of calculo.porPapel) quantasLinhas.set(x.papel, (quantasLinhas.get(x.papel) ?? 0) + 1);
  const linhaDoPapel = new Map<string, number>();
  for (const { papel, comissaoCentavos } of calculo.porPapel) {
    const k = linhaDoPapel.get(papel) ?? 0;
    linhaDoPapel.set(papel, k + 1);
    if (papel === principal || comissaoCentavos <= 0) continue;
    const todas = e.pessoas[papel] ?? [];
    const lista = (quantasLinhas.get(papel) ?? 1) > 1 ? todas.slice(k, k + 1) : todas;
    const indiceBase = (quantasLinhas.get(papel) ?? 1) > 1 ? k : 0;
    // Com os valores do CV, o papel que o CV não paga nesta reserva não vira bloco (fica na lista de "sem comissão no CV").
    if (usarCV && lista.length === 0) {
      semComissaoNoCV.push({ papel, rotulo: rotuloPapel(papel), valorRegraCentavos: comissaoCentavos });
      continue;
    }
    (lista.length ? lista : [pessoaVazia()]).forEach((p, indiceNaLista) => {
      const indice = indiceBase + indiceNaLista;
      const editado = editados[chaveValor(papel, indice)];
      beneficiarios.push({
        ...aplicarAjustes(p, e.ajustes, e.cadastros),
        papel,
        rotulo: rotuloPapel(papel),
        tipoValor: PAPEIS_BONIFICACAO.has(papel) ? "Bonificação" : "Comissão",
        valorCentavos: editado !== undefined ? editado : p.valorFixoCentavos ?? (usarCV && p.valorCvCentavos != null ? p.valorCvCentavos : comissaoCentavos),
        valorRegraCentavos: comissaoCentavos,
        ...(editado !== undefined ? { editado: true } : {}),
      });
    });
  }

  // Valor fixo fora da regra (ex.: coordenador do time): entra com o valor dele, sem depender do cálculo nem do CV.
  const daRegra = new Set(calculo.porPapel.map((x) => x.papel));
  for (const [papel, lista] of Object.entries(e.pessoas)) {
    if (daRegra.has(papel)) continue;
    lista.forEach((p, indice) => {
      if (p.valorFixoCentavos == null) return;
      const editado = editados[chaveValor(papel, indice)];
      beneficiarios.push({
        ...aplicarAjustes(p, e.ajustes, e.cadastros),
        papel,
        rotulo: rotuloPapel(papel),
        tipoValor: "Comissão",
        valorCentavos: editado !== undefined ? editado : p.valorFixoCentavos,
        // Valor fixo é o valor de referência dele: o envio ao CV usa esse valor.
        valorRegraCentavos: p.valorFixoCentavos,
        ...(editado !== undefined ? { editado: true } : {}),
      });
    });
  }

  // Com os valores do CV, quem o CV paga mas a regra Domma não prevê (ex.: outro corretor) também vira bloco.
  if (usarCV) {
    for (const [papel, lista] of Object.entries(e.pessoas)) {
      if (daRegra.has(papel)) continue;
      lista.forEach((p, indice) => {
        if (p.valorCvCentavos == null) return;
        if (p.valorFixoCentavos != null) return;
        const editado = editados[chaveValor(papel, indice)];
        beneficiarios.push({
          ...aplicarAjustes(p, e.ajustes, e.cadastros),
          papel,
          rotulo: rotuloPapel(papel),
          tipoValor: "Comissão",
          valorCentavos: editado !== undefined ? editado : p.valorCvCentavos,
          valorRegraCentavos: 0,
          ...(editado !== undefined ? { editado: true } : {}),
        });
      });
    }
  }

  return {
    tipo: e.tipo,
    titulo: e.tipo === "premio" ? "Liberação de Prêmio" : "Liberação de Comissão",
    vendaChave: vendaChave(v.empreendimento.valor, v.bloco.valor, v.unidade.valor),
    cabecalho: {
      diretorVendas: e.config.diretor_vendas,
      diretorFinanceiro: e.config.diretor_financeiro,
    },
    venda: v,
    regra: { id: e.regra.id, nome: e.regra.nome },
    calculo,
    principal: {
      papel: principal,
      rotulo: rotuloPapel(principal),
      valorCentavos: principalValor,
      valorRegraCentavos: principalRegra,
      ...(principalEditado !== undefined ? { editado: true } : {}),
    },
    principalPessoa,
    beneficiarios,
    semComissaoNoCV,
    valoresDoCV: usarCV,
    totalCentavos: principalValor + beneficiarios.reduce((soma, b) => soma + b.valorCentavos, 0),
    spe: e.spe,
    aviso: e.config.aviso,
  };
}
