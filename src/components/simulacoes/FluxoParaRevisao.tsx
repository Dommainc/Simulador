import { useMemo } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { tipoDaSimulacao } from '@/lib/tiposDeVenda';
import { ultimoMesComEntrada } from '@/lib/parcelasEntrada';

interface LinhaFluxo {
  month: number;
  date: string;
  proSolutoPayment?: number;
  constructionFee?: number;
  financingInstallment?: number;
  isFinancingInstallmentMonth?: boolean;
}

const brl = (v: number) => (v > 0 ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Math.round(v * 100) / 100) : '—');
const dataBr = (iso: string) => {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'dd/MM/yyyy', { locale: ptBR });
};

/**
 * Tabela do fluxo de pagamento de uma simulação já salva, só leitura, para quem aprova
 * conferir sem baixar o PDF. Mesmas colunas e mesmo filtro de meses do PDF da intenção.
 */
export function FluxoParaRevisao({ dados }: { dados: Record<string, any> | null }) {
  const info = useMemo(() => {
    const fluxo: LinhaFluxo[] = Array.isArray(dados?.flow) ? dados!.flow : [];
    const direta = (dados?.tipoVenda ?? tipoDaSimulacao(dados?.simulation_params)) === 'direta';
    const linhas = fluxo.filter((r) => (r.proSolutoPayment ?? 0) > 0 || (r.constructionFee ?? 0) > 0 || (r.financingInstallment ?? 0) > 0);
    const renda = Number(dados?.totalFamilyIncome) || 0;
    const ultima = ultimoMesComEntrada(fluxo.map((r) => ({ month: r.month, proSolutoPayment: r.proSolutoPayment ?? 0 })));
    return { direta, linhas, renda, ultima };
  }, [dados]);

  if (info.linhas.length === 0) {
    return <p className="rounded-2xl border border-[#d6e3f5] bg-white p-6 text-sm text-[#5a6f92]">Esta simulação não tem fluxo de pagamento salvo.</p>;
  }

  let anoAtual = '';
  const colunas = info.direta ? 5 : 7;

  return (
    <section aria-label="Fluxo de pagamento" className="overflow-hidden rounded-[18px] border border-[#d6e3f5] bg-white">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#e4edf9] px-6 py-4">
        <h3 className="text-[16px] font-bold text-[#14223d]">Fluxo de pagamento mês a mês</h3>
        {info.ultima !== null && <span className="text-[12.5px] text-[#5a6f92]">Prazo da entrada: {info.ultima} meses</span>}
      </div>
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full min-w-[640px] border-collapse text-[13px] tabular-nums">
          <thead className="sticky top-0 z-10 bg-[#1d3658] text-white">
            <tr>
              <th className="px-3 py-2 text-center font-semibold">Mês</th>
              <th className="px-3 py-2 text-center font-semibold">Data</th>
              <th className="px-3 py-2 text-right font-semibold">{info.direta ? 'Parcela' : 'Entrada'}</th>
              {!info.direta && <th className="px-3 py-2 text-right font-semibold">Taxa de obra estimada</th>}
              <th className="px-3 py-2 text-right font-semibold">{info.direta ? 'Total' : 'Total comprometido'}</th>
              {!info.direta && <th className="px-3 py-2 text-left font-semibold">Obs.</th>}
              {!info.direta && <th className="px-3 py-2 text-center font-semibold">Comprometimento</th>}
            </tr>
          </thead>
          <tbody>
            {info.linhas.flatMap((r, i) => {
              const ano = String(r.date).slice(0, 4);
              const fin = !!r.isFinancingInstallmentMonth;
              const entrada = r.proSolutoPayment ?? 0;
              const taxa = fin ? (r.financingInstallment ?? 0) : (r.constructionFee ?? 0);
              const total = entrada + (info.direta ? 0 : taxa);
              const comp = info.renda > 0 && total > 0 ? `${((total / info.renda) * 100).toFixed(1).replace('.', ',')}%` : '—';
              const cabecalhoAno = ano !== anoAtual;
              anoAtual = ano;
              return [
                cabecalhoAno && (
                  <tr key={`ano-${ano}-${i}`} className="bg-[#e8f0fb]">
                    <td colSpan={colunas} className="px-3 py-1.5 text-[12px] font-bold text-[#1d3658]">{ano}</td>
                  </tr>
                ),
                <tr key={`m-${r.month}-${i}`} className={`border-t border-[#e4edf9] ${fin ? 'bg-[#fff6e5]' : i % 2 ? 'bg-[#f7faff]' : 'bg-white'}`}>
                  <td className="px-3 py-1.5 text-center">{r.month}</td>
                  <td className="px-3 py-1.5 text-center">{dataBr(r.date)}</td>
                  <td className="px-3 py-1.5 text-right">{brl(entrada)}</td>
                  {!info.direta && <td className="px-3 py-1.5 text-right">{brl(taxa)}</td>}
                  <td className="px-3 py-1.5 text-right font-semibold">{brl(total)}</td>
                  {!info.direta && <td className="px-3 py-1.5 text-[12px] text-[#5a6f92]">{fin ? 'Prestação de financiamento' : ''}</td>}
                  {!info.direta && <td className="px-3 py-1.5 text-center">{comp}</td>}
                </tr>,
              ];
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
