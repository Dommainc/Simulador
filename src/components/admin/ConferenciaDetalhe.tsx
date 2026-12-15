import type { ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { Achado, DocumentoConferido } from '@/lib/conferenciaTipos';
import { COR_RESULTADO, ORIENTACAO, ROTULO_RESULTADO, listarDocumentos, type DocumentoRespondido } from '@/lib/conferenciaVisual';
import { MarcaResultado } from '@/components/admin/ConferenciaResumo';

interface Props {
  documentos: DocumentoConferido[];
  /** Na lista do painel, só o que não está correto. */
  soPendentes?: boolean;
}

/**
 * Cada documento com a sua resposta, tudo à vista: nada para abrir. Só o que não está correto
 * ganha linhas embaixo. Usado na aba admin e na simulação.
 */
export function ConferenciaDetalhe({ documentos, soPendentes = false }: Props) {
  const todos = listarDocumentos(documentos);
  if (todos.length === 0) return <p className="text-sm text-[#5b6b8a]">Nenhum documento foi conferido.</p>;

  const lista = soPendentes ? todos.filter((d) => d.resultado !== 'CORRETO') : todos;
  if (lista.length === 0) return null;
  // Dois arquivos do mesmo tipo só se distinguem pelo nome.
  const repetido = (titulo: string) => todos.filter((d) => d.titulo === titulo).length > 1;

  return (
    <ul className="divide-y divide-[#eef1f7]">
      {lista.map((d, i) => (
        <Documento key={`${d.arquivo}-${i}`} doc={d} mostrarArquivo={repetido(d.titulo)} />
      ))}
    </ul>
  );
}

function Documento({ doc, mostrarArquivo }: { doc: DocumentoRespondido; mostrarArquivo: boolean }) {
  const cor = COR_RESULTADO[doc.resultado];
  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-2.5">
        <MarcaResultado resultado={doc.resultado} />
        <div className="min-w-0 flex-1">
          <p className="break-words text-[13.5px] font-bold">{doc.titulo}</p>
          {mostrarArquivo && <p className="break-all text-[11.5px] text-[#5b6b8a]">{doc.arquivo}</p>}
        </div>
        <span className={cn('flex-none text-[12.5px] font-bold', cor.texto)}>{ROTULO_RESULTADO[doc.resultado]}</span>
      </div>

      {doc.pontos.length > 0 && (
        <ul className="mt-2 space-y-2 pl-[30px]">
          {doc.pontos.map((a, i) => (
            <Ponto key={`${a.campo}-${i}`} achado={a} />
          ))}
        </ul>
      )}
      {doc.pontos.length === 0 && doc.resultado === 'CONFERIR' && (
        <p className="mt-1.5 pl-[30px] text-[12.5px] text-[#4b5a78]">Nada neste documento pôde ser confirmado.</p>
      )}
    </li>
  );
}

function Ponto({ achado }: { achado: Achado }) {
  const cor = COR_RESULTADO[achado.status === 'DIVERGENTE' ? 'INCORRETO' : 'CONFERIR'];
  const temValores = Boolean(achado.valor_cv || achado.valor_doc);
  return (
    <li className="text-[12.5px] leading-relaxed text-[#4b5a78]">
      <p className="flex items-center gap-1.5 font-bold text-[#14223d]">
        <span aria-hidden className={cn('h-1.5 w-1.5 flex-none rounded-full', cor.ponto)} />
        <span className="break-words">{achado.campo}</span>
      </p>
      {temValores ? (
        <div className="pl-3">
          <p className="break-words">
            <span>No pré-cadastro:</span> <b className="text-[#14223d]">{achado.valor_cv || '—'}</b>
          </p>
          <p className="break-words">
            <span>No documento:</span> <b className={cor.texto}>{achado.valor_doc || '—'}</b>
          </p>
        </div>
      ) : (
        <p className="break-words pl-3">{achado.detalhe || ORIENTACAO[achado.status]}</p>
      )}
    </li>
  );
}

interface RodapeProps {
  link: string | null;
  /** O aviso só faz sentido quando há um resultado na tela. */
  aviso?: boolean;
  /** Botões que ficam ao lado do link. */
  children?: ReactNode;
}

/** O aviso de que a leitura é de IA, o caminho para o CV e as ações da tela. */
export function ConferenciaRodape({ link, aviso = true, children }: RodapeProps) {
  if (!aviso && !link && !children) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      {aviso && (
        <p className="min-w-0 flex-[1_1_220px] text-[11.5px] leading-normal text-[#5b6b8a]">
          Feita por IA: confirme antes de decidir. Não valida a autenticidade do documento.
        </p>
      )}
      <div className="ml-auto flex flex-wrap gap-2">
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#dfe5f1] bg-white px-3.5 text-[13px] font-bold text-[#2453b8] hover:bg-[#f7f9fd]"
          >
            Abrir no CV <ExternalLink aria-hidden className="h-3.5 w-3.5" />
          </a>
        )}
        {children}
      </div>
    </div>
  );
}
