import { documentoValido } from "./chave";
import type { DadosOS, Pendencia } from "./tipos";

const vazio = (s: string) => s.trim() === "";

/** Campos obrigatórios que impedem gerar a OS. `campo` aponta o caminho em DadosOS para a tela destacar. */
export function listarPendencias(os: DadosOS): Pendencia[] {
  const p: Pendencia[] = [];
  const add = (campo: string, mensagem: string) => p.push({ campo, mensagem });

  const v = os.venda;
  if (vazio(v.empreendimento.valor)) add("venda.empreendimento", "Informe o empreendimento.");
  if (vazio(v.bloco.valor)) add("venda.bloco", "Informe o bloco.");
  if (vazio(v.unidade.valor)) add("venda.unidade", "Informe a unidade.");
  if (vazio(v.cliente.valor)) add("venda.cliente", "Informe o cliente.");
  if (v.canal === "imob" && vazio(v.imobiliaria.valor)) add("venda.imobiliaria", "Informe a imobiliária.");
  if (vazio(v.corretor.valor)) add("venda.corretor", "Informe o corretor(a).");
  if (v.valorVendaCentavos.valor <= 0) add("venda.valorVendaCentavos", "Informe o valor da venda.");

  os.beneficiarios.forEach((b, i) => {
    const quem = vazio(b.nome.valor) ? b.rotulo : `${b.rotulo} (${b.nome.valor})`;
    if (vazio(b.nome.valor)) add(`beneficiarios.${i}.nome`, `${b.rotulo}: informe o nome.`);
    if (vazio(b.documento.valor)) add(`beneficiarios.${i}.documento`, `${quem}: informe o CPF/CNPJ.`);
    else if (!documentoValido(b.documento.valor)) add(`beneficiarios.${i}.documento`, `${quem}: CPF/CNPJ inválido.`);

    const temPix = !vazio(b.pix.valor);
    const temConta = !vazio(b.banco.valor) && !vazio(b.agencia.valor) && !vazio(b.conta.valor);
    if (!temPix && !temConta) add(`beneficiarios.${i}.pagamento`, `${quem}: informe a chave Pix ou banco, agência e conta.`);
  });

  if (vazio(os.spe.razaoSocial.valor)) add("spe.razaoSocial", "Informe a razão social da SPE.");
  if (vazio(os.spe.cnpj.valor)) add("spe.cnpj", "Informe o CNPJ da SPE.");
  else if (!documentoValido(os.spe.cnpj.valor)) add("spe.cnpj", "CNPJ da SPE inválido.");
  if (vazio(os.spe.endereco.valor)) add("spe.endereco", "Informe o endereço da SPE.");

  return p;
}
