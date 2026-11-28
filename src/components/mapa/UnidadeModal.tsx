import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { STATUS_LABEL, type MapaUnidade, type UnidadeStatus } from '@/types/mapa';
import { useUnidadeDetalhes, type UnidadeValorRow } from '@/hooks/useMapaDisponibilidade';
import { Loader2, Pencil, Calculator } from 'lucide-react';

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

/** Cor da pílula de status no cabeçalho da unidade (mesma paleta do mapa). */
const PILULA_STATUS: Record<UnidadeStatus, string> = {
  disponivel: 'bg-emerald-500 text-white',
  reservada: 'bg-amber-400 text-black',
  vendida: 'bg-rose-500 text-white',
  bloqueada: 'bg-gray-400 text-white',
  em_processo: 'bg-blue-500 text-white',
  desconhecido: 'bg-zinc-300 text-black',
};

export function UnidadeModal({ open, onClose, unidade, empreendimentoId, empreendimentoNome, valorRow }: Props) {
  const navigate = useNavigate();
  const modoRapida = (useLocation().state as { modo?: string } | null)?.modo === 'rapida';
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
    const property = {
      block:               unidade.bloco,
      unit:                unidade.unidade,
      empreendimento_name: empreendimentoNome,
      sale_value:          valorRow?.valor_venda ?? 0,
      appraisal_value:     detalhes?.valor_avaliacao ?? valorRow?.valor_avaliacao ?? 0,
    };
    // Vindo da simulação rápida, a unidade escolhida volta para ela em vez de abrir a completa.
    if (modoRapida) {
      navigate('/dashboard/simulacao-rapida', { state: { unidade: property } });
      return;
    }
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
            // Ids da unidade no CV, para criar a reserva na unidade que foi escolhida aqui.
            cv_idempreendimento: String(empreendimentoId),
            cv_idunidade:        unidade.id != null ? String(unidade.id) : undefined,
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

  // Características do CVCRM (com a mesma regra de exibição de antes: só o que veio preenchido).
  const caracteristicas: { label: string; valor: string }[] = [];
  if (detalhes?.area_privativa) caracteristicas.push({ label: 'Área privativa', valor: fmtAreaStr(detalhes.area_privativa) });
  if (detalhes?.area_comum) caracteristicas.push({ label: 'Área comum', valor: fmtAreaStr(detalhes.area_comum) });
  if (detalhes?.area_total) caracteristicas.push({ label: 'Área total', valor: fmtAreaStr(detalhes.area_total) });
  if (detalhes?.tipologia) caracteristicas.push({ label: 'Tipologia', valor: detalhes.tipologia });
  if (detalhes?.vagas_garagem) caracteristicas.push({ label: 'Vagas de garagem', valor: String(detalhes.vagas_garagem) });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-[560px] max-h-[90vh] gap-0 overflow-y-auto rounded-[20px] border-[#d6e3f5] p-0 shadow-[0_30px_60px_-20px_rgba(23,42,69,.45)]">
        <div className="flex flex-col gap-2 border-b border-[#e4edf9] px-6 pb-5 pt-6 pr-14">
          <span className="text-[12.5px] font-semibold text-[#5a6f92]">{empreendimentoNome}</span>
          <DialogTitle className="text-[22px] font-bold tracking-[-0.02em] text-[#14223d]">
            {unidade.bloco} · Apto {unidade.unidade}
          </DialogTitle>
          <span className={`inline-flex h-6 w-fit items-center gap-1.5 rounded-full px-2.5 text-[12px] font-semibold ${PILULA_STATUS[unidade.status]}`}>
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {STATUS_LABEL[unidade.status]}
          </span>
        </div>

        <div className="flex flex-col gap-5 px-6 py-5">
          {/* Dados da unidade */}
          <div className="grid grid-cols-3 gap-2.5">
            {[
              { label: 'Bloco / lote', valor: unidade.bloco },
              { label: 'Unidade', valor: unidade.unidade },
              { label: 'Status', valor: STATUS_LABEL[unidade.status] },
            ].map((f) => (
              <div key={f.label} className="flex flex-col gap-1 rounded-xl border border-[#e4edf9] px-3 py-2.5">
                <span className="text-[12px] text-[#5a6f92]">{f.label}</span>
                <span className="text-[14px] font-semibold text-[#14223d]">{f.valor}</span>
              </div>
            ))}
          </div>

          {/* Características técnicas do CVCRM */}
          <div className="flex flex-col gap-2.5">
            <p className="text-[12px] font-semibold uppercase tracking-[0.06em] text-[#7d90b0]">Características</p>
            {loadingDetalhes ? (
              <div className="flex items-center gap-2 py-2 text-sm text-[#5a6f92]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Carregando informações...
              </div>
            ) : caracteristicas.length > 0 ? (
              <div className="grid grid-cols-3 gap-2.5">
                {caracteristicas.map((c) => (
                  <div key={c.label} className="flex flex-col gap-1 rounded-xl border border-[#e4edf9] px-3 py-2.5">
                    <span className="text-[12px] text-[#5a6f92]">{c.label}</span>
                    <span className="text-[14px] font-semibold text-[#14223d]">{c.valor}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-[13px] text-[#5a6f92]">Sem características cadastradas no CV CRM.</p>
            )}
          </div>

          {/* Valores + edição */}
          {editing ? (
            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-[#d6e3f5] bg-[#f0f6fe] p-4">
              <div className="space-y-1">
                <Label className="text-xs text-[#5a6f92]">Valor de venda</Label>
                <Input value={valVenda} onChange={(e) => setValVenda(e.target.value)} placeholder="Ex: 250000" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-[#5a6f92]">Valor de avaliação</Label>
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
            <div className="flex items-center justify-between gap-4 rounded-2xl border border-[#e4edf9] bg-[#f0f6fe] px-5 py-4">
              <div className="grid grid-cols-2 gap-6">
                <div>
                  <div className="text-[12px] text-[#5a6f92]">Valor de venda</div>
                  <div className="text-[20px] font-bold tracking-[-0.01em] text-[#1d3658]">{fmtBRL(valorRow?.valor_venda)}</div>
                </div>
                <div>
                  <div className="text-[12px] text-[#5a6f92]">Valor de avaliação</div>
                  <div className="text-[20px] font-bold tracking-[-0.01em] text-[#14223d]">{fmtBRL(valorRow?.valor_avaliacao)}</div>
                </div>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="flex h-9 flex-none items-center gap-1.5 rounded-[9px] border border-[#c9d9f0] bg-white px-3 text-[13px] font-semibold text-[#14223d] hover:border-[#2c5fb3] hover:text-[#2c5fb3]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </button>
              )}
            </div>
          )}

          {!isDisponivel && (
            <p className="text-[12.5px] text-[#5a6f92]">
              A simulação só abre para unidades disponíveis. Esta unidade está {STATUS_LABEL[unidade.status].toLowerCase()}.
            </p>
          )}
        </div>

        <div className="flex justify-end border-t border-[#e4edf9] px-6 py-4">
          <button
            type="button"
            disabled={!isDisponivel}
            onClick={handleIniciarSimulacao}
            className="flex h-11 items-center gap-2 rounded-[12px] bg-[#2c5fb3] px-[18px] text-[14px] font-semibold text-white shadow-[0_8px_18px_-10px_rgba(29,54,88,.7)] transition hover:bg-[#1d3658] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Calculator className="h-4 w-4" />
            {modoRapida ? 'Usar na simulação rápida' : 'Simular esta unidade'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
