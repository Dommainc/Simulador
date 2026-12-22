/**
 * Cor da etapa do CV em Meus registros, no mesmo formato dos chips de status (verde, vermelho, âmbar).
 * A etapa vem do CV como texto livre, então a cor sai do que o texto diz: venda = verde,
 * perda ou cancelamento = vermelho, o resto (em andamento) = âmbar.
 */
export interface CorDaEtapa {
  fundo: string;
  texto: string;
  ponto: string;
}

const VERDE: CorDaEtapa = { fundo: '#e3f6ec', texto: '#0f6b43', ponto: '#20ac6b' };
const VERMELHO: CorDaEtapa = { fundo: '#fdecec', texto: '#b42318', ponto: '#ef4444' };
const AMBAR: CorDaEtapa = { fundo: '#fef3c7', texto: '#92400e', ponto: '#f59e0b' };

const PERDA = /reprov|recus|cancel|perd|desist|distrat|nao aprov|não aprov/i;

export function corDaEtapaCv(etapa: string, vendido: boolean): CorDaEtapa {
  if (vendido) return VERDE;
  if (PERDA.test(etapa)) return VERMELHO;
  return AMBAR;
}
