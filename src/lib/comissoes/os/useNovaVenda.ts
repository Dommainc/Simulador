import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { buscarOSAtiva, cancelarOS, emitirOS, enviarPDF, type OrdemServico } from "@/lib/comissoes/os/emissao";
import { gerarOS } from "@/lib/comissoes/os/gerar";
import type { TipoRegra } from "@/lib/comissoes/motor/tipos";
import type { ResultadoVenda } from "@/lib/comissoes/cv/cliente";
import type { CampoCV } from "@/lib/comissoes/cv/mapear";
import { listarBeneficiarios } from "@/lib/comissoes/beneficiarios/repositorio";
import { ehGerenteTreinamento, PAPEL_GERENTE_TREINAMENTO, pessoaDeBeneficiario, pessoaFixa, pessoaGerenteTreinamento } from "@/lib/comissoes/os/fixos";
import { FIXOS_PADRAO } from "@/lib/comissoes/config/definicoes";
import { lerFixos } from "@/lib/comissoes/config/repositorio";
import { aplicarPapeisFixos } from "@/lib/comissoes/os/papeisFixos";
import { atribuirPapeis, pessoaDoCV, valorPrincipalDoCV, type PessoaCV } from "@/lib/comissoes/cv/pessoas";
import type { ReservaCV } from "@/lib/comissoes/cv/mapear";
import { listarAjustes, salvarAjustes } from "@/lib/comissoes/os/ajustes";
import { enviarPRCsDaOS, type EnvioPRC } from "@/lib/comissoes/sienge/envioOS";
import { lerRascunho, limparRascunho, salvarRascunho, temConteudo, type EstadoBusca } from "@/lib/comissoes/os/rascunho";
import { normalizar } from "@/lib/comissoes/os/chave";import { entradaDoFormulario, formularioVazio, type FormularioOS } from "@/lib/comissoes/os/formulario";
import { montarDadosOS, papelPrincipalDaRegra, pessoaVazia } from "@/lib/comissoes/os/montar";
import { listarPendencias } from "@/lib/comissoes/os/pendencias";
import { comValor, reindexarAoRemover, semValoresDoPapel } from "@/lib/comissoes/os/valores";
import { CAMPOS_PESSOA, type BeneficiarioOS, type CampoPessoa, type Origem, type Pessoa, type PessoaDados } from "@/lib/comissoes/os/tipos";
import { lerConfiguracoes, listarRegras, type Configuracoes } from "@/lib/comissoes/regras/repositorio";
import { mensagemDeErro, regrasCandidatas, sugerirRegraPorImobiliaria } from "@/lib/comissoes/regras/regras";

const hoje = () => new Date().toISOString().slice(0, 10);
const CONFIG_VAZIA: Configuracoes = { diretor_vendas: "", diretor_financeiro: "", aviso: "" };

