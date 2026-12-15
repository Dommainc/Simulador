import { useMemo } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { passosDoTipo, tipoDaSimulacao } from '@/lib/tiposDeVenda';
import { calculateProSolutoSummary, calculateMonthlyIncomeCeiling } from '@/lib/proSolutoCalculations';
import { calculateTotalFamilyIncome } from '@/lib/calculations';

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;

/**
 * Resumo do assistente em faixa horizontal, logo abaixo da esteira de etapas:
 * progresso, pró-soluto real e teto mensal recalculados a cada campo preenchido,
 * mais cliente, imóvel, venda e ato.
 */
export function ResumoAoVivo() {
  const { state } = useProposal();
  const { proposal, currentStep } = state;
  const { clients, property, approval_letter, simulation_params } = proposal;

  const proSoluto = useMemo(
    () => calculateProSolutoSummary(property, approval_letter, simulation_params).proSolutoReal,
    [property, approval_letter, simulation_params],
  );
  const renda = calculateTotalFamilyIncome(clients);
  const teto = calculateMonthlyIncomeCeiling(renda, simulation_params.has_guarantor);

  const tipo = tipoDaSimulacao(simulation_params);
  const ehDireta = tipo === 'direta';
  const passos = passosDoTipo(tipo);
  const indice = passos.findIndex((s) => s.key === currentStep);
  const progresso = Math.round(((indice + 1) / passos.length) * 100);

  const principal = clients.find((c) => c.isMainProponent) ?? clients[0];
  const imovel = [property.empreendimento_name, property.block, property.unit].filter(Boolean).join(' · ');

  const linhas = [
    { l: 'Cliente', v: principal?.full_name || 'A definir' },
    { l: 'Imóvel', v: imovel || 'Não definido' },
    { l: 'Valor de venda', v: property.sale_value ? brl(property.sale_value) : '—' },
    { l: 'Ato', v: simulation_params.entry_ato ? brl(simulation_params.entry_ato) : '—' },
  ];

  return (
    <div className="rounded-xl bg-[#0d1b33] px-4 py-3 text-white">
      <div className="flex items-center justify-between text-[11px] font-bold text-[#a9b4c9]">
        <span>Resumo ao vivo</span>
        <span>{progresso}%</span>
      </div>
      <div className="mb-3 mt-1.5 h-1 overflow-hidden rounded-md bg-[#31415d]">
        <div className="h-full rounded-md bg-[#2c4f9e] transition-[width] duration-300" style={{ width: `${progresso}%` }} />
      </div>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        <div className="min-w-[160px]">
          <div className="text-[11px] font-bold text-[#a9b4c9]">
            {ehDireta ? 'Saldo parcelado com a construtora' : 'Pró-soluto real'}
          </div>
          <div className="text-[20px] font-bold tracking-[-0.01em] text-[#9db4e8]">{brl(proSoluto)}</div>
          {!ehDireta && (
            <div className="text-[11px] font-semibold text-[#a9b4c9]">
              {renda > 0 ? `Teto mensal ${brl(teto)}` : 'Teto mensal após informar a renda'}
            </div>
          )}
        </div>
        {linhas.map((x) => (
          <div key={x.l} className="min-w-[110px] max-w-[200px]">
            <div className="text-[10px] font-bold uppercase tracking-[0.04em] text-[#74849c]">{x.l}</div>
            <div className="mt-px break-words text-[13px] font-bold text-white">{x.v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
