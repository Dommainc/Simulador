import { Link, useSearchParams } from "react-router-dom";
import { Settings2 } from "lucide-react";
import { useAcessoComissoes } from "@/lib/comissoes/acesso";
import { comissoesDisponivel, pisoLocal } from "@/lib/comissoes/banco";
import { AvisoModoTeste } from "@/components/comissoes/AvisoModoTeste";
import APagar from "@/pages/comissoes/APagar";
import { cn } from "@/lib/utils";
import { podeGerirComissoes } from "@/lib/comissoes/permissoes";
import type { TipoRegra } from "@/lib/comissoes/motor/tipos";
import { CabecalhoPagina } from "@/components/layout/shell/CabecalhoPagina";
import { PageLoader } from "@/components/layout/PageLoader";
import AcessoNegado from "@/pages/comissoes/AcessoNegado";
import Historico from "@/pages/comissoes/Historico";
import NovaVenda from "@/pages/comissoes/NovaVenda";
import RegistroComissao from "@/pages/comissoes/RegistroComissao";

/**
 * Gestão de comissões (back-office). Abre nos registros de comissão, com a caixa do ID da reserva no topo: a reserva puxa
 * a venda e quem recebe, e numa tela só se confere e gera a OS. Depois das aprovações, a venda aparece em "A pagar",
 * onde sai um título por beneficiário e empreendimento. A vista vai na URL: `?reserva=<id>&tipo=comissao|premio` (ou
 * `?novo=comissao|premio`, sem reserva), `?os=<id>` e `?aba=pagar`.
 * Os cadastros e parâmetros do módulo ficam no painel administrativo, aba Comissões.
 */
export default function GestaoComissoes() {
  const acesso = useAcessoComissoes();
  const [params, setParams] = useSearchParams();

  if (acesso.carregando) return <PageLoader />;
  if (!comissoesDisponivel) return <AcessoNegado titulo="Módulo em teste" motivo="A gestão de comissões ainda roda só no ambiente local de teste." />;
  if (!podeGerirComissoes(acesso)) return <AcessoNegado />;

  const novo = params.get("novo");
  const reserva = params.get("reserva");
  const tipo = params.get("tipo") === "premio" ? "premio" : "comissao";
  const osId = params.get("os");
  const irPara = (p: Record<string, string>) => {
    setParams(p);
    window.scrollTo?.({ top: 0 });
  };
  const voltar = () => irPara({});
  // O título em lote por enquanto só existe no ambiente local.
  const aba = pisoLocal && params.get("aba") === "pagar" ? "pagar" : "registros";

  if (osId) return <RegistroComissao osId={osId} onVoltar={voltar} />;

  if (acesso.lancar && reserva) {
    return <NovaVenda key={`${reserva}-${tipo}`} tipoInicial={tipo} reservaInicial={reserva} onSair={voltar} onAbrirRegistro={(id) => irPara({ os: id })} />;
  }
  if (acesso.lancar && (novo === "comissao" || novo === "premio")) {
    return <NovaVenda tipoInicial={novo as TipoRegra} onSair={voltar} onAbrirRegistro={(id) => irPara({ os: id })} />;
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <CabecalhoPagina
        sobretitulo="Comissões"
        titulo="Gestão de comissões"
        descricao="Digite o ID da reserva para gerar a comissão. Abaixo, cada OS gerada com a situação no Sienge."
        acoes={
          <Link
            to="/dashboard/admin?aba=comissoes"
            className="inline-flex h-10 items-center gap-2 rounded-md border border-input bg-background px-4 text-sm font-medium hover:bg-accent"
          >
            <Settings2 className="h-4 w-4" aria-hidden="true" />
            Parâmetros de comissões
          </Link>
        }
      />
      <AvisoModoTeste />
      {pisoLocal && (
        <nav aria-label="Partes da gestão de comissões" className="flex gap-2">
          {(
            [
              ["registros", "Registros"],
              ["pagar", "A pagar"],
            ] as const
          ).map(([id, rotulo]) => (
            <button
              key={id}
              type="button"
              aria-pressed={aba === id}
              onClick={() => irPara(id === "pagar" ? { aba: "pagar" } : {})}
              className={cn("h-10 rounded-full border px-5 text-sm font-bold", aba === id ? "border-navy bg-navy text-white" : "border-[#cfdcf0] bg-white text-navy hover:border-primary")}
            >
              {rotulo}
            </button>
          ))}
        </nav>
      )}
      {aba === "pagar" ? (
        <APagar />
      ) : (
        <Historico
          embutida
          onBuscarReserva={acesso.lancar ? (id, t) => irPara({ reserva: id, tipo: t }) : undefined}
          onAbrir={(id) => irPara({ os: id })}
        />
      )}
    </div>
  );
}
