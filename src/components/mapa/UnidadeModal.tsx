import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { STATUS_LABEL, type MapaUnidade } from '@/types/mapa';
import type { UnidadeValorRow } from '@/hooks/useMapaDisponibilidade';

interface Props {
  open: boolean;
  onClose: () => void;
  unidade: MapaUnidade | null;
  empreendimentoId: string;
  empreendimentoNome: string;
  valorRow: UnidadeValorRow | null;
}

const fmtBRL = (v?: number | null) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function UnidadeModal({ open, onClose, unidade, empreendimentoId, empreendimentoNome, valorRow }: Props) {
  const navigate = useNavigate();
  const { isAdmin, user } = useAuth() as any;
  const canEdit = isAdmin;
  const qc = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [valVenda, setValVenda] = useState<string>('');
  const [valAvaliacao, setValAvaliacao] = useState<string>('');
  const [saving, setSaving] = useState(false);

  if (!unidade) return null;

  const isDisponivel = unidade.status === 'disponivel';

  const handleOpenEdit = () => {
    setValVenda(valorRow?.valor_venda != null ? String(valorRow.valor_venda) : '');
    setValAvaliacao(valorRow?.valor_avaliacao != null ? String(valorRow.valor_avaliacao) : '');
    setEditing(true);
  };

  const handleCancelEdit = () => {
    setEditing(false);
  };

  const handleIniciarSimulacao = () => {
    navigate('/dashboard/nova-simulacao', {
      state: {
        resetKey: Date.now(),
        loadSimulation: {
          _fromMapa: true,
          property: {
            block:           unidade.bloco,
            unit:            unidade.unidade,
            empreendimento_name: empreendimentoNome,
            sale_value:      valorRow?.valor_venda      ?? 0,
            appraisal_value: valorRow?.valor_avaliacao  ?? 0,
          },
        },
      },
    });
  };

  const parseNum = (s: string) => {
    const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return isNaN(n) || n < 0 ? null : n;
  };

  const handleSalvarValor = async () => {
    setSaving(true);
    try {
      const venda     = parseNum(valVenda);
      const avaliacao = parseNum(valAvaliacao);

      if (valVenda && venda === null) { toast.error('Valor de venda inválido'); return; }
      if (valAvaliacao && avaliacao === null) { toast.error('Valor de avaliação inválido'); return; }

      const { error } = await (supabase as any).from('unidade_valores').upsert(
        {
          id_empreendimento: empreendimentoId,
          bloco:             unidade.bloco,
          unidade:           unidade.unidade,
          valor_venda:       venda,
          valor_avaliacao:   avaliacao,
          atualizado_em:     new Date().toISOString(),
          atualizado_por:    user?.id,
        },
        { onConflict: 'id_empreendimento,bloco,unidade' }
      );
      if (error) throw error;
      toast.success('Valores atualizados');
      setEditing(false);
      qc.invalidateQueries({ queryKey: ['unidade-valores', empreendimentoId] });
    } catch (e: any) {
      toast.error(e.message ?? 'Erro ao salvar');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Informações da Unidade</DialogTitle>
        </DialogHeader>

        <Button className="w-full" disabled={!isDisponivel} onClick={handleIniciarSimulacao}>
          INICIAR UMA NOVA SIMULAÇÃO
        </Button>
        {!isDisponivel && (
          <p className="text-xs text-muted-foreground -mt-2">
            Disponível apenas para unidades com status "Disponível". Status atual: {STATUS_LABEL[unidade.status]}.
          </p>
        )}

        {/* Dados do empreendimento */}
        <div className="grid grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs uppercase text-muted-foreground">Empreendimento</div>
            <div>{empreendimentoNome}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Bloco / Lote</div>
            <div>{unidade.bloco}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Unidade</div>
            <div>{unidade.unidade}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Status</div>
            <div>{STATUS_LABEL[unidade.status]}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Área Total</div>
            <div>{unidade.area_total ? `${unidade.area_total} m²` : '—'}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Área Privativa</div>
            <div>{unidade.area_privativa ? `${unidade.area_privativa} m²` : '—'}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Vagas</div>
            <div>{unidade.vagas ?? '—'}</div>
          </div>
          <div>
            <div className="text-xs uppercase text-muted-foreground">Tipo</div>
            <div>{unidade.tipo ?? '—'}</div>
          </div>
          {unidade.descricao && (
            <div className="col-span-2">
              <div className="text-xs uppercase text-muted-foreground">Descrição</div>
              <div className="text-xs">{unidade.descricao}</div>
            </div>
          )}
        </div>

        {/* Valores */}
        <div className="border-t pt-3 space-y-3">
          {editing ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs uppercase text-muted-foreground">Valor de Venda</Label>
                <Input
                  value={valVenda}
                  onChange={(e) => setValVenda(e.target.value)}
                  placeholder="Ex: 250000"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs uppercase text-muted-foreground">Valor de Avaliação</Label>
                <Input
                  value={valAvaliacao}
                  onChange={(e) => setValAvaliacao(e.target.value)}
                  placeholder="Ex: 240000"
                />
              </div>
              <div className="col-span-2 flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={handleCancelEdit}>Cancelar</Button>
                <Button size="sm" disabled={saving} onClick={handleSalvarValor}>
                  {saving ? 'Salvando...' : 'Salvar'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xs uppercase text-muted-foreground">Valor de Venda</div>
                <div className="text-lg font-semibold">{fmtBRL(valorRow?.valor_venda)}</div>
              </div>
              <div>
                <div className="text-xs uppercase text-muted-foreground">Valor de Avaliação</div>
                <div className="text-lg font-semibold">{fmtBRL(valorRow?.valor_avaliacao)}</div>
              </div>
              {canEdit && (
                <div className="col-span-2 flex justify-end">
                  <Button variant="outline" size="sm" onClick={handleOpenEdit}>Editar valores</Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
