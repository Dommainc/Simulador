/**
 * Parâmetros que antes ficavam no código e agora são configurados na tela /configuracoes (tabela `configuracoes`, chave/valor).
 * Os valores `padrao` são o que vale quando nada foi salvo: mantêm o comportamento anterior (exceto o ERP, que passa a ser "não").
 */
export type TipoParametro = "texto" | "numero" | "sim_nao" | "dinheiro" | "opcoes" | "dia" | "percentual";
export type GrupoParametros = "cv" | "sienge" | "fixos";

export type DefParametro = {
  chave: string;
  rotulo: string;
  ajuda: string;
  padrao: string;
  tipo: TipoParametro;
  opcoes?: { valor: string; rotulo: string }[];
};

const SIM_NAO = [
  { valor: "sim", rotulo: "Sim" },
  { valor: "nao", rotulo: "Não" },
];

export const PARAMETROS: Record<GrupoParametros, DefParametro[]> = {
  cv: [
    { chave: "cv_tipo_valor", rotulo: "Tipo de valor", ajuda: "Código do CV para “Valor” (V).", padrao: "V", tipo: "texto" },
    { chave: "cv_pagamento_tipo", rotulo: "Pagamento por", ajuda: "Código do CV para “Valor do contrato” (VGV).", padrao: "VGV", tipo: "texto" },
    { chave: "cv_juros", rotulo: "Calcular com juros", ajuda: "Se a comissão leva juros da condição.", padrao: "nao", tipo: "sim_nao", opcoes: SIM_NAO },
    { chave: "cv_para_pagamento", rotulo: "Pagamento para", ajuda: "Código do CV (DU = dias úteis).", padrao: "DU", tipo: "texto" },
    { chave: "cv_enviar_pagadoria", rotulo: "Enviar para pagadoria", ajuda: "Pela Domma, sempre “Não”.", padrao: "nao", tipo: "sim_nao", opcoes: SIM_NAO },
    { chave: "cv_forma_pagamento", rotulo: "Forma de pagamento", ajuda: "Código do CV (PI12 = Pix).", padrao: "PI12", tipo: "texto" },
    { chave: "cv_paga_condicao", rotulo: "Paga pela condição da reserva", ajuda: "Pago junto com as parcelas da condição.", padrao: "sim", tipo: "sim_nao", opcoes: SIM_NAO },
    { chave: "cv_retirar_subtotal", rotulo: "Retirar do subtotal", ajuda: "No CV é o campo “contrato”.", padrao: "sim", tipo: "sim_nao", opcoes: SIM_NAO },
    { chave: "cv_indexador", rotulo: "Indexador da comissão (Sienge)", ajuda: "Número do indexador Real no CV.", padrao: "1", tipo: "numero" },
    {
      chave: "cv_enviar_erp",
      rotulo: "Enviar ao ERP",
      ajuda: "Deixe em “Não”: os títulos vão ao Sienge pelo Domma Pay. Em “Sim”, o CV pode mandar a mesma comissão ao módulo de comissões do Sienge.",
      padrao: "nao",
      tipo: "sim_nao",
      opcoes: SIM_NAO,
    },
  ],
  sienge: [
    {
      chave: "sienge_pagadora_imob",
      rotulo: "Quem paga as regras IMOB",
      ajuda: "A empresa devedora do título das comissões do canal imob.",
      padrao: "spe",
      tipo: "opcoes",
      opcoes: [
        { valor: "spe", rotulo: "SPE do empreendimento" },
        { valor: "mad", rotulo: "MAD" },
      ],
    },
    {
      chave: "sienge_pagadora_house",
      rotulo: "Quem paga as regras HOUSE",
      ajuda: "A empresa devedora do título das comissões do canal house (inclui o corretor house).",
      padrao: "mad",
      tipo: "opcoes",
      opcoes: [
        { valor: "mad", rotulo: "MAD" },
        { valor: "spe", rotulo: "SPE do empreendimento" },
      ],
    },
    {
      chave: "sienge_envio_automatico",
      rotulo: "Envio automático ao gerar a OS",
      ajuda: "Chave geral. Desligada, nada é enviado ao Sienge automaticamente, mesmo com regras liberadas. Cada regra tem o seu interruptor.",
      padrao: "nao",
      tipo: "sim_nao",
      opcoes: SIM_NAO,
    },
    {
      chave: "sienge_dia_pagamento",
      rotulo: "Dia do pagamento da comissão",
      ajuda: "Dia do mês seguinte à venda que vira o vencimento do título (1 a 28). Uma regra pode ter o seu próprio dia.",
      padrao: "10",
      tipo: "dia",
    },
    {
      chave: "sienge_robo_substituicao",
      rotulo: "Robô de substituição da PRC",
      ajuda: "Depois que a NF é criada, o robô baixa a PRC por substituição no Sienge. Em teste seco, ele preenche a tela sem efetuar a baixa.",
      padrao: "desligado",
      tipo: "opcoes",
      opcoes: [
        { valor: "desligado", rotulo: "Desligado" },
        { valor: "teste_seco", rotulo: "Teste seco" },
        { valor: "ligado", rotulo: "Ligado" },
      ],
    },
  ],
  fixos: [
    { chave: "fixo_valor_coordenador", rotulo: "Valor do coordenador do time", ajuda: "Valor fixo pago ao coordenador do time do corretor.", padrao: "20000", tipo: "dinheiro" },
    { chave: "fixo_valor_gerente_treinamento", rotulo: "Valor do gerente de treinamento e cultura", ajuda: "Valor fixo, além do gerente do time.", padrao: "30000", tipo: "dinheiro" },
    { chave: "fixo_diretor_house_para", rotulo: "Diretor(a) House: tipo no CV", ajuda: "Código do `para` no CV (UA = usuário administrativo).", padrao: "UA", tipo: "texto" },
    { chave: "fixo_diretor_house_quem", rotulo: "Diretor(a) House: código de usuário no CV", ajuda: "ID do usuário no CV (campo `quem` da comissão).", padrao: "137", tipo: "numero" },
    { chave: "fixo_diretor_vendas_para", rotulo: "Diretor(a) de Vendas: tipo no CV", ajuda: "Código do `para` no CV (UA = usuário administrativo).", padrao: "UA", tipo: "texto" },
    { chave: "fixo_diretor_vendas_quem", rotulo: "Diretor(a) de Vendas: código de usuário no CV", ajuda: "ID do usuário no CV (campo `quem` da comissão).", padrao: "44", tipo: "numero" },
    { chave: "fixo_gerente_treinamento_para", rotulo: "Gerente de treinamento: tipo no CV", ajuda: "Código do `para` no CV (UA = usuário administrativo).", padrao: "UA", tipo: "texto" },
    { chave: "fixo_gerente_treinamento_quem", rotulo: "Gerente de treinamento: código de usuário no CV", ajuda: "ID do usuário no CV (campo `quem` da comissão).", padrao: "165", tipo: "numero" },
    { chave: "fixo_diretor_house_pct", rotulo: "Diretor(a) House: % sobre a venda", ajuda: "Percentual pago a cada venda da regra House. Sai da regra, então não é pago em dobro.", padrao: "0.55", tipo: "percentual" },
    { chave: "fixo_diretor_vendas_pct", rotulo: "Diretor(a) de Vendas: % sobre a venda", ajuda: "Percentual pago a cada venda, nas regras House e IMOB (mob incluído).", padrao: "0.3", tipo: "percentual" },
    { chave: "fixo_coordenador_imob_para", rotulo: "Coordenador do canal IMOB: tipo no CV", ajuda: "Código do `para` no CV (UA = usuário administrativo).", padrao: "UA", tipo: "texto" },
    { chave: "fixo_coordenador_imob_quem", rotulo: "Coordenador do canal IMOB: código de usuário no CV", ajuda: "Lucas Sousa da Silva (2584). Substitui o coordenador do time nas regras IMOB.", padrao: "2584", tipo: "numero" },
    { chave: "fixo_coordenador_imob_pct", rotulo: "Coordenador do canal IMOB: % sobre a venda", ajuda: "Percentual pago a cada venda da regra IMOB (mob incluído).", padrao: "0.15", tipo: "percentual" },
  ],
};