export function useNovaVenda() {
  // "admin" no Domma Pay = quem envia ao CV e ao Sienge; aqui, a permissão comissoes.enviar.
  const { enviar: admin, email: emailAcesso } = useAcessoComissoes();
  const qc = useQueryClient();
  const tipoPadrao: TipoRegra = "comissao";

  const regrasQ = useQuery({ queryKey: ["regras"], queryFn: listarRegras });
  const configQ = useQuery({ queryKey: ["configuracoes"], queryFn: lerConfiguracoes });
  const ajustesQ = useQuery({ queryKey: ["ajustes"], queryFn: listarAjustes });
  const cadastrosQ = useQuery({ queryKey: ["beneficiarios"], queryFn: listarBeneficiarios });
  // Base de beneficiários cadastrados no simulador (só os ativos), para preencher quem está sem nome.
  const beneficiariosCadastrados = (cadastrosQ.data ?? []).filter((x) => x.ativo);
  // Valores fixos e vínculo dos diretores no CV: vêm de Configurações (sem nada salvo, valem os padrões).
  const fixosQ = useQuery({ queryKey: ["fixos"], queryFn: lerFixos });
  const fixos = fixosQ.data ?? FIXOS_PADRAO;
  const codigosFixos = useMemo(() => ({ diretor: fixos.diretorHouse, diretorVendas: fixos.diretorVendas }), [fixos]);

  // Rascunho guardado no navegador: voltar à tela (ou recarregar) retoma de onde parou.
  const email = emailAcesso;
  const [rascunho] = useState(() => lerRascunho(email));
  const [restaurado, setRestaurado] = useState<number | null>(rascunho ? rascunho.salvoEm : null);
  const [confirmandoDescarte, setConfirmandoDescarte] = useState(false);
  const [versaoBusca, setVersaoBusca] = useState(0);
  const [estadoBusca, setEstadoBusca] = useState<EstadoBusca | null>(rascunho?.busca ?? null);

  const [f, setF] = useState<FormularioOS>(() => rascunho?.f ?? formularioVazio(tipoPadrao));
  // Campos preenchidos pelo CV (e os calculados a partir dele). Editar um campo tira a etiqueta.
  const [doCV, setDoCV] = useState<{ cv: Set<string>; calculados: Set<string> }>(() => ({
    cv: new Set(rascunho?.doCV.cv ?? []),
    calculados: new Set(rascunho?.doCV.calculados ?? []),
  }));
  const set = <K extends keyof FormularioOS>(k: K, v: FormularioOS[K]) => {
    setF((a) => ({ ...a, [k]: v }));
    setDoCV((d) => ({ cv: new Set([...d.cv].filter((c) => c !== k)), calculados: new Set([...d.calculados].filter((c) => c !== k)) }));
  };
  // Pessoas da Domma que o CV indica para esta reserva (usuário administrativo, coordenador do produto).
  const [pessoasCV, setPessoasCV] = useState<PessoaCV[]>(() => rascunho?.pessoasCV ?? []);
  // Regras de comissão da reserva no CV (valores por pessoa) e se a OS usa esses valores ou os da regra Domma.
  const [comissoesCV, setComissoesCV] = useState<ReservaCV[]>(() => rascunho?.comissoesCV ?? []);
  const [usarValoresCV, setUsarValoresCV] = useState(() => rascunho?.usarValoresCV ?? true);
  const origemDe = (campo: CampoCV): Origem | undefined => (doCV.calculados.has(campo) ? "calculado" : doCV.cv.has(campo) ? "cv" : undefined);

  function aplicarVendaDoCV(r: ResultadoVenda) {
    if (!r.venda) return;
    // Uma nova venda do CV substitui os beneficiários preenchidos antes.
    setF((a) => ({ ...formularioVazio(a.tipo), vendaPorSeries: false, ...r.venda!.campos }));
    setPessoasCV(r.pessoas ?? []);
    setComissoesCV(r.brutos?.comissoes ?? []);
    setUsarValoresCV(true);
    setDoCV({ cv: new Set(r.venda.doCV), calculados: new Set(r.venda.calculados) });
  }
  const [editando, setEditando] = useState<{ papel: string; indice: number; titulo: string; pessoa: Pessoa } | null>(null);
  const [baixando, setBaixando] = useState(false);
  const [gerando, setGerando] = useState(false);
  const [duplicada, setDuplicada] = useState<OrdemServico | null>(null);
  // OS gerada por último nesta tela: permite enviar ao Sienge logo depois, mesmo com o formulário já limpo.
  const [osRecente, setOsRecente] = useState<OrdemServico | null>(null);
  // Se a geração em curso também cria as PRCs (botão "Gerar OS e enviar PRC"), e o resultado desse envio.
  const enviarPRCRef = useRef(false);
  const [resultadoPRC, setResultadoPRC] = useState<EnvioPRC | null>(null);

  const candidatas = useMemo(
    () =>
      // Todas as regras vigentes (IMOB e HOUSE): o canal da venda segue a regra escolhida.
      regrasCandidatas(regrasQ.data ?? [], {
        tipo: f.tipo,
        empreendimentoChave: normalizar(f.empreendimento) || null,
        data: f.dataVenda || hoje(),
      }),
    [regrasQ.data, f.tipo, f.empreendimento, f.dataVenda],
  );
  // Sem escolha do usuário: a regra única, ou a que leva o nome da imobiliária que o CV trouxe (ex.: Patrimóvel). Nenhuma é padrão.
  const escolhida = candidatas.find((r) => r.id === f.regraId);
  const sugerida = escolhida ? undefined : sugerirRegraPorImobiliaria(candidatas, f.imobiliaria);
  const regraGravada = escolhida ?? (candidatas.length === 1 ? candidatas[0] : sugerida);
  // Diretor(a) House, diretor(a) de vendas e coordenador IMOB vêm do painel (Valores fixos), não da regra gravada.
  const regra = useMemo(() => (regraGravada ? aplicarPapeisFixos(regraGravada, fixos) : regraGravada), [regraGravada, fixos]);
  const canal = regra?.canal ?? f.canal;

  // Papéis que a pessoa tirou desta OS: saem do cálculo (a Domma fica com o que sobra) e do PDF.
  const excluidos = f.excluidos ?? [];
  const regraEfetiva = useMemo(
    () => (regra && excluidos.length > 0 ? { ...regra, papeis: regra.papeis.filter((p) => !excluidos.includes(p.papel)) } : regra),
    [regra, excluidos],
  );

  // Beneficiários: o que o usuário digitou vale mais; senão, a pessoa que o CV indica para o papel.
  const doCVPorPapel = useMemo(() => (regra ? atribuirPapeis(pessoasCV, regra.papeis.map((p) => p.papel)) : {}), [pessoasCV, regra]);
  const pessoasEfetivas = useMemo(() => {
    const resultado: Record<string, Pessoa[]> = {};
    for (const papel of new Set([...Object.keys(doCVPorPapel), ...Object.keys(f.pessoas)])) {
      if (excluidos.includes(papel)) continue;
      if (f.pessoas[papel]?.length) resultado[papel] = f.pessoas[papel];
      else {
        // Diretor(a) House e Diretor(a) de Vendas são sempre os mesmos; os demais vêm do CV.
        const fixa = regra?.papeis.some((p) => p.papel === papel) ? pessoaFixa(papel, pessoasCV, pessoaDoCV, codigosFixos) : null;
        // O valor que o CV paga a esse papel (se pagar) continua valendo, mesmo que a pessoa seja a fixa.
        // O gerente de treinamento (valor fixo) tem papel próprio: aqui o gerente é o do time do corretor.
        const doCV = papel === "gerente" ? (doCVPorPapel[papel] ?? []).filter((p) => !ehGerenteTreinamento(p.nome)) : (doCVPorPapel[papel] ?? []);
        resultado[papel] = fixa ? [{ ...fixa, valorCvCentavos: fixa.valorCvCentavos ?? doCVPorPapel[papel]?.[0]?.valorCentavos ?? null }] : doCV.map(pessoaDoCV);
      }
    }
    // Gerente de treinamento e cultura (valor fixo): em toda OS cuja regra tem gerente, além do gerente do time.
    // Só na regra HOUSE: na IMOB o gerente de treinamento não entra.
    if (regra?.canal === "house" && regra.papeis.some((p) => p.papel === "gerente") && !excluidos.includes(PAPEL_GERENTE_TREINAMENTO)) {
      const editada = f.pessoas[PAPEL_GERENTE_TREINAMENTO];
      // O que a pessoa digitou nesta OS vale mais, mas o valor continua fixo.
      resultado[PAPEL_GERENTE_TREINAMENTO] = editada?.length ? editada.map((p) => ({ ...p, valorFixoCentavos: p.valorFixoCentavos ?? fixos.valorGerenteTreinamentoCentavos })) : [pessoaGerenteTreinamento(pessoasCV, pessoaDoCV, fixos.valorGerenteTreinamentoCentavos, fixos.gerenteTreinamento)];
    }
    // Coordenador do time do corretor (CV): recebe o valor fixo de coordenador, se o time tiver um.
    const coordenadorCV = pessoasCV.find((p) => /coordenad/i.test(p.perfil));
    if (coordenadorCV && regra?.canal !== "imob" && !excluidos.includes("coordenador") && !f.pessoas.coordenador?.length) {
      resultado.coordenador = [{ ...pessoaDoCV(coordenadorCV), valorFixoCentavos: fixos.valorCoordenadorCentavos }];
    }
    // IMOB: o coordenador do canal é sempre o do painel (Lucas), no lugar do coordenador do time.
    if (regra?.canal === "imob" && !excluidos.includes("coordenador") && !f.pessoas.coordenador?.length) {
      const b = (cadastrosQ.data ?? []).find((x) => x.tipo === "usuario" && x.id_cv === fixos.coordenadorImob.quem);
      resultado.coordenador = [b ? pessoaDeBeneficiario(b) : pessoaVazia()];
    }
    // Papel da regra com beneficiário fixo vinculado: sempre essa pessoa (se a OS não tiver outra digitada).
    // Um papel repetido na regra tem uma pessoa por linha, na mesma ordem das linhas.
    const linhasDoPapel = new Map<string, (string | null)[]>();
    for (const p of regra?.papeis ?? []) linhasDoPapel.set(p.papel, [...(linhasDoPapel.get(p.papel) ?? []), p.beneficiarioId || null]);
    for (const [papel, ids] of linhasDoPapel) {
      if (ids.every((id) => !id) || excluidos.includes(papel) || f.pessoas[papel]?.length) continue;
      const existentes = resultado[papel] ?? [];
      resultado[papel] = ids.map((id, k) => {
        const b = id ? (cadastrosQ.data ?? []).find((x) => x.id === id) : undefined;
        return b ? pessoaDeBeneficiario(b) : (existentes[k] ?? pessoaVazia());
      });
    }
    // Papel fixo da regra que o CV não trouxe: entra do mesmo jeito.
    for (const papel of regra?.papeis.map((p) => p.papel) ?? []) {
      if (excluidos.includes(papel) || resultado[papel]?.length) continue;
      const fixa = pessoaFixa(papel, pessoasCV, pessoaDoCV, codigosFixos);
      if (fixa) resultado[papel] = [{ ...fixa, valorCvCentavos: fixa.valorCvCentavos ?? doCVPorPapel[papel]?.[0]?.valorCentavos ?? null }];
    }
    // Diretores e gerente de treinamento: os dados de pagamento e o CPF vêm do usuário administrativo de mesmo código no CV.
    const codigoDoPapel: Record<string, { para: string; quem: string } | undefined> = {
      diretor: codigosFixos.diretor,
      diretorVendas: codigosFixos.diretorVendas,
      [PAPEL_GERENTE_TREINAMENTO]: fixos.gerenteTreinamento,
      ...(regra?.canal === "imob" ? { coordenador: { para: fixos.coordenadorImob.para, quem: fixos.coordenadorImob.quem } } : {}),
    };
    for (const papel of Object.keys(codigoDoPapel)) {
      const lista = resultado[papel];
      const code = codigoDoPapel[papel];
      if (!lista?.length || !code) continue;
      const row = (cadastrosQ.data ?? []).find((x) => x.tipo === "usuario" && x.id_cv === code.quem);
      if (!row) continue;
      const origem = pessoaDeBeneficiario(row);
      resultado[papel] = lista.map((p) => {
        const campos = ["documento", "banco", "agencia", "conta", "titular", "pix"] as const;
        const saida = { ...p } as Record<string, unknown>;
        for (const c of campos) {
          const atual = (p as unknown as Record<string, { valor?: string } | undefined>)[c];
          if (!atual?.valor) saida[c] = (origem as unknown as Record<string, unknown>)[c];
        }
        return saida as unknown as Pessoa;
      });
    }
    return resultado;
  }, [doCVPorPapel, f.pessoas, excluidos, regra, pessoasCV, cadastrosQ.data, fixos, codigosFixos]);

  const temComissoesCV = comissoesCV.length > 0;
  // Os valores da OS são sempre os da regra Domma (calculada); as regras da reserva no CV não são mais usadas.
  const valoresDoCV = false;
  const principalCV = useMemo(() => (regra ? valorPrincipalDoCV(comissoesCV, papelPrincipalDaRegra(regra)) : null), [comissoesCV, regra]);

  const dados = useMemo(
    () =>
      regra && regraEfetiva
        ? montarDadosOS({
            ...entradaDoFormulario({ ...f, canal: regra.canal, pessoas: pessoasEfetivas }, regraEfetiva, configQ.data ?? CONFIG_VAZIA, ajustesQ.data ?? []),
            cadastros: cadastrosQ.data ?? [],
            valoresDoCV,
            principalCvCentavos: principalCV,
          })
        : null,
    [f, regra, regraEfetiva, pessoasEfetivas, valoresDoCV, principalCV, configQ.data, ajustesQ.data, cadastrosQ.data],
  );

  const pendencias = useMemo(() => {
    const lista = dados ? listarPendencias(dados) : [];
    if (!regra) {
      lista.unshift({
        campo: "regra",
        mensagem: candidatas.length > 1 ? "Escolha a regra (há mais de uma variante vigente)." : "Não há regra vigente para este tipo e data.",
      });
    }
    return lista;
  }, [dados, regra, candidatas.length]);
  const pendente = (campo: string) => pendencias.some((p) => p.campo === campo || p.campo.startsWith(`${campo}.`));

  // Índice de cada beneficiário dentro do seu papel (para editar a pessoa certa).
  const blocos = useMemo(() => {
    const contagem: Record<string, number> = {};
    return (dados?.beneficiarios ?? []).map((b, i) => {
      const indice = contagem[b.papel] ?? 0;
      contagem[b.papel] = indice + 1;
      return { b, i, indice, principal: false };
    });
  }, [dados]);

  // O destinatário principal (corretor no house, imobiliária no imob) aparece primeiro na lista de recebedores.
  // Não se exclui (é quem recebe pela nota) e os dados de pagamento dele não travam a geração.
  const itens = useMemo(() => {
    if (!dados?.principalPessoa) return blocos;
    const b: BeneficiarioOS = {
      ...dados.principalPessoa,
      papel: dados.principal.papel,
      rotulo: dados.principal.rotulo,
      tipoValor: "Comissão",
      valorCentavos: dados.principal.valorCentavos,
      valorRegraCentavos: dados.principal.valorRegraCentavos,
    };
    return [{ b, i: -1, indice: 0, principal: true }, ...blocos];
  }, [dados, blocos]);

  const salvarPessoa = useMutation({
    mutationFn: async ({ valores }: { valores: Record<CampoPessoa, string> }) => salvarAjustes(valores.documento, valores),
    onSuccess: () => toast.success("Dados salvos: da próxima vez, esta pessoa já vem preenchida."),
    onError: (e) => toast.error(`Dados não foram salvos para as próximas OS: ${mensagemDeErro(e)}`),
    onSettled: () => qc.invalidateQueries({ queryKey: ["ajustes"] }),
  });

  function aplicarPessoa(papel: string, indice: number, valores: Record<CampoPessoa, string>) {
    // Quem veio do CV mantém o valor da comissão e a identificação dele no CV, mesmo depois de editar os dados.
    const atual = listaDoPapel(papel)[indice];
    // O que não mudou mantém a origem (campo do CV continua travado).
    const campos = Object.fromEntries(CAMPOS_PESSOA.map((c) => [c, atual?.[c]?.valor === valores[c] && atual[c].origem ? atual[c] : { valor: valores[c], origem: "manual" as const }])) as PessoaDados;
    trocarPessoa(papel, indice, { ...campos, valorCvCentavos: atual?.valorCvCentavos ?? null, ...(atual?.cv ? { cv: atual.cv } : {}) });
  }

  /** Lista atual do papel (a do usuário ou a do CV), para editar sem perder quem veio do CV. */
  const listaDoPapel = (papel: string): Pessoa[] => (pessoasEfetivas[papel]?.length ? pessoasEfetivas[papel] : [pessoaVazia()]);

  function trocarPessoa(papel: string, indice: number, pessoa: Pessoa) {
    const lista = [...listaDoPapel(papel)];
    lista[indice] = pessoa;
    setF((a) => ({ ...a, pessoas: { ...a.pessoas, [papel]: lista } }));
  }

  /** Preenche uma pessoa sem nome com um beneficiário já cadastrado (base da tela de Beneficiários). Mantém o valor da comissão. */
  function aplicarBeneficiarioCadastrado(papel: string, indice: number, id: string) {
    const b = beneficiariosCadastrados.find((x) => x.id === id);
    if (!b) return;
    const atual = listaDoPapel(papel)[indice];
    trocarPessoa(papel, indice, {
      ...pessoaDeBeneficiario(b),
      ...(atual?.valorCvCentavos != null ? { valorCvCentavos: atual.valorCvCentavos } : {}),
      ...(atual?.valorFixoCentavos != null ? { valorFixoCentavos: atual.valorFixoCentavos } : {}),
    });
  }

  function incluirPapel(papel: string) {
    setF((a) => ({ ...a, pessoas: { ...a.pessoas, [papel]: [pessoaVazia()] } }));
  }

  /** Tira o papel inteiro desta OS (todas as pessoas dele); dá para desfazer em "Removidos desta OS". */
  function excluirPapel(papel: string) {
    setF((a) => ({
      ...a,
      pessoas: Object.fromEntries(Object.entries(a.pessoas).filter(([k]) => k !== papel)),
      excluidos: [...new Set([...(a.excluidos ?? []), papel])],
      valoresEditados: semValoresDoPapel(a.valoresEditados ?? {}, papel),
    }));
  }

  /** Altera à mão o valor da comissão de uma pessoa (`null` volta ao valor da regra/CV). */
  function editarValor(papel: string, indice: number, centavos: number | null) {
    setF((a) => ({ ...a, valoresEditados: comValor(a.valoresEditados ?? {}, papel, indice, centavos) }));
  }

  function restaurarValor(papel: string, indice: number) {
    editarValor(papel, indice, null);
  }

  function restaurarPapel(papel: string) {
    setF((a) => ({ ...a, excluidos: (a.excluidos ?? []).filter((x) => x !== papel) }));
  }

  function adicionarPessoa(papel: string) {
    const lista = [...listaDoPapel(papel), pessoaVazia()];
    setF((a) => ({ ...a, pessoas: { ...a.pessoas, [papel]: lista } }));
  }

  function removerPessoa(papel: string, indice: number) {
    const lista = listaDoPapel(papel).filter((_, i) => i !== indice);
    setF((a) => ({ ...a, pessoas: { ...a.pessoas, [papel]: lista }, valoresEditados: reindexarAoRemover(a.valoresEditados ?? {}, papel, indice) }));
  }

  async function baixarPrevia() {
    if (!dados) return;
    setBaixando(true);
    try {
      // react-pdf é pesado: só carrega quando alguém baixa um PDF.
      const { baixarArquivo, gerarArquivoPDF, nomeArquivoOS } = await import("@/components/comissoes/os/baixarPDF");
      baixarArquivo(await gerarArquivoPDF(dados), `Previa_${nomeArquivoOS(dados)}`);
    } catch (e) {
      toast.error(`Não foi possível gerar o PDF: ${mensagemDeErro(e)}`);
    } finally {
      setBaixando(false);
    }
  }

  async function executarGeracao(substituir?: { id: string; motivo: string }) {
    if (!dados || !regra) return;
    setGerando(true);
    try {
      const pdfMod = await import("@/components/comissoes/os/baixarPDF");
      const r = await gerarOS(
        {
          cancelar: cancelarOS,
          // Guarda o número da reserva do CV na OS: o portal do corretor usa para separar previstas de liberadas.
          // Guarda o ID da reserva na OS: a lista de registros mostra e busca por ele.
          emitir: (d, regraId) => emitirOS(d, regraId, estadoBusca?.ok?.idreserva ?? null),
          gerarPDF: pdfMod.gerarArquivoPDF,
          enviar: enviarPDF,
          baixar: pdfMod.baixarArquivo,
          nomeArquivo: pdfMod.nomeArquivoOS,
        },
        { dados, regraId: regra.id, substituir },
      );
      if (r.pdfSalvo) toast.success(`${r.os.numero} gerada. O PDF foi baixado e salvo no histórico.`);
      else toast.warning(`${r.os.numero} gerada e baixada, mas o PDF não foi salvo no histórico. Use "Reenviar PDF" no Histórico.`);

      // "Gerar OS e enviar PRC": cria as PRCs no Sienge logo depois (só administradores, só comissão). Quem confirmou foi a pessoa.
      if (admin && enviarPRCRef.current && dados.tipo === "comissao") {
        try {
          const envio = await enviarPRCsDaOS({ numero: r.os.numero, regra_id: regra.id, venda_cv_id: estadoBusca?.ok?.idreserva ?? null }, dados);
          setResultadoPRC(envio);
          if (envio.estado === "enviado") toast.success(`${envio.resultados.length} PRCs de ${r.os.numero} criadas no Sienge.`);
          else if (envio.estado === "pendente") toast.warning(`${envio.resultados.length} PRC(s) de ${r.os.numero} criadas; falta: ${envio.motivo}`);
          else toast.error(`O Sienge não aceitou a PRC de ${r.os.numero}: ${envio.motivo}`);
        } catch (e) {
          toast.error(`Não consegui enviar a PRC de ${r.os.numero}: ${mensagemDeErro(e)}`);
        }
        qc.invalidateQueries({ queryKey: ["sienge-enviados"] });
      }
      setDuplicada(null);
      // A venda continua aberta na OS gerada (com o botão de envio ao Sienge). Para começar outra, use "Descartar e começar nova venda".
      setOsRecente(r.os);
      qc.invalidateQueries({ queryKey: ["os"] });
    } catch (e) {
      const codigo = (e as { code?: string } | null)?.code;
      toast.error(
        codigo === "23505"
          ? "Já existe uma OS gerada para esta venda e tipo. Atualize e tente de novo."
          : `Não foi possível gerar a OS: ${mensagemDeErro(e)}`,
      );
    } finally {
      setGerando(false);
    }
  }

  async function iniciarGeracao(opcoes: { enviarPRC?: boolean } = {}) {
    if (!dados || pendencias.length > 0) return;
    enviarPRCRef.current = opcoes.enviarPRC === true;
    setResultadoPRC(null);
    setGerando(true);
    try {
      const existente = await buscarOSAtiva(dados.vendaChave, dados.tipo);
      if (existente) {
        setDuplicada(existente);
        setGerando(false);
        return;
      }
    } catch (e) {
      setGerando(false);
      toast.error(`Não foi possível verificar OS anteriores: ${mensagemDeErro(e)}`);
      return;
    }
    await executarGeracao();
  }

  // Guarda o rascunho meio segundo depois da última alteração e também ao sair da tela ou fechar a aba.
  const ultimo = useRef({ f, doCV, pessoasCV, comissoesCV, usarValoresCV, estadoBusca });
  ultimo.current = { f, doCV, pessoasCV, comissoesCV, usarValoresCV, estadoBusca };
  const guardarAgora = useCallback(() => {
    if (!email) return;
    const u = ultimo.current;
    if (!temConteudo(u.f)) return limparRascunho(email);
    salvarRascunho(email, {
      v: 1,
      salvoEm: Date.now(),
      f: u.f,
      doCV: { cv: [...u.doCV.cv], calculados: [...u.doCV.calculados] },
      pessoasCV: u.pessoasCV,
      comissoesCV: u.comissoesCV,
      usarValoresCV: u.usarValoresCV,
      busca: u.estadoBusca,
    });
  }, [email]);
  useEffect(() => {
    const t = setTimeout(guardarAgora, 500);
    return () => clearTimeout(t);
  }, [f, doCV, pessoasCV, comissoesCV, usarValoresCV, estadoBusca, guardarAgora]);
  useEffect(() => {
    window.addEventListener("beforeunload", guardarAgora);
    return () => {
      window.removeEventListener("beforeunload", guardarAgora);
      guardarAgora(); // saiu da tela: não espera o meio segundo
    };
  }, [guardarAgora]);

  /** Começa uma OS nova: limpa o formulário, o que veio do CV e o rascunho. */
  function novaOS(tipo?: TipoRegra) {
    setF((a) => formularioVazio(tipo ?? a.tipo));
    setDoCV({ cv: new Set(), calculados: new Set() });
    setPessoasCV([]);
    setComissoesCV([]);
    setUsarValoresCV(true);
    setEstadoBusca(null);
    setVersaoBusca((v) => v + 1);
    setRestaurado(null);
    setConfirmandoDescarte(false);
    setOsRecente(null);
    setResultadoPRC(null);
    limparRascunho(email);
  }

  const emAndamento = temConteudo(f);

  const carregando = regrasQ.isLoading || configQ.isLoading;

  return { qc, tipoPadrao, admin, regrasQ, configQ, ajustesQ, email, rascunho, restaurado, setRestaurado, confirmandoDescarte, setConfirmandoDescarte, versaoBusca, setVersaoBusca, estadoBusca, setEstadoBusca, f, setF, doCV, setDoCV, set, pessoasCV, setPessoasCV, comissoesCV, setComissoesCV, usarValoresCV, setUsarValoresCV, origemDe, aplicarVendaDoCV, editando, setEditando, baixando, setBaixando, gerando, setGerando, duplicada, setDuplicada, osRecente, setOsRecente, resultadoPRC, candidatas, escolhida, sugerida, regra, canal, excluidos, regraEfetiva, doCVPorPapel, pessoasEfetivas, temComissoesCV, valoresDoCV, principalCV, dados, pendencias, pendente, blocos, itens, salvarPessoa, aplicarPessoa, listaDoPapel, trocarPessoa, aplicarBeneficiarioCadastrado, beneficiariosCadastrados, incluirPapel, excluirPapel, restaurarPapel, adicionarPessoa, removerPessoa, baixarPrevia, executarGeracao, iniciarGeracao, ultimo, guardarAgora, novaOS, emAndamento, carregando, editarValor, restaurarValor };
}
