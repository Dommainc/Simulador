import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Reduz consultas ao banco: o AuthContext rodava a checagem de bloqueio a cada 60 s
// em toda aba aberta e refazia perfil e permissões a cada aviso do Supabase Auth.
const auth = readFileSync(join(process.cwd(), 'src/contexts/AuthContext.tsx'), 'utf-8');

describe('AuthContext — consultas ao banco', () => {
  it('a checagem de bloqueio não roda com a aba em segundo plano', () => {
    expect(auth).toContain('if (document.hidden) return;');
  });

  it('ao voltar para a aba, checa o bloqueio sem esperar o intervalo', () => {
    expect(auth).toContain("document.addEventListener('visibilitychange', aoVoltarParaAba)");
    expect(auth).toContain("document.removeEventListener('visibilitychange', aoVoltarParaAba)");
  });

  it('o intervalo de checagem é de minutos, não de segundos', () => {
    const minutos = Number(auth.match(/INTERVALO_CHECAGEM_BLOQUEIO_MS = (\d+) \* 60 \* 1000/)?.[1]);
    expect(minutos).toBeGreaterThanOrEqual(2);
    expect(auth).not.toContain('setInterval(checkBlocked, 60000)');
  });

  it('perfil e permissões carregados há pouco não são pedidos de novo', () => {
    // onAuthStateChange e getSession passam pela mesma trava.
    expect(auth.match(/if \(.*cargaRecente\(/g)?.length).toBe(2);
    expect(auth).toContain('REVALIDAR_PERFIL_MS');
  });

  it('a trava é desfeita no logout e quando a carga falha', () => {
    expect(auth).toContain('ultimaCarga.current = null;');
    expect(auth.match(/ultimaCarga\.current = null/g)?.length).toBeGreaterThanOrEqual(3);
  });
});
