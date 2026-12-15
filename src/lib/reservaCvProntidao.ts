/**
 * Checklist da reserva no CV: diz, em uma lista curta, o que falta para criar a reserva
 * e onde corrigir cada item. É função pura: quem chama lê o CV e a simulação e entrega
 * os fatos. Os textos são para quem não é técnico, então dizem o que fazer, não o nome do campo.
 */

export interface FatosReserva {
  simulacaoAprovada: boolean;
  assinaturaCompleta: boolean;
  /** Nomes das variáveis de acesso ao CV que estão faltando no .env (vazio = tudo preenchido). */
  faltamCredenciais: string[];
  criacaoLiberada: boolean;
  /** Tabela de preço e tipo de venda do empreendimento, configurados na tela Admin. */
  tabelaConfigurada: boolean;
  tipoVendaConfigurado: boolean;
  /** Tipos de série sem correspondência única no catálogo do CV (idserie vem sempre do CV). */
  seriesSemId: string[];
  /** A simulação guarda o id da unidade (escolhida pelo seletor de unidades). */
  unidadeGuardada: boolean;
  /** A unidade foi encontrada no CV e está disponível. */
  unidadeNoCv: boolean;
  /** Id da pessoa no CV, já confirmado pelo corretor; null enquanto não confirmado. */
  pessoaConfirmada: string | null;
  /** Id da pessoa que o CV informou no pré-cadastro, para o botão de confirmação. */
  pessoaNoCv: string | null;
  corretorNoCv: boolean;
}

export interface ItemProntidao {
  id: string;
  rotulo: string;
  ok: boolean;
  /** Só aparece quando o item não está ok: diz o que fazer. */
  dica?: string;
}

export function checklistReserva(f: FatosReserva): ItemProntidao[] {
  return semDicaSeOk([
    {
      id: 'aprovada', rotulo: 'Simulação aprovada', ok: f.simulacaoAprovada,
      dica: 'Aprove a simulação antes de reservar.',
    },
    {
      id: 'assinatura', rotulo: 'Assinatura concluída por todos os clientes', ok: f.assinaturaCompleta,
      dica: 'Aguarde a assinatura de todos os clientes.',
    },
    {
      id: 'acesso', rotulo: 'Acesso ao CV configurado', ok: f.faltamCredenciais.length === 0,
      dica: `Preencha no arquivo supabase/functions/.env: ${f.faltamCredenciais.join(', ')}.`,
    },
    {
      id: 'tabela', rotulo: 'Tabela de preço e tipo de venda do empreendimento', ok: f.tabelaConfigurada && f.tipoVendaConfigurado,
      dica: 'Na tela Admin > Empreendimentos, escolha a tabela e o tipo de venda do CV e clique em Salvar.',
    },
    {
      id: 'series', rotulo: 'Séries encontradas no CV', ok: f.seriesSemId.length === 0,
      dica: `Não encontrei no CV, com nome igual e único: ${f.seriesSemId.join(', ')}. Peça ao administrador para conferir o nome dessas séries no CV.`,
    },
    {
      id: 'unidade', rotulo: 'Unidade escolhida no mapa de disponibilidade', ok: f.unidadeGuardada && f.unidadeNoCv,
      dica: f.unidadeGuardada
        ? 'A unidade não está disponível no CV. Escolha outra unidade.'
        : 'A simulação ainda não tem o id da unidade no CV. Abra a simulação, confira a unidade na etapa Imóvel e salve.',
    },
    {
      id: 'pessoa', rotulo: 'Cliente confirmado no CV', ok: !!f.pessoaConfirmada,
      dica: f.pessoaNoCv
        ? `Confira no CV se a pessoa ${f.pessoaNoCv} é o cliente e clique em Confirmar cliente.`
        : 'O pré-cadastro não trouxe o cliente no CV. Verifique o pré-cadastro.',
    },
    {
      id: 'corretor', rotulo: 'Corretor cadastrado no CV', ok: f.corretorNoCv,
      dica: 'Peça ao administrador para vincular o seu usuário ao corretor do CV.',
    },
    {
      id: 'liberada', rotulo: 'Criação de reserva liberada', ok: f.criacaoLiberada,
      dica: 'Para liberar a criação, coloque CVCRM_PERMITIR_CRIACAO=sim em supabase/functions/.env.',
    },
  ]);
}

/** A dica só vale para o que falta: item ok não leva texto. */
const semDicaSeOk = (itens: ItemProntidao[]): ItemProntidao[] =>
  itens.map((i) => (i.ok ? { id: i.id, rotulo: i.rotulo, ok: true } : i));

export const prontaParaReservar = (itens: ItemProntidao[]) => itens.every((i) => i.ok);
