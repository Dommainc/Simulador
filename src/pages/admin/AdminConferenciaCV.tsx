import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { ExternalLink, Loader2 } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import AgenteConferenciaCard from '@/components/admin/AgenteConferenciaCard';
import { ConferenciaDetalhe } from '@/components/admin/ConferenciaDetalhe';
import { SeloResultado } from '@/components/admin/ConferenciaResumo';
import { cn } from '@/lib/utils';
import type { Conferencia } from '@/lib/conferenciaTipos';
import { resultadoDoVeredito, type Resultado } from '@/lib/conferenciaVisual';

/**
 * Resultados do agente de conferência de documentos (repositório agente-conferencia-cv).
 * Só leitura: a tabela `conferencias_cv` é gravada pelo agente com a service role, e o
 * RLS deixa ler apenas quem tem a permissão `conferencia_cv.ver`.
 */

const LIMITE = 200;
const FILTROS: { valor: Resultado | 'TODOS'; rotulo: string }[] = [
  { valor: 'TODOS', rotulo: 'Todas' },
  { valor: 'INCORRETO', rotulo: 'Incorretas' },
  { valor: 'CONFERIR', rotulo: 'Conferir' },
  { valor: 'CORRETO', rotulo: 'Corretas' },
];

export default function AdminConferenciaCV() {
  const [linhas, setLinhas] = useState<Conferencia[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Resultado | 'TODOS'>('TODOS');

  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCarregando(true);
      // A tabela ainda não está nos tipos gerados; o tipo é declarado aqui.
      const { data, error } = await (supabase as unknown as {
        from: (t: string) => {
          select: (c: string) => {
            order: (c: string, o: { ascending: boolean }) => {
              limit: (n: number) => Promise<{ data: Conferencia[] | null; error: { message: string } | null }>;
            };
          };
        };
      })
        .from('conferencias_cv')
        .select('*')
        .order('gerado_em', { ascending: false })
        .limit(LIMITE);
      if (cancelado) return;
      if (error) setErro(error.message);
      else setLinhas(data ?? []);
      setCarregando(false);
    })();
    return () => {
      cancelado = true;
    };
  }, []);

  const doResultado = (valor: Resultado | 'TODOS') =>
    valor === 'TODOS' ? linhas : linhas.filter((l) => resultadoDoVeredito(l.veredito) === valor);
  const visiveis = doResultado(filtro);

  if (carregando) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (erro) {
    return <p className="text-sm text-destructive">Não foi possível carregar as conferências: {erro}</p>;
  }

  return (
    <div className="space-y-4">
      <AgenteConferenciaCard />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filtrar pelo resultado" className="flex flex-wrap gap-[3px] rounded-xl bg-[#dbe7f8] p-[3px]">
          {FILTROS.map(({ valor, rotulo }) => (
            <button
              key={valor}
              type="button"
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
              className={cn(
                'min-h-10 rounded-[9px] px-3 text-[12.5px] font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                filtro === valor ? 'bg-white text-[#14223d] shadow-sm' : 'text-[#4b5a78] hover:bg-white/60',
              )}
            >
              {rotulo} <span className="ml-0.5 text-[11.5px] tabular-nums text-[#4b5a78]">{doResultado(valor).length}</span>
            </button>
          ))}
        </div>
        {linhas.length >= LIMITE && <span className="text-xs text-[#5b6b8a]">Só as últimas {LIMITE}.</span>}
      </div>

      {visiveis.length === 0 ? (
        <p className="py-8 text-center text-sm text-[#5b6b8a]">Nenhuma conferência encontrada.</p>
      ) : (
        <>
          <ul className="divide-y divide-[#eef1f7] overflow-hidden rounded-2xl border border-[#d6e3f5] bg-white">
            {visiveis.map((l) => (
              <li key={l.id} className="space-y-3 px-[18px] py-4">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-extrabold">{l.cliente_nome ?? '—'}</p>
                    <p className="text-xs tabular-nums text-[#5b6b8a]">
                      Pré-cadastro #{l.idprecadastro} · {format(new Date(l.gerado_em), 'dd/MM/yyyy HH:mm', { locale: ptBR })}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <SeloResultado veredito={l.veredito} />
                    {l.link && (
                      <a
                        href={l.link}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center gap-1 text-[12.5px] font-bold text-[#2453b8] hover:underline"
                      >
                        Abrir no CV <ExternalLink aria-hidden className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>
                {resultadoDoVeredito(l.veredito) !== 'CORRETO' && (
                  <div className="max-w-[560px]">
                    <ConferenciaDetalhe documentos={l.documentos} soPendentes />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[11.5px] text-[#5b6b8a]">Feita por IA: confirme antes de decidir. Não valida a autenticidade do documento.</p>
        </>
      )}
    </div>
  );
}
