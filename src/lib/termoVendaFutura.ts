import { PENDENCIAS, type PendenciaVenda } from '@/lib/tiposDeVenda';

/**
 * Termo de ciência de pendências documentais (Venda Futura).
 * O texto é o do documento validado pela assessoria jurídica da Domma: não reescrever,
 * só preencher os campos de identificação. Providência e prazo-limite vêm do que o corretor
 * preencheu na simulação; o que faltar fica em branco, como no documento original.
 */

export interface ClienteDoTermo {
  nome: string;
  cpf: string;
}

/** O que o corretor preencheu para uma pendência: providência e prazo-limite (AAAA-MM-DD). */
export interface DetalhePendencia {
  providencia: string;
  prazo: string;
}

export type DetalhePendencias = Partial<Record<PendenciaVenda, DetalhePendencia>>;

export interface DadosDoTermo {
  clientes: ClienteDoTermo[];
  empreendimento: string;
  bloco: string;
  unidade: string;
  pendencias: PendenciaVenda[];
  /** Providência e prazo de cada pendência; o que faltar sai em branco, como no documento original. */
  detalhe?: DetalhePendencias;
}

/** AAAA-MM-DD → DD/MM/AAAA; qualquer outra coisa sai em branco. */
export function formatarPrazo(prazo: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((prazo || '').trim());
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Pedaço de parágrafo; `negrito` marca os trechos em destaque do documento. */
export interface TrechoTermo {
  texto: string;
  negrito?: boolean;
}

export interface ParagrafoTermo {
  numero: string;
  trechos: TrechoTermo[];
}

export interface LinhaPendencia {
  numero: string;
  pendencia: string;
  providencia: string;
  prazo: string;
}

export interface TermoVendaFutura {
  titulo: string;
  compradores: ClienteDoTermo[];
  empreendimento: string;
  bloco: string;
  unidade: string;
  /** Cláusula 1 (antes da tabela). */
  abertura: ParagrafoTermo;
  cabecalhoTabela: [string, string, string, string];
  linhas: LinhaPendencia[];
  /** Cláusulas 2 a 4 (depois da tabela). */
  clausulas: ParagrafoTermo[];
  local: string;
  assinaturaComprador: string;
}

export const LINHAS_DA_TABELA = 6;

export function formatarCpf(cpf: string): string {
  const d = (cpf || '').replace(/\D/g, '');
  return d.length === 11 ? d.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : cpf || '';
}

const MESES_EXTENSO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Local e data do termo: a data em que o PDF é gerado (horário de Brasília). */
export function localEDataDoTermo(agora: Date = new Date()): string {
  const partes = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'numeric', year: 'numeric' }).formatToParts(agora);
  const pega = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value);
  return `Rio de Janeiro, ${pega('day')} de ${MESES_EXTENSO[pega('month') - 1]} de ${pega('year')}`;
}

export function montarTermoVendaFutura(dados: DadosDoTermo, agora: Date = new Date()): TermoVendaFutura {
  const marcadas = PENDENCIAS.filter((p) => dados.pendencias.includes(p.valor));
  const linhas: LinhaPendencia[] = Array.from({ length: Math.max(LINHAS_DA_TABELA, marcadas.length) }, (_, i) => {
    const marcada = marcadas[i];
    const detalhe = marcada ? dados.detalhe?.[marcada.valor] : undefined;
    return {
      numero: String(i + 1),
      pendencia: marcada?.rotulo ?? '',
      providencia: detalhe?.providencia?.trim() ?? '',
      prazo: formatarPrazo(detalhe?.prazo),
    };
  });

  return {
    titulo: 'TERMO DE CIÊNCIA DE PENDÊNCIAS DOCUMENTAIS PARA CONCLUSÃO DO REPASSE',
    compradores: dados.clientes.map((c) => ({ nome: c.nome || '', cpf: formatarCpf(c.cpf) })),
    empreendimento: dados.empreendimento || '',
    bloco: dados.bloco || '',
    unidade: dados.unidade || '',
    abertura: {
      numero: '1.',
      trechos: [
        { texto: 'O(A) COMPRADOR(A) declara estar ciente de que a conclusão do financiamento habitacional junto à ' },
        { texto: 'CAIXA ECONÔMICA FEDERAL', negrito: true },
        {
          texto:
            ' e o consequente repasse dos recursos à PROMITENTE VENDEDORA dependem da regularização das pendências abaixo relacionadas, que lhe foram apresentadas e explicadas neste ato, e que são de sua exclusiva responsabilidade:',
        },
      ],
    },
    cabecalhoTabela: ['#', 'Pendência identificada', 'Providência necessária', 'Prazo-limite'],
    linhas,
    clausulas: [
      {
        numero: '2.',
        trechos: [
          {
            texto:
              'O(A) COMPRADOR(A) obriga-se a sanar todas as pendências acima e a entregar a documentação comprobatória no prazo estabelecido acima, contados da assinatura deste Termo.',
          },
        ],
      },
      {
        numero: '3.',
        trechos: [
          { texto: 'O(A) COMPRADOR(A) declara estar ciente e de acordo que, ' },
          {
            texto:
              'esgotado o prazo acima sem a integral regularização das pendências, ficará caracterizado o inadimplemento de sua exclusiva responsabilidade, autorizando a PROMITENTE VENDEDORA a promover o distrato do PCV',
            negrito: true,
          },
          {
            texto:
              ', com a consequente resolução do negócio e devolução dos valores pagos nos termos e limites da cláusula de distrato do PCV e da Lei nº 13.786/2018, sem qualquer responsabilidade da PROMITENTE VENDEDORA pelo atraso ou pela não conclusão do financiamento.',
          },
        ],
      },
      {
        numero: '4.',
        trechos: [
          { texto: 'Este Termo não substitui nem altera as demais cláusulas do PCV, que permanecem em pleno vigor.' },
        ],
      },
    ],
    local: localEDataDoTermo(agora),
    assinaturaComprador: 'PROMITENTE COMPRADOR',
  };
}
