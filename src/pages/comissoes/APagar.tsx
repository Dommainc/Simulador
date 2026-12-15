import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { mensagemDeErro } from "@/lib/comissoes/regras/regras";
import { formatarData } from "@/lib/comissoes/sienge/data";
import type { ResultadoTitulo } from "@/lib/comissoes/sienge/envioOS";
import { gerarTituloDoLote, listarAPagar, type GrupoAPagar } from "@/lib/comissoes/sienge/lote";

/**
 * Comissões a pagar: uma linha por beneficiário e empreendimento, com as vendas aprovadas e o total. "Gerar título"
 * cria no Sienge uma NF só com a soma.
 */
export default function APagar() {
  const qc = useQueryClient();
  const { enviar: podeEnviar } = useAcessoComissoes();
  const q = useQuery({ queryKey: ["comissoes-a-pagar"], queryFn: listarAPagar });
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [resultados, setResultados] = useState<ResultadoTitulo[]>([]);

  const gerar = useMutation({
    mutationFn: (g: GrupoAPagar) => gerarTituloDoLote(g, q.data!.vencimento),
    onSuccess: (r) => setResultados((antes) => [r, ...antes]),
    onError: (e) => setResultados((antes) => [{ documento: "", ok: false, mensagem: mensagemDeErro(e) }, ...antes]),
    onSettled: () => {
      setConfirmando(null);
      for (const chave of ["comissoes-a-pagar", "sienge-enviados", "sienge-planejados"]) void qc.invalidateQueries({ queryKey: [chave] });
    },
  });

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Juntando as vendas aprovadas…</p>;
  if (q.isError) return <p role="alert" className="text-sm text-destructive">Não foi possível montar o que há a pagar: {mensagemDeErro(q.error)}</p>;
  const dados = q.data!;
  const total = dados.grupos.reduce((s, g) => s + g.totalCentavos, 0);

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Resumo a pagar" className="flex flex-wrap items-center gap-x-10 gap-y-3 rounded-[20px] bg-navy px-6 py-5 text-white">
        <div className="flex flex-col">
          <span className="text-[13px] font-bold text-[#c9d8ef]">Aprovado a pagar</span>
          <span className="font-display text-2xl font-extrabold">{formatarBRL(total)}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[13px] font-bold text-[#c9d8ef]">Títulos a gerar</span>
          <span className="font-display text-2xl font-extrabold">{dados.grupos.length}</span>
        </div>
        <div className="flex flex-col">
          <span className="text-[13px] font-bold text-[#c9d8ef]">Vencimento</span>
          <span className="font-display text-2xl font-extrabold">{formatarData(dados.vencimento)}</span>
        </div>
        {dados.aguardandoAprovacao > 0 && (
          <Link to="/dashboard/aprovar-comissoes" className="ml-auto text-sm font-bold text-[#ffd27a] underline underline-offset-4">
            {dados.aguardandoAprovacao === 1 ? "1 venda aguarda aprovação" : `${dados.aguardandoAprovacao} vendas aguardam aprovação`}
          </Link>
        )}
      </section>

      {resultados.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {resultados.map((r, i) => (
            <li key={`${r.documento}-${i}`} role={r.ok ? "status" : "alert"} className={r.ok ? "flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900" : "flex items-start gap-2 rounded-xl bg-red-50 p-3 text-sm text-destructive"}>
              {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>
                {r.documento ? `${r.documento}: ` : ""}
                {r.mensagem}
              </span>
            </li>
          ))}
        </ul>
      )}

      {dados.grupos.length === 0 ? (
        <p className="rounded-2xl border border-[#cfdcf0] bg-white p-6 text-center text-sm text-muted-foreground">
          Nada a pagar agora. Uma venda aparece aqui depois das três aprovações.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-[18px] border border-[#cfdcf0] bg-white">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="bg-[#f5f8fd] text-left text-[12.5px] text-[#4a5b78]">
                <th className="px-5 py-3 font-bold">Beneficiário</th>
                <th className="px-3 py-3 font-bold">Empreendimento</th>
                <th className="px-3 py-3 font-bold">Vendas</th>
                <th className="px-3 py-3 text-right font-bold">Total do título</th>
                {podeEnviar && <th className="px-5 py-3"><span className="sr-only">Ação</span></th>}
              </tr>
            </thead>
            <tbody>
              {dados.grupos.map((g) => (
                <tr key={g.chave} aria-label={`${g.beneficiario} em ${g.empreendimento}`} className="border-t border-[#eef2f8] align-top">
                  <td className="px-5 py-3.5 font-bold text-navy">{g.beneficiario}</td>
                  <td className="px-3 py-3.5">
                    <div className="font-semibold">{g.empreendimento}</div>
                    <div className="text-xs text-muted-foreground">Paga: {g.empresa}</div>
                  </td>
                  <td className="px-3 py-3.5">
                    <ul className="flex flex-col gap-0.5 text-xs">
                      {g.vendas.map((v) => (
                        <li key={v.documento}>
                          <span className="font-semibold">{v.unidade || v.cliente || v.numeroOS}</span> <span className="text-muted-foreground">· {v.numeroOS} · {v.papel}</span> · {formatarBRL(v.valorCentavos)}
                          {v.temPRC && <span className="font-semibold text-amber-800"> · tem PRC antiga</span>}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3.5 text-right font-display text-lg font-extrabold text-navy">{formatarBRL(g.totalCentavos)}</td>
                  {podeEnviar && (
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        {confirmando === g.chave && (
                          <Button type="button" variant="outline" className="h-10" disabled={gerar.isPending} onClick={() => setConfirmando(null)}>
                            Voltar
                          </Button>
                        )}
                        <Button
                          type="button"
                          className="h-10 gap-1.5 whitespace-nowrap bg-[#f5a40b] font-extrabold text-navy hover:bg-[#e69800]"
                          disabled={gerar.isPending}
                          onClick={() => (confirmando === g.chave ? gerar.mutate(g) : setConfirmando(g.chave))}
                        >
                          <FileText className="h-4 w-4" aria-hidden="true" />
                          {confirmando === g.chave ? (gerar.isPending ? "Gerando…" : "Confirmar") : "Gerar título"}
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {dados.bloqueios.length > 0 && (
        <div role="alert" className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="mb-1 font-bold">Aprovadas, mas falta cadastro</p>
          <ul className="list-disc pl-5">
            {dados.bloqueios.map((b) => (
              <li key={b.numeroOS}>
                {b.numeroOS}: {b.mensagens.join(" ")}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
