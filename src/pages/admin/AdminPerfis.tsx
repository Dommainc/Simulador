import { Fragment, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Check, Info, Loader2, Lock, ShieldCheck, Users } from 'lucide-react';

interface Permissao {
  chave: string;
  grupo: string;
  rotulo: string;
  descricao: string;
  ordem: number;
}

interface Perfil {
  id: string;
  nome: string;
  descricao: string | null;
  permissoes_fixas: boolean;
}

/**
 * Matriz de perfis de acesso × permissões — somente leitura.
 *
 * A edição fica para depois da etapa 2 dos perfis de acesso: hoje as policies do
 * banco ainda decidem pelo papel antigo (has_role), então marcar uma permissão
 * aqui não mudaria o acesso de ninguém. Uma tela que aceita a alteração e não a
 * aplica seria pior do que tela nenhuma.
 *
 * Mostrar, por outro lado, é verdade hoje: os perfis concedem exatamente o que
 * os papéis concedem, conferido em produção nos dois sentidos.
 */
export default function AdminPerfis() {
  const [permissoes, setPermissoes] = useState<Permissao[]>([]);
  const [perfis, setPerfis] = useState<Perfil[]>([]);
  const [concedidas, setConcedidas] = useState<Set<string>>(new Set());
  const [usuariosPorPerfil, setUsuariosPorPerfil] = useState<Map<string, number>>(new Map());
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let cancelado = false;

    (async () => {
      try {
        const [perms, perfs, vinculos, atribuicoes] = await Promise.all([
          supabase.from('permissoes').select('chave, grupo, rotulo, descricao, ordem').order('ordem'),
          supabase.from('perfis_acesso').select('id, nome, descricao, permissoes_fixas'),
          supabase.from('perfil_permissoes').select('perfil_id, permissao'),
          supabase.from('usuario_perfil').select('perfil_id'),
        ]);

        const falha = perms.error ?? perfs.error ?? vinculos.error ?? atribuicoes.error;
        if (falha) throw falha;
        if (cancelado) return;

        setPermissoes((perms.data ?? []) as Permissao[]);
        setPerfis((perfs.data ?? []) as Perfil[]);
        setConcedidas(new Set((vinculos.data ?? []).map((v) => `${v.perfil_id}::${v.permissao}`)));

        const contagem = new Map<string, number>();
        for (const a of atribuicoes.data ?? []) {
          contagem.set(a.perfil_id, (contagem.get(a.perfil_id) ?? 0) + 1);
        }
        setUsuariosPorPerfil(contagem);
      } catch (e) {
        if (!cancelado) setErro('Não foi possível carregar os perfis de acesso.');
        if (import.meta.env.DEV) console.error(e);
      } finally {
        if (!cancelado) setCarregando(false);
      }
    })();

    return () => { cancelado = true; };
  }, []);

  // Do perfil com menos permissões para o com mais: dá a leitura natural de
  // "degraus" (Corretor → Gerente → Administrador) sem depender de nome fixo,
  // o que continua valendo quando existirem perfis criados pelo administrador.
  const perfisOrdenados = useMemo(() => {
    const quantas = (p: Perfil) =>
      permissoes.filter((perm) => concedidas.has(`${p.id}::${perm.chave}`)).length;
    return [...perfis].sort((a, b) => quantas(a) - quantas(b) || a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [perfis, permissoes, concedidas]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Permissao[]>();
    for (const p of permissoes) {
      if (!mapa.has(p.grupo)) mapa.set(p.grupo, []);
      mapa.get(p.grupo)!.push(p);
    }
    return [...mapa.entries()];
  }, [permissoes]);

  if (carregando) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (erro) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-destructive">{erro}</CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
        <Info className="h-4 w-4 flex-shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p>
            <strong>Somente consulta por enquanto.</strong> Esta matriz mostra o que cada perfil
            permite hoje.
          </p>
          <p className="text-blue-800/80">
            Criar e editar perfis chega na próxima etapa, depois que o sistema passar a decidir o
            acesso por permissão. Antes disso, alterar algo aqui não mudaria o acesso de ninguém.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-lg">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Perfis de acesso
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {perfis.length} perfis · {permissoes.length} permissões
          </p>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/40">
                  <th className="text-left font-semibold px-4 py-3 min-w-[280px]">Permissão</th>
                  {perfisOrdenados.map((perfil) => (
                    <th key={perfil.id} className="px-3 py-3 text-center font-semibold min-w-[130px] align-bottom">
                      <div className="flex flex-col items-center gap-1">
                        <span className="leading-tight">{perfil.nome}</span>
                        <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                          <Users className="h-3 w-3" />
                          {usuariosPorPerfil.get(perfil.id) ?? 0}
                        </span>
                        {perfil.permissoes_fixas && (
                          <Badge
                            variant="outline"
                            className="gap-1 text-[10px] font-normal text-muted-foreground"
                            title="Permissões definidas pelo produto. Não podem ser alteradas."
                          >
                            <Lock className="h-2.5 w-2.5" />
                            fixo
                          </Badge>
                        )}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {grupos.map(([grupo, itens]) => (
                  <Fragment key={grupo}>
                    <tr className="bg-muted/20">
                      <td
                        colSpan={perfisOrdenados.length + 1}
                        className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                      >
                        {grupo}
                      </td>
                    </tr>
                    {itens.map((perm) => (
                      <tr key={perm.chave} className="border-b last:border-0 hover:bg-muted/20">
                        <td className="px-4 py-3">
                          <div className="font-medium">{perm.rotulo}</div>
                          <div className="text-xs text-muted-foreground mt-0.5 leading-snug">
                            {perm.descricao}
                          </div>
                        </td>
                        {perfisOrdenados.map((perfil) => {
                          const tem = concedidas.has(`${perfil.id}::${perm.chave}`);
                          return (
                            <td key={perfil.id} className="px-3 py-3 text-center">
                              {tem ? (
                                <Check
                                  className="h-4 w-4 mx-auto text-emerald-600"
                                  aria-label={`${perfil.nome} tem ${perm.rotulo}`}
                                />
                              ) : (
                                <span
                                  className="text-muted-foreground/40"
                                  aria-label={`${perfil.nome} não tem ${perm.rotulo}`}
                                >
                                  —
                                </span>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Ver e criar as próprias simulações não aparece na lista porque vale para qualquer usuário:
        é o ponto de partida de todo perfil, não uma permissão a conceder.
      </p>
    </div>
  );
}
