import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const sql = readdirSync('supabase/migrations')
  .filter((f) => f.endsWith('_listar_gerentes.sql'))
  .map((f) => readFileSync(`supabase/migrations/${f}`, 'utf-8'))
  .join('\n');
const tela = readFileSync('src/components/wizard/steps/IntermediariesStep.tsx', 'utf-8');

describe('lista de gerentes', () => {
  it('a função devolve só nome e id, exige login e segue a regra de gerente', () => {
    expect(sql).toMatch(/RETURNS TABLE \(user_id UUID, full_name TEXT\)/);
    expect(sql).toContain("auth.uid() IS NOT NULL");
    expect(sql).toContain("public.has_permission(p.user_id, 'simulacoes.ver_do_time')");
    expect(sql).toContain("NOT public.has_permission(p.user_id, 'simulacoes.ver_todas')");
    expect(sql).toContain("NOT public.has_permission(p.user_id, 'simulacoes.gerenciar_todas')");
    expect(sql).not.toMatch(/SELECT[^;]*\bemail\b[^;]*FROM public\.profiles/i);
    expect(sql).not.toMatch(/SELECT[^;]*\bcpf\b[^;]*FROM public\.profiles/i);
  });

  it('a função não fica aberta para anônimo', () => {
    expect(sql).toContain('REVOKE EXECUTE ON FUNCTION public.listar_gerentes() FROM PUBLIC, anon;');
    expect(sql).toContain('GRANT EXECUTE ON FUNCTION public.listar_gerentes() TO authenticated;');
  });

  it('o campo Gerente vira select com a base, e volta ao texto se a lista não carregar', () => {
    expect(tela).toContain("supabase.rpc('listar_gerentes' as any)");
    expect(tela).toContain('<SelectTrigger id="manager"');
    expect(tela).toContain("updateField('manager_name', v)");
    // Campo travado (pré-cadastro / time) continua como estava.
    expect(tela).toContain('locked={gerenteTravado}');
  });
});
