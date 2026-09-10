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
import { useUnidadeDetalhes, type UnidadeValorRow } from '@/hooks/useMapaDisponibilidade';
import { Loader2 } from 'lucide-react';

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

const fmtM2 = (v?: number | null) =>
  v == null ? '—' : `${v.toLocaleString('pt-BR')} m²`;

/** Formata string de área vinda do CVCRM (ex: "68.110000") para "68,11 m²" */
const fmtAreaStr = (s: string) => {
  const n = parseFloat(s);
  if (isNaN(n)) return `${s} m²`;
  return `${n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} m²`;
};

export function UnidadeModal({ open, onClose, unidade, empreendimentoId, empreendimentoNome, valorRow }: Props) {
  const navigate = useNavigate();
  const { can, user } = useAuth();
  const canEdit = can('mapa.editar_valores');
  const qc = useQueryClient();

  const [editing, setEditing] = useState(false);
  const [valVenda, setValVenda]         = useState('');
  const [valAvaliacao, setValAvaliacao] = useState('');
  const [valAreaTotal, setValAreaTotal] = useState('');
  const [valAreaPriv, setValAreaPriv]   = useState('');
  const [valVagas, setValVagas]         = useState('');
  const [valTipo, setValTipo]           = useState('');
  const [saving, setSaving] = useState(false);

  const { data: detalhes, isLoading: loadingDetalhes } = useUnidadeDetalhes(
    empreendimentoId,
    unidade?.id
  );

  // Debug: log raw CVCRM response to identify correct field names
  if (detalhes && import.meta.env.DEV) {
    console.log('[UnidadeModal] detalhes CVCRM:', detalhes);
    console.log('[UnidadeModal] _raw:', (detalhes as any)._raw);
    console.log('[UnidadeModal] unidade.id:', unidade?.id);
  }

  if (!unidade) return null;

  const isDisponivel = unidade.status === 'disponivel';

  // Área e vagas vêm do valorRow (banco local), fallback para o que vier do CVCRM
  const areaTotal    = valorRow?.area_total     ?? unidade.area_total;
  const areaPriv     = valorRow?.area_privativa ?? unidade.area_privativa;
  const vagas        = valorRow?.vagas          ?? unidade.vagas;
  const tipo         = valorRow?.tipo           ?? unidade.tipo;

  const handleOpenEdit = () => {
    setValVenda(valorRow?.valor_venda       != null ? String(valorRow.valor_venda)       : '');
    setValAvaliacao(valorRow?.valor_avaliacao != null ? String(valorRow.valor_avaliacao) : '');
    setValAreaTotal(areaTotal != null ? String(areaTotal) : '');
    setValAreaPriv(areaPriv   != null ? String(areaPriv)  : '');
    setValVagas(vagas         != null ? String(vagas)     : '');
    setValTipo(tipo           ?? '');
    setEditing(true);
  };

  const handleCancelEdit = () => setEditing(false);

  const handleIniciarSimulacao = () => {
    navigate('/dashboard/nova-simulacao', {
      state: {
        resetKey: Date.now(),
        loadSimulation: {
          _fromMapa: true,
          property: {
            block:               unidade.bloco,
            unit:                unidade.unidade,
            empreendimento_name: empreendimentoNome,
            sale_value:          valorRow?.valor_venda ?? 0,
            // Valor de avaliação: prioriza o pré-cadastro do CVCRM; fallback para valor local
            appraisal_value:     detalhes?.valor_avaliacao ?? valorRow?.valor_avaliacao ?? 0,
          },
        },
      },
    });
  };

  const parseNum = (s: string) => {
    if (!s.trim()) return null;
    const n = parseFloat(s.replace(/\./g, '').replace(',', '.'));
    return isNaN(n) || n < 0 ? null : n;
  };

  const handleSalvarValor = async () => {
    setSaving(true);
    try {
      const venda     = parseNum(valVenda);
      const avaliacao = parseNum(valAvaliacao);
      const aTotal    = parseNum(valAreaTotal);
      const aPriv     = parseNum(valAreaPriv);
      const nVagas    = parseNum(valVagas);

      if (valVenda     && venda     === null) { toast.error('Valor de venda inválido');     return; }
      if (valAvaliacao && avaliacao === null) { toast.error('Valor de avaliação inválido'); return; }
      if (valAreaTotal && aTotal    === null) { toast.error('Área total inválida');          return; }
      if (valAreaPriv  && aPriv     === null) { toast.error('Área privativa inválida');      return; }
      if (valVagas     && nVagas    === null) { toast.error('Número de vagas inválido');     return; }

      const { error } = await (supabase as any).from('unidade_valores').upsert(
        {
          id_empreendimento: empreendimentoId,
          bloco:             unidade.bloco,
          unidade:           unidade.unidade,
          valor_venda:       venda,
          valor_avaliacao:   avaliacao,
          area_total:        aTotal,
          area_privativa:    aPriv,
          vagas:             nVagas,
          tipo:              valTipo.trim() || null,
        },
        { onConflict: 'id_empreendimento,bloco,unidade' }
      );
      if (error) throw error;
      toast.success('Informações atualizadas');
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
          INICIAR SIMULAÇÃO
        </Button>
        {!isDisponivel && (
          <p className="text-xs text-muted-foreground -mt-2">
            Disponível apenas para unidades com status "Disponível". Status atual: {STATUS_LABEL[unidade.status]}.
          </p>
        )}

        {/* Dados da unidade */}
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
        </div>

        {/* Detalhes técnicos do CVCRM */}
        <div className="border-t pt-3">
          <p className="text-xs uppercase font-semibold text-muted-foreground mb-2">Características</p>
          {loadingDetalhes ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Carregando informações...
            </div>
          ) : detalhes ? (
            <div className="grid grid-cols-2 gap-3 text-sm">
              {detalhes.area_privativa && detalhes.area_privativa !== '' && (
                <div>
                  <div className="text-xs uppercase text-muted-foreground">Área Privativa</div>
                  <div>{fmtAreaStr(detalhes.area_privativa)}</div>
                </div>
              )}
              {detalhes.area_comum && detalhes.area_comum !== '' && (
                <div>
                  <div className="text-xs uppercase text-muted-foreground">Área Comum</div>
                  <div>{fmtAreaStr(detalhes.area_comum)}</div>
                </div>
              )}
              {detalhes.area_total && detalhes.area_total !== '' && (
                <div>
                  <div className="text-xs uppercase text-muted-foreground">Área Total</div>
                  <div>{fmtAreaStr(detalhes.area_total)}</div>
                </div>
              )}
              {detalhes.tipologia && detalhes.tipologia !== '' && (
                <div>
                  <div className="text-xs uppercase text-muted-foreground">Tipologia</div>
                  <div>{detalhes.tipologia}</div>
                </div>
              )}
              {detalhes.vagas_garagem && detalhes.vagas_garagem !== '' && (
                <div>
                  <div className="text-xs uppercase text-muted-foreground">Vagas de Garagem</div>
                  <div>{detalhes.vagas_garagem}</div>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Valores + edição */}
        <div className="border-t pt-3 space-y-3">
          {editing ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs uppercase text-muted-foreground">Valor de Venda</Label>
                <Input value={valVenda} onChange={(e) => setValVenda(e.target.value)} placeholder="Ex: 250000" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs uppercase text-muted-foreground">Valor de Avaliação</Label>
                <Input value={valAvaliacao} onChange={(e) => setValAvaliacao(e.target.value)} placeholder="Ex: 240000" />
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
                  <Button variant="outline" size="sm" onClick={handleOpenEdit}>Editar informações</Button>
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