export const TODAS_AS_DEFINICOES: DefParametro[] = Object.values(PARAMETROS).flat();

/** Mensagem de erro do valor, ou null se estiver válido. Vazio só vale para texto; os demais usam o padrão. */
export function validarParametro(def: DefParametro, valor: string): string | null {
  const v = valor.trim();
  switch (def.tipo) {
    case "texto":
      return v === "" ? "Preencha este campo." : /^[\x21-\x7E]+$/.test(v) ? null : "Use só letras, números e símbolos, sem espaços.";
    case "numero":
      return /^\d+$/.test(v) && Number(v) > 0 ? null : "Informe um número inteiro maior que zero.";
    case "dinheiro":
      return /^\d+$/.test(v) && Number(v) >= 0 ? null : "Informe um valor válido.";
    case "percentual":
      return /^\d+([.,]\d{1,4})?$/.test(v) && Number(v.replace(",", ".")) > 0 ? null : "Informe um percentual, por exemplo 0,55.";
    case "sim_nao":
      return v === "sim" || v === "nao" ? null : "Escolha Sim ou Não.";
    case "dia":
      return /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= 28 ? null : "Informe um dia de 1 a 28.";
    case "opcoes":
      return def.opcoes?.some((o) => o.valor === v) ? null : "Escolha uma das opções.";
  }
}

