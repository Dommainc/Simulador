// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Armazem } from "../../dev/comissoes/armazem";
import { decidirAprovacao, listarAprovacoes, type QuemAprova } from "../../dev/comissoes/aprovacoes";
import { CHAVE_APROVADOR_ADMIN, CHAVE_APROVADOR_BACKOFFICE } from "@/lib/comissoes/aprovacao/aprovacao";

const campo = (valor: string) => ({ valor, origem: "cv" });
const snapshot = {
  venda: { cliente: campo("Cliente"), empreendimento: campo("Liv Primavera"), bloco: campo("1"), unidade: campo("208"), corretor: campo("Carlos Corretor") },
  principal: { papel: "corretor", rotulo: "Corretor", valorCentavos: 300000 },
  principalPessoa: { nome: campo("Carlos Corretor"), cv: { para: "C", quem: "77" } },
  beneficiarios: [{ papel: "gerente", rotulo: "Gerente", nome: campo("Joana Gerente"), valorCentavos: 100000 }],
  totalCentavos: 400000,
};

const pessoa = (p: Partial<QuemAprova>): QuemAprova => ({ nome: "", email: "", admin: false, corretoresDoTime: [], podeGerir: false, ...p });
const gerente = pessoa({ nome: "Joana  Gerênte", email: "joana@x.com" });
const lider = pessoa({ nome: "Lider", email: "lider@x.com", podeGerir: true });
const gabriel = pessoa({ nome: "Gabriel", email: "gabriel@x.com", admin: true, podeGerir: true });

let pasta: string;
let armazem: Armazem;

beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), "alcadas-"));
  armazem = new Armazem(pasta);
  armazem.linhas("ordens_servico").push({ id: "os-1", numero: "OS-2026-00001", tipo: "comissao", status: "gerada", criado_em: "2026-12-01", snapshot });
  armazem.gravarConfig(CHAVE_APROVADOR_BACKOFFICE, "lider@x.com");
  armazem.gravarConfig(CHAVE_APROVADOR_ADMIN, "gabriel@x.com");
});
afterEach(() => rmSync(pasta, { recursive: true, force: true }));

const aprovar = (quem: QuemAprova, emTeste = false) => decidirAprovacao(armazem, quem, { osId: "os-1", decisao: "aprovada" }, emTeste);
const estado = () => listarAprovacoes(armazem, gabriel, false).itens[0].estado;

describe("alçadas da comissão: gerente, líder do backoffice e Gabriel, nesta ordem", () => {
  it("passa pelos três e fica aprovada", () => {
    expect(estado()).toEqual({ situacao: "aguardando", nivel: 1 });
    aprovar(gerente);
    expect(estado()).toEqual({ situacao: "aguardando", nivel: 2 });
    aprovar(lider);
    expect(estado()).toEqual({ situacao: "aguardando", nivel: 3 });
    aprovar(gabriel);
    expect(estado()).toEqual({ situacao: "aprovada" });
    expect(() => aprovar(gabriel)).toThrow(/já foi aprovada/);
  });

  it("ninguém pula a vez nem aprova no lugar de outro", () => {
    expect(() => aprovar(lider)).toThrow(/Gerente do corretor/);
    expect(() => aprovar(gabriel)).toThrow(/Gerente do corretor/);
    aprovar(gerente);
    expect(() => aprovar(gerente)).toThrow(/Líder do backoffice/);
    expect(() => aprovar(gabriel)).toThrow(/Líder do backoffice/);
  });

  it("o gerente do time do corretor também aprova a 1ª etapa, mesmo com outro nome", () => {
    aprovar(pessoa({ nome: "Outro Gerente", email: "outro@x.com", corretoresDoTime: ["77"] }));
    expect(estado()).toEqual({ situacao: "aguardando", nivel: 2 });
  });

  it("reprovar pede o motivo e encerra", () => {
    expect(() => decidirAprovacao(armazem, gerente, { osId: "os-1", decisao: "reprovada" }, false)).toThrow(/motivo/);
    decidirAprovacao(armazem, gerente, { osId: "os-1", decisao: "reprovada", motivo: "Percentual errado" }, false);
    expect(estado()).toMatchObject({ situacao: "reprovada", nivel: 1, motivo: "Percentual errado" });
    expect(() => aprovar(lider)).toThrow(/já foi reprovada/);
  });

  it("no modo de teste o administrador decide as três etapas", () => {
    aprovar(gabriel, true);
    aprovar(gabriel, true);
    aprovar(gabriel, true);
    expect(estado()).toEqual({ situacao: "aprovada" });
  });

  it("o gerente sem acesso ao módulo só vê as vendas que são dele", () => {
    expect(listarAprovacoes(armazem, gerente, false).itens).toHaveLength(1);
    expect(listarAprovacoes(armazem, pessoa({ nome: "Estranho", email: "e@x.com" }), false).itens).toHaveLength(0);
  });

  it("OS que já tinha NF antes das alçadas não entra na fila", () => {
    armazem.gravarConfig("sienge_titulo_OS2026-00001-101", "{}");
    expect(listarAprovacoes(armazem, gabriel, false).itens).toHaveLength(0);
  });

  it("a tela não grava aprovação direto na tabela", () => {
    const acesso = { userId: "u", email: "g@x.com", lancar: true, enviar: true, configurar: true };
    expect(() => armazem.consultar({ tabela: "aprovacoes", acao: "insert", linhas: [{ os_id: "os-1" }] }, acesso)).toThrow(/só muda pelas funções/);
  });
});
