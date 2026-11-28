import { Fragment, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Loader2, ExternalLink, ChevronDown, ChevronUp } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

/**
 * Resultados do agente de conferência de documentos (repositório agente-conferencia-cv).
 * Só leitura: a tabela `conferencias_cv` é gravada pelo agente com a service role, e o
 * RLS deixa ler apenas quem tem a permissão `conferencia_cv.ver`.
 */

type Veredito = 'DIVERGENCIA' | 'INCOMPLETO' | 'REVISAR' | 'OK';

interface Achado {
  campo: string;
  status: 'OK' | 'ATENCAO' | 'DIVERGENTE' | 'NAO_VERIFICADO' | 'INFO';
  detalhe?: string;
  valor_cv?: string;
  valor_doc?: string;
}

interface DocumentoConferido {
  arquivo: string;
  tipo_cv?: string;
  categoria?: string;
  achados: Achado[];
}

interface Conferencia {
  id: string;
  idprecadastro: number;
  cliente_nome: string | null;
  situacao: string | null;
  veredito: Veredito;
  contagem: { DIVERGENTE?: number; ATENCAO?: number; NAO_VERIFICADO?: number };
  documentos: DocumentoConferido[];
  link: string | null;
  gerado_em: string;
}

const ROTULO: Record<Veredito, string> = {
  DIVERGENCIA: 'Divergência',
  INCOMPLETO: 'Incompleto',
  REVISAR: 'Revisar',
  OK: 'OK',
};

const ESTILO: Record<Veredito, 'destructive' | 'secondary' | 'outline' | 'default'> = {
  DIVERGENCIA: 'destructive',
  INCOMPLETO: 'secondary',
  REVISAR: 'outline',
  OK: 'default',
};

const STATUS_ROTULO: Record<Achado['status'], string> = {
  OK: 'OK',
  ATENCAO: 'Atenção',
  DIVERGENTE: 'Divergente',
  NAO_VERIFICADO: 'Não conferido',
  INFO: 'Info',
};

const LIMITE = 200;

export default function AdminConferenciaCV() {
  const [linhas, setLinhas] = useState<Conferencia[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Veredito | 'TODOS'>('TODOS');
  const [abertas, setAbertas] = useState<Set<string>>(new Set());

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

  const visiveis = filtro === 'TODOS' ? linhas : linhas.filter((l) => l.veredito === filtro);

  const alternar = (id: string) =>
    setAbertas((atual) => {
      const proxima = new Set(atual);
      if (proxima.has(id)) proxima.delete(id);
      else proxima.add(id);
      return proxima;
    });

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
      <div className="flex flex-wrap items-center gap-2">
        {(['TODOS', 'DIVERGENCIA', 'INCOMPLETO', 'REVISAR', 'OK'] as const).map((valor) => (
          <Button
            key={valor}
            size="sm"
            variant={filtro === valor ? 'default' : 'outline'}
            onClick={() => setFiltro(valor)}
          >
            {valor === 'TODOS' ? 'Todas' : ROTULO[valor]}
          </Button>
        ))}
        <span className="ml-auto text-sm text-muted-foreground">
          {visiveis.length} de {linhas.length} (últimas {LIMITE})
        </span>
      </div>

      {visiveis.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted-foreground">Nenhuma conferência encontrada.</p>
      ) : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Pré-cadastro</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Veredito</TableHead>
                  <TableHead className="text-right">Divergentes</TableHead>
                  <TableHead className="text-right">Atenção</TableHead>
                  <TableHead className="text-right">Não conferidos</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visiveis.map((l) => {
                  const aberta = abertas.has(l.id);
                  return (
                    <Fragment key={l.id}>
                      <TableRow className="cursor-pointer" onClick={() => alternar(l.id)}>
                        <TableCell className="whitespace-nowrap">
                          {format(new Date(l.gerado_em), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                        </TableCell>
                        <TableCell>#{l.idprecadastro}</TableCell>
                        <TableCell>{l.cliente_nome ?? '—'}</TableCell>
                        <TableCell>
                          <Badge variant={ESTILO[l.veredito]}>{ROTULO[l.veredito]}</Badge>
                        </TableCell>
                        <TableCell className="text-right">{l.contagem?.DIVERGENTE ?? 0}</TableCell>
                        <TableCell className="text-right">{l.contagem?.ATENCAO ?? 0}</TableCell>
                        <TableCell className="text-right">{l.contagem?.NAO_VERIFICADO ?? 0}</TableCell>
                        <TableCell>
                          {aberta ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                        </TableCell>
                      </TableRow>
                      {aberta && (
                        <TableRow>
                          <TableCell colSpan={8} className="bg-muted/30">
                            <div className="space-y-3 py-2">
                              {l.link && (
                                <a
                                  href={l.link}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-sm text-primary underline"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  Abrir no CV <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                              {l.documentos.map((doc) => (
                                <div key={doc.arquivo} className="space-y-1">
                                  <p className="text-sm font-medium">
                                    {doc.arquivo}
                                    {doc.tipo_cv ? <span className="text-muted-foreground"> · {doc.tipo_cv}</span> : null}
                                  </p>
                                  <ul className="space-y-1 pl-4 text-sm">
                                    {doc.achados.map((a, i) => (
                                      <li key={i}>
                                        <span className="font-medium">[{STATUS_ROTULO[a.status]}]</span> {a.campo}
                                        {a.valor_cv || a.valor_doc ? (
                                          <span className="text-muted-foreground">
                                            {' '}· CV: {a.valor_cv ?? '—'} · Doc: {a.valor_doc ?? '—'}
                                          </span>
                                        ) : null}
                                        {a.detalhe ? <span className="text-muted-foreground"> — {a.detalhe}</span> : null}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              ))}
                              <p className="text-xs text-muted-foreground">
                                Conferência feita por IA: confirme os pontos antes de decidir. Não valida autenticidade do documento.
                              </p>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
