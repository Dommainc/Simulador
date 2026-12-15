import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, FileText, Loader2, Search } from "lucide-react";
import { SubstituicoesPRC } from "@/components/comissoes/os/SubstituicoesPRC";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import { formatarData } from "@/lib/comissoes/sienge/data";
import { criarLoteNF, listarPendentesNF, type LinhaLoteNF, type ResultadoLinhaNF } from "@/lib/comissoes/sienge/loteNF";

const CAMPO_FILTRO = "h-9 rounded-md border border-input bg-background px-3 text-sm";

/**
 * Lote de NF: cria no Sienge o título definitivo (NF) de cada beneficiário cuja PRC já foi enviada. O responsável marca o que
 * entra, vê o resumo e confirma. Uma falha não impede as demais, e título já criado nunca é reenviado.
 */
export default function LoteNF() {
  const qc = useQueryClient();
  const pendentes = useQuery({ queryKey: ["lote-nf"], queryFn: listarPendentesNF });
  const [empreendimento, setEmpreendimento] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [resultados, setResultados] = useState<ResultadoLinhaNF[]>([]);

  const linhas = pendentes.data?.linhas ?? [];
  const empreendimentos = useMemo(() => [...new Set(linhas.map((l) => l.empreendimento).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [linhas]);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return linhas.filter(
      (l) => (!empreendimento || l.empreendimento === empreendimento) && (!empresa || l.empresa === empresa) && (!termo || `${l.numeroOS} ${l.beneficiario}`.toLowerCase().includes(termo)),
    );
  }, [linhas, empreendimento, empresa, busca]);

  const escolhidas = useMemo(() => linhas.filter((l) => marcadas.has(l.chave)), [linhas, marcadas]);
  const total = escolhidas.reduce((s, l) => s + l.valorCentavos, 0);
  const porEmpresa = (["MAD", "SPE"] as const).map((e) => ({ empresa: e, qtd: escolhidas.filter((l) => l.empresa === e).length, valor: escolhidas.filter((l) => l.empresa === e).reduce((s, l) => s + l.valorCentavos, 0) })).filter((x) => x.qtd > 0);
  const todasVisiveisMarcadas = visiveis.length > 0 && visiveis.every((l) => marcadas.has(l.chave));

  function alternar(chave: string) {
    setMarcadas((a) => {
      const n = new Set(a);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });
    setConfirmando(false);
  }

  function alternarTodas() {
    setMarcadas((a) => {
      const n = new Set(a);
      for (const l of visiveis) {
        if (todasVisiveisMarcadas) n.delete(l.chave);
        else n.add(l.chave);
      }
      return n;
    });
    setConfirmando(false);
  }

  const criar = useMutation({
    mutationFn: (alvo: LinhaLoteNF[]) => criarLoteNF(alvo, setResultados),
    onSuccess: (r) => {
      setConfirmando(false);
      // O que foi criado sai da seleção; o que falhou continua marcado para nova tentativa.
      setMarcadas((a) => {
        const n = new Set(a);
        for (const x of r) if (x.ok) n.delete(x.chave);
        return n;
      });
      void qc.invalidateQueries({ queryKey: ["lote-nf"] });
      void qc.invalidateQueries({ queryKey: ["portal-comissoes"] });
      void qc.invalidateQueries({ queryKey: ["substituicoes-prc"] });
    },
  });

  if (pendentes.isLoading) {
    return (
      <div role="status" className="flex items-center gap-2 rounded-2xl border border-[#c9d9f0] bg-white p-6 text-sm text-[#44587c]">
        <Loader2 className="h-4 w-4 animate-spin" /> Carregando as NF pendentes…
      </div>
    );
  }
  if (pendentes.isError) {
    return (
      <div role="alert" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-900">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Não foi possível carregar as NF pendentes: {(pendentes.error as Error).message}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-[#44587c]">
        Aqui ficam os beneficiários cuja PRC já está no Sienge e cuja NF ainda não foi criada. A NF é o título definitivo: quando recebe a baixa no Sienge, a comissão aparece como paga no portal do corretor.
      </p>

      {(pendentes.data?.bloqueios ?? []).length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
          <p className="mb-1 font-medium">Estas OS têm itens que impedem a criação da NF</p>
          <ul className="list-disc pl-5">
            {pendentes.data!.bloqueios.map((b) => (
              <li key={b.numeroOS}>
                <strong>{b.numeroOS}</strong>: {b.mensagens.join(" · ")}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Filtrar por empreendimento" value={empreendimento} onChange={(e) => setEmpreendimento(e.target.value)} className={CAMPO_FILTRO}>
          <option value="">Todos os empreendimentos</option>
          {empreendimentos.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
        <select aria-label="Filtrar por empresa pagadora" value={empresa} onChange={(e) => setEmpresa(e.target.value)} className={CAMPO_FILTRO}>
          <option value="">Todas as empresas</option>
          <option value="MAD">MAD</option>
          <option value="SPE">SPE</option>
        </select>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-[#5a6f92]" />
          <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por OS ou beneficiário" aria-label="Buscar NF pendentes" className="h-9 w-64 pl-8" />
        </div>
      </div>

      {visiveis.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-[#c9d9f0] bg-white px-6 py-12 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-[#eef4fd] text-[#2c5fb3]">
            <FileText className="h-6 w-6" />
          </span>
          <h3 className="text-[15px] font-bold text-[#14223d]">Nenhuma NF pendente</h3>
          <p className="text-sm text-[#5a6f92]">{linhas.length ? "Nenhuma NF com esses filtros." : "Quando uma PRC for enviada ao Sienge, o beneficiário aparece aqui para a criação da NF."}</p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#c9d9f0] bg-white">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#f5f8fd]">
                <TableHead className="w-10">
                  <input type="checkbox" aria-label="Marcar todas as NF visíveis" checked={todasVisiveisMarcadas} onChange={alternarTodas} />
                </TableHead>
                <TableHead>OS</TableHead>
                <TableHead>Beneficiário</TableHead>
                <TableHead>Empreendimento</TableHead>
                <TableHead>Empresa</TableHead>
                <TableHead>Vencimento</TableHead>
                <TableHead className="text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visiveis.map((l) => (
                <TableRow key={l.chave}>
                  <TableCell>
                    <input type="checkbox" aria-label={`Incluir ${l.beneficiario} da ${l.numeroOS}`} checked={marcadas.has(l.chave)} onChange={() => alternar(l.chave)} />
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-medium">{l.numeroOS}</TableCell>
                  <TableCell>
                    <div className="font-semibold text-[#14223d]">{l.beneficiario}</div>
                    <div className="text-[12.5px] text-[#5a6f92]">{l.papel}</div>
                  </TableCell>
                  <TableCell>
                    {l.empreendimento}
                    {l.unidade && <div className="text-[12.5px] text-[#5a6f92]">{l.unidade}</div>}
                  </TableCell>
                  <TableCell>{l.empresa}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatarData(l.vencimento)}</TableCell>
                  <TableCell className="text-right font-bold tabular-nums">{formatarBRL(l.valorCentavos)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {resultados.length > 0 && (
        <ul aria-label="Resultado do lote" className="flex flex-col gap-1 text-sm">
          {resultados.map((r) => (
            <li key={r.chave} className={r.ok ? "flex items-start gap-2 text-emerald-800" : "flex items-start gap-2 text-destructive"}>
              {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />}
              <span>
                {r.chave}: {r.mensagem}
              </span>
            </li>
          ))}
        </ul>
      )}

      {confirmando && escolhidas.length > 0 && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <p>
            Vou criar <strong>{escolhidas.length}</strong> {escolhidas.length === 1 ? "título de NF" : "títulos de NF"} no Sienge, total <strong>{formatarBRL(total)}</strong>
            {porEmpresa.length > 0 && <> ({porEmpresa.map((x) => `${x.empresa}: ${x.qtd} · ${formatarBRL(x.valor)}`).join("; ")})</>}. Cada título é real e só pode ser cancelado no próprio Sienge. Cada PRC entra na fila para ser substituída pela NF. Confirma?
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-[#44587c]">
          {escolhidas.length} selecionada(s) · {formatarBRL(total)}
        </span>
        {!confirmando ? (
          <Button type="button" disabled={escolhidas.length === 0 || criar.isPending} onClick={() => setConfirmando(true)}>
            Criar títulos de NF ({escolhidas.length})
          </Button>
        ) : (
          <div className="flex gap-2">
            <Button type="button" variant="outline" disabled={criar.isPending} onClick={() => setConfirmando(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={criar.isPending}
              onClick={() => {
                setResultados([]);
                criar.mutate(escolhidas);
              }}
            >
              {criar.isPending ? "Criando…" : "Confirmar e criar no Sienge"}
            </Button>
          </div>
        )}
      </div>

      <SubstituicoesPRC />
    </div>
  );
}
