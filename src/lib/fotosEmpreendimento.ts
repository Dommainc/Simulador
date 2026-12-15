import livPrimavera from '@/assets/empreendimentos/liv-primavera.webp';
import primeCaxias from '@/assets/empreendimentos/prime-caxias.webp';
import reservaEquitativa from '@/assets/empreendimentos/reserva-equitativa.webp';
import seletoInhauma from '@/assets/empreendimentos/seleto-inhauma.webp';
import seletoPrimavera from '@/assets/empreendimentos/seleto-primavera.webp';
import unicPrimavera from '@/assets/empreendimentos/unic-primavera.webp';
import unicSaoGoncalo from '@/assets/empreendimentos/unic-sao-goncalo.webp';

/**
 * Foto de cada empreendimento, achada pelo nome (sem ligar para acento ou
 * maiúscula). Para um empreendimento novo: salve a foto em 3:2 na pasta
 * `src/assets/empreendimentos` e acrescente uma linha aqui.
 */
const FOTOS: Record<string, string> = {
  'liv primavera': livPrimavera,
  'prime caxias': primeCaxias,
  'reserva equitativa': reservaEquitativa,
  'seleto inhauma': seletoInhauma,
  'seleto primavera': seletoPrimavera,
  'unic primavera': unicPrimavera,
  'unic sao goncalo': unicSaoGoncalo,
};

export function fotoDoEmpreendimento(nome: string | null | undefined): string | null {
  const chave = (nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return FOTOS[chave] ?? null;
}
