import { banco as supabase } from "@/lib/comissoes/banco";
import { apenasDigitos } from "./chave";
import type { AjusteBeneficiario, CampoPessoa } from "./tipos";

export async function listarAjustes(): Promise<AjusteBeneficiario[]> {
  const { data, error } = await supabase.from("ajustes_beneficiario").select("documento, campo, valor");
  if (error) throw error;
  return data as AjusteBeneficiario[];
}

/** Grava os dados de uma pessoa por CPF/CNPJ para reaproveitar nas próximas OS. Campos vazios não são gravados. */
export async function salvarAjustes(documento: string, campos: Partial<Record<CampoPessoa, string>>): Promise<void> {
  const doc = apenasDigitos(documento);
  const linhas = Object.entries(campos)
    .filter(([campo, valor]) => campo !== "documento" && valor && valor.trim() !== "")
    .map(([campo, valor]) => ({ documento: doc, campo, valor: valor!.trim(), atualizado_em: new Date().toISOString() }));
  if (linhas.length === 0) return;
  const { error } = await supabase.from("ajustes_beneficiario").upsert(linhas, { onConflict: "documento,campo" });
  if (error) throw error;
}
