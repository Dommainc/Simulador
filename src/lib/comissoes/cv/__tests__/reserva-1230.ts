/**
 * Estrutura real da reserva 1230 (venda HOUSE) devolvida pelo CV, com nomes fictícios.
 * Fonte: dados brutos copiados da tela. Pontos importantes:
 *  - /reservas/comissoes mistura regras antigas (ativo "N") e atuais (ativo "S"); `descricao` vem vazia;
 *  - o papel de cada pessoa está no `perfil` do usuário administrativo, não na regra;
 *  - o Diretor House (usuário 137) só aparece em regras antigas: hoje o CV não paga comissão a ele.
 */
export const COMISSOES_1230 = [
  { id: 14465, ativo: "N", para: "CR", quem: 301, valor: 5587.52, porcentagem: 2.5, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14466, ativo: "N", para: "UA", quem: 189, valor: 1788.01, porcentagem: 0.8, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14467, ativo: "N", para: "UA", quem: 165, valor: 300, porcentagem: 0.134228, tipo_valor: "V", descricao: "", idreserva: 1230 },
  { id: 14468, ativo: "N", para: "UA", quem: 137, valor: 1229.25, porcentagem: 0.55, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14469, ativo: "N", para: "UA", quem: 44, valor: 670.5, porcentagem: 0.3, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14546, ativo: "N", para: "CC", quem: 293, valor: 670.5, porcentagem: 0.3, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14547, ativo: "N", para: "CC", quem: 359, valor: 670.5, porcentagem: 0.3, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14550, ativo: "N", para: "UA", quem: 137, valor: 1229.25, porcentagem: 0.55, tipo_valor: "P", descricao: "", idreserva: 1230 },
  { id: 14544, ativo: "S", para: "CR", quem: 301, valor: 6022.55, porcentagem: 2.694643, tipo_valor: "V", descricao: null, idreserva: 1230 },
  { id: 14545, ativo: "S", para: "UA", quem: 153, valor: 2094.8, porcentagem: 0.937267, tipo_valor: "V", descricao: null, idreserva: 1230 },
  { id: 14548, ativo: "S", para: "CC", quem: 295, valor: 261.85, porcentagem: 0.117158, tipo_valor: "V", descricao: null, idreserva: 1230 },
  { id: 14549, ativo: "S", para: "UA", quem: 165, valor: 300, porcentagem: 0.134228, tipo_valor: "V", descricao: null, idreserva: 1230 },
  { id: 14551, ativo: "S", para: "UA", quem: 44, valor: 785.55, porcentagem: 0.351475, tipo_valor: "V", descricao: null, idreserva: 1230 },
];

/** Usuários citados nas regras (inclui os das regras antigas): só nome, perfil e cidade, sem CPF nem banco. */
export const USUARIOS_1230 = [
  { idusuario: 44, ativo: "S", usuario: "Diretora de Vendas Exemplo", perfil: "Diretor de Vendas", cidade: "Rio de Janeiro", banco_faturamento: null },
  { idusuario: 137, ativo: "S", usuario: "Diretor House Exemplo", perfil: "Diretor House", cidade: "Duque de Caxias", banco_faturamento: null },
  { idusuario: 165, ativo: "S", usuario: "Gerente Treinamento Exemplo", perfil: "Gerente Treinamento e Desenvolvimento", cidade: "Rio de Janeiro", banco_faturamento: null },
  { idusuario: 153, ativo: "S", usuario: "Gerente SG Exemplo", perfil: "Gerente Domma SG", cidade: "Rio de Janeiro", banco_faturamento: null },
  { idusuario: 189, ativo: "S", usuario: "Gerente Domma Exemplo", perfil: "Gerente Domma", cidade: "Duque de Caxias", banco_faturamento: null },
];

/**
 * Cadastro de corretores citados (CC = outro corretor; CR = corretor da reserva). Ao contrário do cadastro de usuário
 * administrativo, o de corretor traz documento, banco, agência, conta e favorecido.
 */
export const CORRETORES_1230 = [
  { idcorretor: 301, nome: "Corretor da Reserva Exemplo", documento: "111.111.111-11", banco: "Banco A", numero_agencia: "0001", numero_conta: "111" },
  {
    idcorretor: 295,
    nome: "Corretora Adicional Exemplo",
    documento: "555.555.555-55",
    banco: "Banco C",
    nome_agencia: "Centro",
    numero_agencia: "1234",
    digito_agencia: "5",
    numero_conta: "98765",
    digito_conta: "0",
    nome_favorecido: "Corretora Adicional Exemplo",
    cpf_favorecido: "555.555.555-55",
  },
];
