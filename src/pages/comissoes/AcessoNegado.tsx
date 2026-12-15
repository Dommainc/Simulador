import { ShieldAlert } from "lucide-react";

/** Aviso, dentro do layout do simulador, para quem abre uma tela do módulo de comissões sem permissão. */
export default function AcessoNegado({ titulo = "Acesso não liberado", motivo }: { titulo?: string; motivo?: string }) {
  return (
    <div className="mx-auto mt-10 max-w-md rounded-2xl border border-[#c9d9f0] bg-white p-8 text-center shadow-sm" role="alert">
      <ShieldAlert className="mx-auto mb-4 h-10 w-10 text-[#2c5fb3]" aria-hidden="true" />
      <h1 className="mb-2 text-xl font-bold text-[#14223d]">{titulo}</h1>
      <p className="text-sm text-[#44587c]">{motivo ?? "Seu perfil não tem permissão para esta tela. Fale com um administrador."}</p>
    </div>
  );
}
