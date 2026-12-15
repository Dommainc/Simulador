/**
 * Lista e grava as aprovações de comissão no servidor local. O nível e a permissão são conferidos aqui: a tela não
 * consegue pular uma alçada nem aprovar no lugar de outra pessoa.
 */
import { randomUUID } from 'node:crypto';
import { ErroArmazem, type Armazem } from './armazem';
import {
  CHAVE_APROVADOR_ADMIN, CHAVE_APROVADOR_BACKOFFICE, estadoDaAprovacao, gerenteDaOS, podeDecidir, rotuloDoNivel,
  type Aprovador, type Decisao, type ItemAprovacao, type PainelAprovacoes,
} from '../../src/lib/comissoes/aprovacao/aprovacao';
import type { DadosOS } from '../../src/lib/comissoes/os/tipos';

export type QuemAprova = Aprovador & { podeGerir: boolean };

const aprovadores = (armazem: Armazem) => ({
  backoffice: armazem.lerConfig(CHAVE_APROVADOR_BACKOFFICE) ?? '',
  admin: armazem.lerConfig(CHAVE_APROVADOR_ADMIN) ?? '',
});

const decisoesDa = (armazem: Armazem, osId: string) => armazem.linhas('aprovacoes').filter((d) => d.os_id === osId) as unknown as Decisao[];

/** OS que já tinha NF no Sienge antes de existir aprovação: não há mais o que aprovar. */
function jaTinhaNF(armazem: Armazem, numero: string): boolean {
  const prefixo = `sienge_titulo_${numero.replace(/^OS-/, 'OS')}-`;
  return armazem.linhas('configuracoes').some((c) => String(c.chave).startsWith(prefixo));
}

function montarItem(armazem: Armazem, os: Record<string, unknown>, quem: QuemAprova, emTeste: boolean): ItemAprovacao {
  const dados = os.snapshot as DadosOS;
  const decisoes = decisoesDa(armazem, String(os.id));
  const estado = estadoDaAprovacao(decisoes);
  const pessoas = [
    ...(dados.principalPessoa ? [{ nome: dados.principalPessoa.nome.valor, rotulo: dados.principal.rotulo, valorCentavos: dados.principal.valorCentavos }] : []),
    ...(dados.beneficiarios ?? []).map((b) => ({ nome: b.nome.valor, rotulo: b.rotulo, valorCentavos: b.valorCentavos })),
  ].filter((p) => p.valorCentavos > 0);
  return {
    osId: String(os.id),
    numero: String(os.numero),
    criadoEm: String(os.criado_em),
    cliente: dados.venda?.cliente?.valor ?? '',
    empreendimento: dados.venda?.empreendimento?.valor ?? '',
    unidade: [dados.venda?.bloco?.valor && `Bl ${dados.venda.bloco.valor}`, dados.venda?.unidade?.valor && `Un ${dados.venda.unidade.valor}`].filter(Boolean).join(' · '),
    corretor: dados.venda?.corretor?.valor ?? '',
    gerente: gerenteDaOS(dados),
    totalCentavos: dados.totalCentavos ?? 0,
    beneficiarios: pessoas,
    decisoes,
    estado,
    possoDecidir: estado.situacao === 'aguardando' && podeDecidir(quem, estado.nivel, dados, aprovadores(armazem), emTeste),
  };
}

const comissoesGeradas = (armazem: Armazem) =>
  armazem.linhas('ordens_servico').filter((o) => o.status === 'gerada' && o.tipo === 'comissao' && o.snapshot);

/** Quem gere comissões vê todas; um gerente sem esse acesso vê só as que são dele para decidir ou que já decidiu. */
export function listarAprovacoes(armazem: Armazem, quem: QuemAprova, emTeste: boolean): PainelAprovacoes {
  const itens = comissoesGeradas(armazem)
    .filter((o) => decisoesDa(armazem, String(o.id)).length > 0 || !jaTinhaNF(armazem, String(o.numero)))
    .map((o) => montarItem(armazem, o, quem, emTeste))
    .filter((i) => quem.podeGerir || i.possoDecidir || i.decisoes.some((d) => d.email === quem.email))
    .sort((a, b) => b.numero.localeCompare(a.numero));
  return { emTeste, podeConfigurar: quem.admin, aprovadores: aprovadores(armazem), itens };
}

export function decidirAprovacao(
  armazem: Armazem,
  quem: QuemAprova,
  pedido: { osId?: unknown; decisao?: unknown; motivo?: unknown },
  emTeste: boolean,
): Decisao {
  const os = comissoesGeradas(armazem).find((o) => o.id === pedido.osId);
  if (!os) throw new ErroArmazem('P0002', 'OS não encontrada ou cancelada.', 404);
  const decisao = pedido.decisao === 'aprovada' || pedido.decisao === 'reprovada' ? (pedido.decisao as Decisao['decisao']) : null;
  if (!decisao) throw new ErroArmazem('22023', 'Diga se aprova ou reprova.', 400);
  const motivo = String(pedido.motivo ?? '').trim();
  if (decisao === 'reprovada' && !motivo) throw new ErroArmazem('22023', 'Informe o motivo da reprovação.', 400);

  const estado = estadoDaAprovacao(decisoesDa(armazem, String(os.id)));
  if (estado.situacao !== 'aguardando') throw new ErroArmazem('23505', `Esta OS já foi ${estado.situacao}.`, 409);
  if (!podeDecidir(quem, estado.nivel, os.snapshot as DadosOS, aprovadores(armazem), emTeste)) {
    throw new ErroArmazem('42501', `Agora é a vez de: ${rotuloDoNivel(estado.nivel)}. Você não pode decidir esta etapa.`, 403);
  }

  const registro = {
    id: randomUUID(),
    os_id: String(os.id),
    os_numero: String(os.numero),
    nivel: estado.nivel,
    decisao,
    motivo: motivo || null,
    nome: quem.nome || quem.email,
    email: quem.email,
    criado_em: new Date().toISOString(),
  };
  armazem.linhas('aprovacoes').push(registro);
  armazem.gravar('aprovacoes');
  return registro;
}
