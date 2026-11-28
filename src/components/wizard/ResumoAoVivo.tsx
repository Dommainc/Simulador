import { useMemo } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { passosDoTipo, tipoDaSimulacao } from '@/lib/tiposDeVenda';
import { calculateProSolutoSummary, calculateMonthlyIncomeCeiling } from '@/lib/proSolutoCalculations';
import { calculateTotalFamilyIncome } from '@/lib/calculations';

const brl = (v: number) => `R$ ${Math.round(v).toLocaleString('pt-BR')}`;

/**
 * Resumo lateral do assistente: progresso, pró-soluto real e teto mensal
 * recalculados a cada campo preenchido, mais cliente, imóvel, venda e ato.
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
    <div className="sticky top-0 flex flex-col gap-3">
      <div className="rounded-2xl bg-[#0d1b33] p-[22px] text-white">
        <div className="flex items-center justify-between text-[13px] font-bold text-[#a9b4c9]">
          <span>Resumo ao vivo</span>
          <span>{progresso}%</span>
        </div>
        <div className="mb-[18px] mt-2.5 h-1.5 overflow-hidden rounded-md bg-[#31415d]">
          <div className="h-full rounded-md bg-[#2c4f9e] transition-[width] duration-300" style={{ width: `${progresso}%` }} />
        </div>
        <div className="text-[13px] font-bold text-[#a9b4c9]">
          {ehDireta ? 'Saldo parcelado com a construtora' : 'Pró-soluto real'}
        </div>
        <div className="mt-0.5 text-[32px] font-bold tracking-[-0.02em] text-[#9db4e8]">{brl(proSoluto)}</div>
        {!ehDireta && (
          <div className="mt-0.5 text-[13px] font-semibold text-[#a9b4c9]">
            {renda > 0 ? `Teto mensal ${brl(teto)}` : 'Teto mensal após informar a renda'}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-3 rounded-2xl border border-[#e6ecf5] px-5 py-[18px] text-sm font-semibold text-[#44546e]">
        {linhas.map((x) => (
          <div key={x.l}>
            <div className="text-xs font-bold uppercase tracking-[0.04em] text-[#74849c]">{x.l}</div>
            <div className="mt-px break-words font-bold text-[#0d1b33]">{x.v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
