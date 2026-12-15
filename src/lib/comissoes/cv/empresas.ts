/**
 * Empreendimento → empresa (SPE) no CV, para preencher o rodapé da OS (razão social, CNPJ e endereço).
 *  - `/api/v1/cadastros/empreendimentos` lista os empreendimentos (idempreendimento, nome, idempresa, endereço do empreendimento);
 *  - `/api/v1/cadastros/empresas` lista as empresas (idempresa, razao_social, nome, cnpj, endereco{...}).
 */

export type DadosDaSPE = { razaoSocial: string; cnpj: string; endereco: string };

type Obj = Record<string, unknown>;

const texto = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());
const ehObjeto = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

const norm = (s: unknown) =>
  texto(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** "38659633000189" → "38.659.633/0001-89"; outro formato volta como veio. */
export function mascararCnpj(v: unknown): string {
  const d = texto(v).replace(/\D/g, "");
  if (d.length !== 14) return texto(v);
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

function mascararCep(v: unknown): string {
  const d = texto(v).replace(/\D/g, "");
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : "";
}

/** A lista de uma resposta de cadastro, qualquer que seja o envelope (`[...]` ou `{ empresas: [...] }`). */
function listaDe(consulta: unknown, chave: string): Obj[] {
  if (Array.isArray(consulta)) return consulta.filter(ehObjeto);
  if (ehObjeto(consulta)) {
    const l = consulta[chave] ?? consulta.dados ?? consulta.data;
    if (Array.isArray(l)) return l.filter(ehObjeto);
  }
  return [];
}

/** Endereço da empresa em uma linha: "Rua X, 10 - Bairro, Cidade - Estado, CEP 00000-000". */
/** Empreendimentos do CV (código e nome) a partir da resposta de cadastro, qualquer que seja o envelope. */
export function empreendimentosDoCV(consulta: unknown): { id: string; nome: string }[] {
  return listaDe(consulta, "empreendimentos")
    .map((e) => ({ id: texto(e.idempreendimento), nome: texto(e.nome) }))
    .filter((e) => e.nome);
}

export function enderecoDaEmpresa(empresa: Obj): string {
  const e = ehObjeto(empresa.endereco) ? empresa.endereco : {};
  const nomeDe = (v: unknown) => (ehObjeto(v) ? texto(v.nome) : texto(v));
  const rua = texto(e.endereco);
  const numero = texto(e.numero);
  const complemento = texto(e.complemento);
  const bairro = texto(e.bairro);
  const cidade = nomeDe(e.cidade);
  const estado = nomeDe(e.estado);
  const cep = mascararCep(e.cep);
  const primeira = [rua, [numero, complemento].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const local = [cidade, estado].filter(Boolean).join(" - ");
  return [[primeira, bairro].filter(Boolean).join(" - "), local, cep ? `CEP ${cep}` : ""].filter(Boolean).join(", ");
}

/**
 * Acha a SPE do empreendimento da reserva: pelo id do empreendimento (ou, na falta, pelo nome) e depois pela empresa dele.
 * Devolve null se não achar o empreendimento ou a empresa. Campos que o CV não preenche voltam vazios.
 */
export function speDoEmpreendimento(empreendimentos: unknown, empresas: unknown, ref: { idempreendimento?: unknown; nome?: unknown }): DadosDaSPE | null {
  const lista = listaDe(empreendimentos, "empreendimentos");
  const id = texto(ref.idempreendimento);
  const nome = norm(ref.nome);
  const emp = (id && lista.find((e) => texto(e.idempreendimento) === id)) || (nome && lista.find((e) => norm(e.nome) === nome)) || null;
  if (!emp) return null;
  const idempresa = texto(emp.idempresa);
  const empresa = idempresa ? listaDe(empresas, "empresas").find((e) => texto(e.idempresa) === idempresa) : undefined;
  if (!empresa) return null;
  return {
    razaoSocial: texto(empresa.razao_social) || texto(empresa.nome),
    cnpj: mascararCnpj(empresa.cnpj),
    endereco: enderecoDaEmpresa(empresa),
  };
}