/** Valores salvos sobre os padrões; o que faltar ou vier vazio usa o padrão. */
export function comPadroes(grupo: GrupoParametros, salvos: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(PARAMETROS[grupo].map((d) => [d.chave, (salvos[d.chave] ?? "").trim() === "" ? d.padrao : (salvos[d.chave] as string).trim()]));
}

// ---- Leitura tipada ---------------------------------------------------------------------------------------------

export type EnvioCV = {
  tipoValor: string;
  comissaoPagamentoTipo: string;
  comissaoJuros: boolean;
  paraPagamento: string;
  enviarPagadoria: boolean;
  formaPagamento: string;
  pagoPelaCondicaoReserva: boolean;
  contrato: boolean;
  idindexadorSiengeComissao: number;
  enviarErp: boolean;
};

const sim = (v: string) => v === "sim";

export function envioCVDe(salvos: Record<string, string | undefined> = {}): EnvioCV {
  const v = comPadroes("cv", salvos);
  return {
    tipoValor: v.cv_tipo_valor,
    comissaoPagamentoTipo: v.cv_pagamento_tipo,
    comissaoJuros: sim(v.cv_juros),
    paraPagamento: v.cv_para_pagamento,
    enviarPagadoria: sim(v.cv_enviar_pagadoria),
    formaPagamento: v.cv_forma_pagamento,
    pagoPelaCondicaoReserva: sim(v.cv_paga_condicao),
    contrato: sim(v.cv_retirar_subtotal),
    idindexadorSiengeComissao: Number(v.cv_indexador),
    enviarErp: sim(v.cv_enviar_erp),
  };
}

export type Fixos = {
  valorCoordenadorCentavos: number;
  valorGerenteTreinamentoCentavos: number;
  diretorHouse: { para: string; quem: string };
  diretorVendas: { para: string; quem: string };
  gerenteTreinamento: { para: string; quem: string };
  /** Percentuais em pontos percentuais (0.55 = 0,55%). */
  diretorHousePct: number;
  diretorVendasPct: number;
  coordenadorImob: { para: string; quem: string; pct: number };
};

export function fixosDe(salvos: Record<string, string | undefined> = {}): Fixos {
  const v = comPadroes("fixos", salvos);
  return {
    valorCoordenadorCentavos: Number(v.fixo_valor_coordenador),
    valorGerenteTreinamentoCentavos: Number(v.fixo_valor_gerente_treinamento),
    diretorHouse: { para: v.fixo_diretor_house_para, quem: v.fixo_diretor_house_quem },
    diretorVendas: { para: v.fixo_diretor_vendas_para, quem: v.fixo_diretor_vendas_quem },
    gerenteTreinamento: { para: v.fixo_gerente_treinamento_para, quem: v.fixo_gerente_treinamento_quem },
    diretorHousePct: Number(v.fixo_diretor_house_pct.replace(",", ".")),
    diretorVendasPct: Number(v.fixo_diretor_vendas_pct.replace(",", ".")),
    coordenadorImob: { para: v.fixo_coordenador_imob_para, quem: v.fixo_coordenador_imob_quem, pct: Number(v.fixo_coordenador_imob_pct.replace(",", ".")) },
  };
}

export const ENVIO_CV_PADRAO: EnvioCV = envioCVDe();
export const FIXOS_PADRAO: Fixos = fixosDe();

const nomeSimNao = (b: boolean) => (b ? "Sim" : "Não");

/** Resumo do formato de cada comissão enviada ao CV, para mostrar na tela de envio. */
export function descreverEnvioCV(e: EnvioCV): string {
  return [
    "Tipo: Comissão",
    `Tipo de valor: ${e.tipoValor}`,
    `Pagamento por: ${e.comissaoPagamentoTipo}`,
    `Calcular com juros: ${nomeSimNao(e.comissaoJuros)}`,
    `Enviar para pagadoria: ${nomeSimNao(e.enviarPagadoria)}`,
    `Forma de pagamento: ${e.formaPagamento}`,
    `Paga pela condição da reserva: ${nomeSimNao(e.pagoPelaCondicaoReserva)}`,
    `Retirar do subtotal: ${nomeSimNao(e.contrato)}`,
    `Indexador (Sienge): ${e.idindexadorSiengeComissao}`,
    `Enviar ao ERP: ${nomeSimNao(e.enviarErp)}`,
  ].join(" · ");
}
