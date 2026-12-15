import { useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { tipoDaSimulacao } from '@/lib/tiposDeVenda';
import { ultimoMesComEntrada } from '@/lib/parcelasEntrada';
import type { ProSolutoFlowRow } from '@/lib/proSolutoCalculations';
import { aplicarEntradas, saldoDoProSoluto, type EntradasPorMes } from '@/lib/fluxoEntradaAprovacao';

interface LinhaFluxo {
  month: number;
  date: string;
  proSolutoPayment?: number;
  constructionFee?: number;
  financingInstallment?: number;
  isFinancingInstallmentMonth?: boolean;
}

/** Modo de edição para quem aprova: as entradas são distribuídas a partir do pró-soluto total. */
export interface EdicaoFluxo {
  proSolutoTotal: number;
  salvando: boolean;
  onAprovar: (fluxoEditado: ProSolutoFlowRow[]) => void;
}

const brl = (v: number) => (v > 0 ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Math.round(v * 100) / 100) : '—');
const moeda = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(v);

function ResumoValor({ rotulo, valor, erro = false, ok = false }: { rotulo: string; valor: number; erro?: boolean; ok?: boolean }) {
  const cor = erro ? 'text-[#b42318]' : ok ? 'text-[#067647]' : 'text-[#14223d]';
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-[#e4edf9] px-3.5 py-2.5">
      <span className="text-[12px] text-[#5a6f92]">{rotulo}</span>
      <span className={`text-[15px] font-bold tabular-nums ${cor}`}>{moeda(valor)}</span>
    </div>
  );
}
const dataBr = (iso: string) => {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? '—' : format(d, 'dd/MM/yyyy', { locale: ptBR });
};

/**
 * Tabela do fluxo de pagamento de uma simulação já salva, só leitura, para quem aprova
 * conferir sem baixar o PDF. Mesmas colunas e mesmo filtro de meses do PDF da intenção.
 */
export function FluxoParaRevisao({ dados, edicao }: { dados: Record<string, any> | null; edicao?: EdicaoFluxo }) {
  // Entradas digitadas pelo aprovador (mês → valor). Zera quando troca de simulação.
  const [entradas, setEntradas] = useState<EntradasPorMes>({});
  useEffect(() => setEntradas({}), [dados]);

  const info = useMemo(() => {
    const fluxo = (Array.isArray(dados?.flow) ? dados!.flow : []) as ProSolutoFlowRow[];
    const direta = (dados?.tipoVenda ?? tipoDaSimulacao(dados?.simulation_params)) === 'direta';
    const linhas = fluxo.filter((r) => (r.proSolutoPayment ?? 0) > 0 || (r.constructionFee ?? 0) > 0 || (r.financingInstallment ?? 0) > 0);
    const renda = Number(dados?.totalFamilyIncome) || 0;
    const ultima = ultimoMesComEntrada(fluxo.map((r) => ({ month: r.month, proSolutoPayment: r.proSolutoPayment ?? 0 })));
    return { direta, linhas, fluxo, renda, ultima };
  }, [dados]);

  const saldo = edicao ? saldoDoProSoluto(edicao.proSolutoTotal, info.fluxo, entradas) : 0;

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
      {edicao && (
        <div className="grid gap-2.5 border-b border-[#e4edf9] px-6 py-4 sm:grid-cols-3">
          <ResumoValor rotulo="Pró-soluto total" valor={edicao.proSolutoTotal} />
          <ResumoValor rotulo="Distribuído nas entradas" valor={edicao.proSolutoTotal - saldo} />
          <ResumoValor rotulo="Saldo a distribuir" valor={saldo} erro={saldo !== 0} ok={saldo === 0} />
        </div>
      )}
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
              const entradaExibida = edicao ? (entradas[r.month] ?? entrada) : entrada;
              const taxa = fin ? (r.financingInstallment ?? 0) : (r.constructionFee ?? 0);
              const total = entradaExibida + (info.direta ? 0 : taxa);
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
                  <td className="px-3 py-1.5 text-right">
                    {edicao ? (
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step={0.01}
                        aria-label={`Entrada do mês ${r.month}`}
                        value={entradaExibida}
                        onChange={(e) => setEntradas((prev) => ({ ...prev, [r.month]: Math.max(0, Number(e.target.value) || 0) }))}
                        className="h-8 w-32 rounded-md border border-[#c9d9f0] bg-white px-2 text-right tabular-nums focus:border-[#2c5fb3] focus:outline-none"
                      />
                    ) : brl(entrada)}
                  </td>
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
      {edicao && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#e4edf9] px-6 py-4">
          {saldo !== 0 && <span className="text-[12.5px] text-[#b42318]">Distribua todo o pró-soluto antes de aprovar.</span>}
          <button
            type="button"
            disabled={saldo !== 0 || edicao.salvando}
            onClick={() => edicao.onAprovar(aplicarEntradas(info.fluxo, entradas))}
            className="flex h-11 items-center gap-2 rounded-[12px] bg-[#2c5fb3] px-[18px] text-[14px] font-semibold text-white shadow-[0_8px_18px_-10px_rgba(29,54,88,.7)] hover:bg-[#1d3658] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {edicao.salvando ? 'Salvando…' : 'Salvar e aprovar'}
          </button>
        </div>
      )}
    </section>
  );
}
