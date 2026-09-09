import { useRef, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Download, FileUp, Loader2 } from 'lucide-react';
import type { LinhaImport } from '@/lib/valores-import';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

interface UnidadeRef { bloco: string; unidade: string; }

interface Props {
  open: boolean;
  onClose: () => void;
  idEmpreendimento: string;
  unidades: UnidadeRef[]; // lista completa de unidades do mapa (bloco+unidade reais do CVCRM)
}

export function ImportarValoresDialog({ open, onClose, idEmpreendimento, unidades }: Props) {
  const unidadesValidas = new Set(unidades.map((u) => `${u.bloco}::${u.unidade}`));
  const inputRef = useRef<HTMLInputElement>(null);
  const { user } = useAuth() as any;
  const qc = useQueryClient();

  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validas, setValidas] = useState<LinhaImport[]>([]);
  const [invalidas, setInvalidas] = useState<{ linha: number; motivo: string }[]>([]);
  const [naoEncontradas, setNaoEncontradas] = useState<LinhaImport[]>([]);
  const [fileName, setFileName] = useState('');

  const reset = () => {
    setValidas([]); setInvalidas([]); setNaoEncontradas([]); setFileName('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleFile = async (file: File) => {
    setParsing(true);
    try {
      setFileName(file.name);
      // xlsx só é buscado ao selecionar um arquivo para importar, não ao abrir
      // o mapa de disponibilidade.
      const { lerArquivoValores, validarLinhas } = await import('@/lib/valores-import');
      const rows = await lerArquivoValores(file);
      const { validas: v, invalidas: inv } = validarLinhas(rows);

      const matched: LinhaImport[] = [];
      const notFound: LinhaImport[] = [];
      for (const l of v) {
        const key = `${l.bloco}::${l.unidade}`;
        if (unidadesValidas.size > 0 && !unidadesValidas.has(key)) notFound.push(l);
        else matched.push(l);
      }
      setValidas(matched);
      setInvalidas(inv);
      setNaoEncontradas(notFound);
    } catch (e: any) {
      toast.error(`Erro ao ler arquivo: ${e.message ?? e}`);
    } finally {
      setParsing(false);
    }
  };

  const handleConfirmar = async () => {
    if (validas.length === 0) return;
    setSaving(true);
    try {
      const payload = validas.map((l) => ({
        id_empreendimento: idEmpreendimento,
        bloco:           l.bloco,
        unidade:         l.unidade,
        valor_venda:     l.valor_venda,
        valor_avaliacao: l.valor_avaliacao  ?? null,
        area_total:      l.area_total       ?? null,
        area_privativa:  l.area_privativa   ?? null,
        vagas:           l.vagas            ?? null,
        tipo:            l.tipo             ?? null,
      }));
      // upsert em lotes de 500
      for (let i = 0; i < payload.length; i += 500) {
        const slice = payload.slice(i, i + 500);
        const { error } = await (supabase as any)
          .from('unidade_valores')
          .upsert(slice, { onConflict: 'id_empreendimento,bloco,unidade' });
        if (error) throw error;
      }
      toast.success(`${validas.length} valores importados`);
      qc.invalidateQueries({ queryKey: ['unidade-valores', idEmpreendimento] });
      reset();
      onClose();
    } catch (e: any) {
      toast.error(`Falha ao salvar: ${e.message ?? e}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>Importar valores em lote</DialogTitle></DialogHeader>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={async () => {
            const { gerarTemplateDoMapa } = await import('@/lib/valores-import');
            gerarTemplateDoMapa(unidades, 'csv');
          }}>
            <Download className="h-4 w-4 mr-1" /> Template CSV
          </Button>
          <Button variant="outline" size="sm" onClick={async () => {
            const { gerarTemplateDoMapa } = await import('@/lib/valores-import');
            gerarTemplateDoMapa(unidades, 'xlsx');
          }}>
            <Download className="h-4 w-4 mr-1" /> Template XLSX
          </Button>
        </div>

        <Card>
          <CardContent className="p-4 space-y-3">
            <p className="text-sm text-muted-foreground">
              Aceita <b>.csv</b>, <b>.xlsx</b> ou <b>.xls</b>. Colunas obrigatórias: <code>bloco</code>, <code>unidade</code>, <code>valor_venda</code>. Coluna opcional: <code>valor_avaliacao</code>.
            </p>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.xlsx,.xls"
              className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
            />
            <Button onClick={() => inputRef.current?.click()} disabled={parsing}>
              {parsing ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileUp className="h-4 w-4 mr-1" />}
              Selecionar arquivo
            </Button>
            {fileName && <div className="text-xs text-muted-foreground">Arquivo: {fileName}</div>}
          </CardContent>
        </Card>

        {(validas.length > 0 || invalidas.length > 0 || naoEncontradas.length > 0) && (
          <div className="grid grid-cols-3 gap-3 text-sm">
            <Stat label="Válidas" value={validas.length} color="text-emerald-600" />
            <Stat label="Inválidas" value={invalidas.length} color="text-rose-600" />
            <Stat label="Não encontradas no mapa" value={naoEncontradas.length} color="text-amber-600" />
          </div>
        )}

        {invalidas.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-rose-600">Linhas inválidas ({invalidas.length})</summary>
            <ul className="mt-2 space-y-1 max-h-32 overflow-auto">
              {invalidas.slice(0, 50).map((i) => (
                <li key={i.linha}>Linha {i.linha}: {i.motivo}</li>
              ))}
            </ul>
          </details>
        )}

        {naoEncontradas.length > 0 && (
          <details className="text-xs">
            <summary className="cursor-pointer text-amber-600">Não encontradas no mapa ({naoEncontradas.length})</summary>
            <ul className="mt-2 space-y-1 max-h-32 overflow-auto">
              {naoEncontradas.slice(0, 50).map((i, idx) => (
                <li key={idx}>{i.bloco} – {i.unidade}: Venda R$ {i.valor_venda.toLocaleString('pt-BR')}{i.valor_avaliacao != null ? ` | Avaliação R$ ${i.valor_avaliacao.toLocaleString('pt-BR')}` : ''}</li>
              ))}
            </ul>
          </details>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => { reset(); onClose(); }}>Cancelar</Button>
          <Button disabled={validas.length === 0 || saving} onClick={handleConfirmar}>
            {saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : null}
            Importar {validas.length > 0 ? `(${validas.length})` : ''}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="border rounded p-2">
      <div className="text-[10px] uppercase text-muted-foreground">{label}</div>
      <div className={`text-lg font-bold ${color}`}>{value}</div>
    </div>
  );
}
