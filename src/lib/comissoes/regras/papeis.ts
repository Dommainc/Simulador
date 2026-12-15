/** Papéis conhecidos e seus rótulos na tela e na OS. Papéis novos aparecem com o próprio nome. */
export const PAPEIS: { id: string; rotulo: string }[] = [
  { id: "imobiliaria", rotulo: "Imobiliária" },
  { id: "viabilizador", rotulo: "Viabilizador" },
  { id: "corretor", rotulo: "Corretor(a)" },
  { id: "gerente", rotulo: "Gerente" },
  { id: "gerenciaDomma", rotulo: "Gerência Domma" },
  { id: "coordenador", rotulo: "Coordenador(a)" },
  { id: "diretor", rotulo: "Diretor(a) House" },
  { id: "diretorVendas", rotulo: "Diretor(a) de Vendas" },
];

const ROTULOS = new Map(PAPEIS.map((p) => [p.id, p.rotulo]));
// Papel que não existe nas regras da Domma, mas que o CV paga na reserva (outro corretor, além do corretor da reserva).
ROTULOS.set("corretorExtra", "Corretor(a) adicional");
// Marcos Antônio da Silva Tomé: valor fixo em toda OS com gerente, além do gerente do time.
ROTULOS.set("gerenteTreinamento", "Gerente de Treinamento e Cultura");

export function rotuloPapel(id: string): string {
  return ROTULOS.get(id) ?? id;
}
