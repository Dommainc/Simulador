/**
 * Modo de teste do módulo de comissões (SIENGE_SIMULAR=sim em supabase/functions/.env, só no computador): nada é
 * gravado no Sienge. Os pedidos de título (/bills) são respondidos aqui mesmo, como se o Sienge tivesse aceitado; as
 * leituras de cadastro continuam indo ao Sienge. Os dados ficam numa cópia, em `.comissoes-teste/`.
 */
import { cpSync, existsSync } from 'node:fs';

export function siengeSimulado(real: typeof fetch): typeof fetch {
  let sequencia = 0;
  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

  return (async (entrada: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(entrada instanceof Request ? entrada.url : String(entrada));
    const metodo = String(init?.method ?? 'GET').toUpperCase();
    const titulo = /\/bills(\/\d+(\/[\w-]+)?)?$/.exec(url.pathname);
    if (titulo) {
      const [, comId, sub] = titulo;
      if (metodo === 'POST' && !comId) return json({ id: 900_000_000 + (Date.now() % 1_000_000) * 10 + (sequencia++ % 10) }, 201);
      if (metodo === 'POST') return json({}, 201); // anexo do título
      if (sub === '/installments') return json({ results: [{ situation: 'Não paga' }] });
      if (!comId) return json({ results: [{ id: 900_000_000, documentNumber: url.searchParams.get('documentNumber') }] });
    }
    // Qualquer outra gravação fica barrada: em teste, o Sienge só é lido.
    if (metodo !== 'GET') return json({ message: 'Modo de teste: gravação no Sienge bloqueada.' }, 403);
    return real(entrada, init);
  }) as typeof fetch;
}

/** Na primeira vez, a pasta de teste nasce como cópia dos dados do computador (sem as cópias de segurança). */
export function prepararPastaDeTeste(oficial: string, teste: string) {
  if (!existsSync(teste) && existsSync(oficial)) cpSync(oficial, teste, { recursive: true, filter: (origem) => !origem.includes('.bak') });
}
