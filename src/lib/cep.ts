/**
 * Busca de endereço pelo CEP.
 *
 * Serviço principal: ViaCEP (gratuito, sem chave). Se ele falhar por rede ou erro
 * do servidor, tenta a BrasilAPI. "CEP não existe" NÃO dispara a reserva — é uma
 * resposta válida do ViaCEP, e repetir a pergunta em outro serviço só atrasaria.
 *
 * Só o CEP (8 dígitos) sai do navegador; nenhum dado do cliente é enviado.
 */

export interface EnderecoPorCep {
  logradouro: string;
  bairro: string;
  cidade: string;
  uf: string;
}

export const somenteDigitos = (v: string | null | undefined): string => (v ?? '').replace(/\D/g, '');

export const cepCompleto = (v: string | null | undefined): boolean => somenteDigitos(v).length === 8;

const texto = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

async function consultar(url: string, sinal?: AbortSignal): Promise<any> {
  const resposta = await fetch(url, { signal: sinal, headers: { Accept: 'application/json' } });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  return resposta.json();
}

/**
 * Devolve o endereço do CEP, ou `null` se o CEP não existe.
 * Lança erro quando nenhum dos serviços respondeu (rede fora do ar, por exemplo).
 */
export async function buscarCep(cep: string, sinal?: AbortSignal): Promise<EnderecoPorCep | null> {
  const d = somenteDigitos(cep);
  if (d.length !== 8) return null;

  try {
    const v = await consultar(`https://viacep.com.br/ws/${d}/json/`, sinal);
    if (v?.erro === true || v?.erro === 'true') return null;
    return {
      logradouro: texto(v.logradouro),
      bairro: texto(v.bairro),
      cidade: texto(v.localidade),
      uf: texto(v.uf),
    };
  } catch (erro) {
    if (sinal?.aborted) throw erro;
  }

  // Reserva: BrasilAPI. 404 = CEP inexistente.
  const resposta = await fetch(`https://brasilapi.com.br/api/cep/v2/${d}`, {
    signal: sinal,
    headers: { Accept: 'application/json' },
  });
  if (resposta.status === 404) return null;
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  const b = await resposta.json();
  return {
    logradouro: texto(b.street),
    bairro: texto(b.neighborhood),
    cidade: texto(b.city),
    uf: texto(b.state),
  };
}

export interface CamposDeEndereco {
  address: string;
  bairro: string;
}

/**
 * Decide o que a busca pode escrever nos campos, sem pisar no que a pessoa digitou.
 *
 * Um campo é preenchido quando está vazio OU ainda guarda exatamente o que uma
 * busca anterior colocou (CEP trocado → o endereço antigo é substituído). Se a
 * pessoa mexeu no texto, ele é preservado. Valor vazio vindo do serviço (CEP
 * geral de cidade pequena não tem rua nem bairro) nunca apaga nada.
 */
export function mesclarEndereco(
  atual: CamposDeEndereco,
  buscado: Pick<EnderecoPorCep, 'logradouro' | 'bairro'>,
  ultimoAutomatico?: CamposDeEndereco,
): CamposDeEndereco {
  const escolher = (campo: keyof CamposDeEndereco, novo: string): string => {
    const valorAtual = atual[campo] ?? '';
    if (!novo) return valorAtual;
    const livre = valorAtual.trim() === '' || (!!ultimoAutomatico && valorAtual === ultimoAutomatico[campo]);
    return livre ? novo : valorAtual;
  };
  return {
    address: escolher('address', buscado.logradouro),
    bairro: escolher('bairro', buscado.bairro),
  };
}
