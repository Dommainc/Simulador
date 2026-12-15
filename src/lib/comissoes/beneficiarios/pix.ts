/**
 * Validação da chave Pix. Aceita CPF, CNPJ, telefone, e-mail e chave aleatória (as cinco formas do Pix) e devolve a chave
 * normalizada: CPF/CNPJ só com dígitos, telefone como +55DDDNÚMERO, e-mail em minúsculas, aleatória em minúsculas.
 */
export type TipoPix = "cpf" | "cnpj" | "telefone" | "email" | "aleatoria";
/** O projeto não usa strictNullChecks, então não é uma união: `tipo` e `chave` vêm quando `valido`; `mensagem` quando não. */
export type ResultadoPix = { valido: boolean; tipo?: TipoPix; chave?: string; mensagem?: string };

/** DDDs que existem no Brasil: separa um CPF digitado errado (11 dígitos) de um telefone. */
const DDDS = new Set(
  "11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99".split(" "),
);

const digitos = (s: string) => s.replace(/\D/g, "");

export function cpfValido(cpf: string): boolean {
  const d = digitos(cpf);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (base: string, pesoInicial: number) => {
    const soma = [...base].reduce((s, n, i) => s + Number(n) * (pesoInicial - i), 0);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(d.slice(0, 9), 10) === Number(d[9]) && dv(d.slice(0, 10), 11) === Number(d[10]);
}

export function cnpjValido(cnpj: string): boolean {
  const d = digitos(cnpj);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = [...base].reduce((s, n, i) => s + Number(n) * pesos[i], 0) % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv(d.slice(0, 12)) === Number(d[12]) && dv(d.slice(0, 13)) === Number(d[13]);
}

export function validarPix(bruto: string): ResultadoPix {
  const texto = bruto.trim();
  if (!texto) return { valido: false, mensagem: "Informe a chave Pix." };

  if (texto.includes("@")) {
    return /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(texto) && texto.length <= 77
      ? { valido: true, tipo: "email", chave: texto.toLowerCase() }
      : { valido: false, mensagem: "E-mail inválido." };
  }

  if (/^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(texto)) {
    const h = texto.replace(/-/g, "").toLowerCase();
    return { valido: true, tipo: "aleatoria", chave: `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}` };
  }

  // Só números, máscara e "+": CPF, CNPJ ou telefone.
  if (/^[\d\s().\-/+]+$/.test(texto)) {
    const d = digitos(texto);
    const temMais = texto.startsWith("+");
    if (!temMais && d.length === 14) return cnpjValido(d) ? { valido: true, tipo: "cnpj", chave: d } : { valido: false, mensagem: "CNPJ inválido (confira os dígitos)." };
    if (!temMais && d.length === 11 && cpfValido(d)) return { valido: true, tipo: "cpf", chave: d };
    // Telefone: DDD + 8 ou 9 dígitos, com ou sem 55 na frente.
    const nacional = d.startsWith("55") && (d.length === 12 || d.length === 13) ? d.slice(2) : d;
    if ((nacional.length === 10 || nacional.length === 11) && DDDS.has(nacional.slice(0, 2)) && (nacional.length === 10 || nacional[2] === "9")) {
      return { valido: true, tipo: "telefone", chave: `+55${nacional}` };
    }
    if (d.length === 11) return { valido: false, mensagem: "CPF inválido (confira os dígitos). Se for telefone, inclua o DDD com o 9." };
    return { valido: false, mensagem: "Chave inválida: use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória." };
  }

  return { valido: false, mensagem: "Chave inválida: use CPF, CNPJ, telefone com DDD, e-mail ou chave aleatória." };
}

/** Texto curto do tipo, para mostrar ao lado da chave. */
export const ROTULO_TIPO_PIX: Record<TipoPix, string> = { cpf: "CPF", cnpj: "CNPJ", telefone: "Telefone", email: "E-mail", aleatoria: "Aleatória" };
