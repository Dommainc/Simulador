import { useQuery } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { chamarComissoes, comissoesNoSupabase } from "@/lib/comissoes/banco";

/** Faixa que deixa claro quando o computador está em modo de teste (nada vai para o Sienge nem para o CV). */
export function AvisoModoTeste() {
  const q = useQuery({
    queryKey: ["comissoes-modo"],
    queryFn: () => chamarComissoes<{ teste: boolean }>("/modo"),
    enabled: !comissoesNoSupabase,
    staleTime: Infinity,
    retry: false,
  });
  if (!q.data?.teste) return null;
  return (
    <p role="status" className="flex items-center gap-2.5 rounded-xl border-[1.5px] border-[#f5a40b] bg-[#fff7e6] px-4 py-2.5 text-sm font-semibold text-[#8a5a00]">
      <FlaskConical className="h-4 w-4 shrink-0" aria-hidden="true" />
      Modo de teste: nada é enviado ao Sienge nem ao CV, e os dados são uma cópia.
    </p>
  );
}
