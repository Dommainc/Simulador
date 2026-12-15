import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from "@react-pdf/renderer";
import { formatarBRL } from "@/lib/comissoes/motor/dinheiro";
import type { BeneficiarioOS, DadosOS } from "@/lib/comissoes/os/tipos";
import { FONTES_PADRAO, type FontesPDF } from "./fontes";

/**
 * Layout "Liberação de Comissão" (mockup `Liberacao de Comissao.dc.html`), desenhado em pixels sobre uma página de 794 × 1123.
 * No PDF (A4 = 595 × 842 pt) 1 px = 0,75 pt; `px()` converte, para os números continuarem iguais aos do mockup.
 */
const PX_PT = 0.75;
type Px = (n: number) => number;

const COR = {
  azul: "#1f4f93",
  texto: "#1c2330",
  suave: "#6b7482",
  corpo: "#4a5363",
  borda: "#d5dae2",
  linhaFina: "#e6e9ee",
  fundo: "#f3f5f8",
  linhaCampo: "#b8c0cc",
  branco: "#ffffff",
  avisoFundo: "#fff7e6",
  avisoBorda: "#f0d9a8",
  avisoTexto: "#5b4410",
};

function estilos(f: FontesPDF, px: Px) {
  const padrao = f.texto === "Helvetica";
  /** Peso da fonte: com as fontes padrão do react-pdf só existe normal e negrito. */
  const peso = (n: 400 | 500 | 600 | 700) =>
    padrao
      ? { fontFamily: n >= 600 ? "Helvetica-Bold" : "Helvetica" }
      : { fontFamily: f.texto, fontWeight: n };
  const mono = padrao
    ? { fontFamily: "Courier" }
    : { fontFamily: f.mono, fontWeight: 500 as const };
  const rotulo = {
    ...peso(400),
    fontSize: px(10.5),
    letterSpacing: px(10.5) * 0.1,
    textTransform: "uppercase" as const,
    color: COR.suave,
  };

  return StyleSheet.create({
    pagina: {
      paddingTop: px(48),
      paddingBottom: 70 * PX_PT,
      paddingHorizontal: px(56),
      fontFamily: f.texto,
      fontSize: px(13),
      color: COR.texto,
    },
    barra: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      height: px(8),
      backgroundColor: COR.azul,
    },
    negrito: peso(700),
    // Cabeçalho
    topo: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingBottom: px(20),
      borderBottomWidth: 0.75,
      borderBottomColor: COR.borda,
    },
    logo: {
      height: px(84),
      width: px(84),
      marginTop: -px(12),
      marginBottom: -px(12),
      marginLeft: -px(14),
    },
    docRotulo: {
      ...peso(500),
      fontSize: px(11),
      letterSpacing: px(11) * 0.14,
      color: COR.suave,
      textAlign: "right",
    },
    docTitulo: {
      ...peso(700),
      fontSize: px(22),
      letterSpacing: px(22) * 0.02,
      color: COR.azul,
      marginTop: px(2),
      textAlign: "right",
    },
    // Destaque
    destaque: {
      marginTop: px(24),
      flexDirection: "row",
      alignItems: "stretch",
      backgroundColor: COR.fundo,
      borderWidth: 0.75,
      borderColor: COR.borda,
    },
    destaqueEsq: {
      flex: 1,
      paddingVertical: px(20),
      paddingHorizontal: px(24),
    },
    destaqueSaud: { ...peso(600), fontSize: px(14) },
    destaqueAviso: {
      fontSize: px(12.5),
      color: COR.corpo,
      marginTop: px(6),
      lineHeight: 1.5,
      maxWidth: px(340),
    },
    destaqueDir: {
      backgroundColor: COR.azul,
      paddingVertical: px(20),
      paddingHorizontal: px(28),
      justifyContent: "center",
      minWidth: px(210),
    },
    destaqueRotulo: {
      ...peso(500),
      fontSize: px(10.5),
      letterSpacing: px(10.5) * 0.14,
      color: COR.branco,
      textTransform: "uppercase",
    },
    destaqueValor: {
      ...peso(700),
      fontSize: px(28),
      color: COR.branco,
      marginTop: px(4),
    },
    // Títulos de seção (com a linha ao lado)
    secao: { flexDirection: "row", alignItems: "center", columnGap: px(12) },
    secaoTitulo: {
      ...peso(700),
      fontSize: px(11),
      letterSpacing: px(11) * 0.16,
      textTransform: "uppercase",
      color: COR.azul,
    },
    secaoLinha: { flex: 1, height: 0.75, backgroundColor: COR.borda },
    // Dados da venda e nota fiscal
    grade: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      rowGap: px(16),
    },
    campo: { width: "48%" },
    campoLargo: { width: "100%" },
    campoRotulo: rotulo,
    campoValor: { ...peso(600), fontSize: px(14), marginTop: px(3) },
    campoValorNF: { ...peso(600), fontSize: px(13.5), marginTop: px(3) },
    mono,
    vermelho: { color: "#b42318" },
    // Memória de cálculo
    memoriaLinha: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: px(9),
      borderBottomWidth: 0.75,
      borderBottomColor: COR.linhaFina,
    },
    memoriaRotulo: { color: COR.corpo },
    memoriaTotal: {
      flexDirection: "row",
      justifyContent: "space-between",
      paddingVertical: px(11),
      paddingHorizontal: px(12),
      marginTop: px(6),
      backgroundColor: COR.fundo,
      ...peso(700),
    },
    memoriaTotalValor: { color: COR.azul },
    memoriaNota: { fontSize: px(11.5), color: COR.suave, marginTop: px(8) },
    // Beneficiários
    cartao: { marginTop: px(12), borderWidth: 0.75, borderColor: COR.borda },
    cartaoTopo: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: px(12),
      paddingHorizontal: px(16),
      backgroundColor: COR.fundo,
      borderBottomWidth: 0.75,
      borderBottomColor: COR.borda,
    },
    cartaoNome: { ...peso(600), fontSize: px(14), marginTop: px(2) },
    cartaoValor: { ...peso(700), fontSize: px(16), color: COR.azul },
    cartaoGrade: { flexDirection: "row" },
    cartaoCelula: {
      flex: 1,
      paddingVertical: px(12),
      paddingHorizontal: px(16),
    },
    cartaoCelulaBorda: { borderRightWidth: 0.75, borderRightColor: COR.borda },
    cartaoLinha: {
      minHeight: px(18),
      borderBottomWidth: 0.75,
      borderBottomColor: COR.linhaCampo,
      fontSize: px(12),
      marginTop: px(2),
      paddingBottom: px(1),
    },
    cartaoTitular: {
      paddingVertical: px(12),
      paddingHorizontal: px(16),
      borderTopWidth: 0.75,
      borderTopColor: COR.borda,
    },
    // Cartão compacto (3 ou mais beneficiários): uma linha só, com os campos lado a lado
    linha: {
      flexDirection: "row",
      marginTop: px(6),
      borderWidth: 0.75,
      borderColor: COR.borda,
    },
    linhaCelula: {
      paddingVertical: px(7),
      paddingHorizontal: px(8),
      borderRightWidth: 0.75,
      borderRightColor: COR.borda,
    },
    linhaValor: {
      ...peso(700),
      fontSize: px(13),
      color: COR.azul,
      marginTop: px(2),
    },
    linhaTexto: { fontSize: px(11), marginTop: px(2) },
    // Aviso e rodapé
    aviso: {
      marginTop: px(18),
      paddingVertical: px(12),
      paddingHorizontal: px(16),
      backgroundColor: COR.avisoFundo,
      borderWidth: 0.75,
      borderColor: COR.avisoBorda,
      fontSize: px(12),
      lineHeight: 1.5,
      color: COR.avisoTexto,
    },
    rodape: {
      position: "absolute",
      bottom: 36 * PX_PT,
      left: px(56),
      right: px(56),
      flexDirection: "row",
      justifyContent: "space-between",
      paddingTop: px(12),
      borderTopWidth: 0.75,
      borderTopColor: COR.borda,
      fontSize: px(10.5),
      color: COR.suave,
    },
  });
}

/** "Banco A · Ag 0001 · CC 123-4", omitindo o que estiver vazio. */
function dadosBancarios(banco: string, agencia: string, conta: string): string {
  return [banco, agencia && `Ag ${agencia}`, conta && `CC ${conta}`]
    .filter(Boolean)
    .join(" · ");
}

type Props = {
  dados: DadosOS;
  numero?: string;
  fontes?: FontesPDF;
  /** Logo da Domma (URL ou caminho). Sem ele, o cabeçalho sai só com o texto. */
  logo?: string;
};

export function OSDocumento({
  dados,
  numero,
  fontes = FONTES_PADRAO,
  logo,
}: Props) {
  const v = dados.venda;
  const principal = formatarBRL(dados.principal.valorCentavos);
  const eComissao = dados.tipo !== "premio";
  const tituloDoc = eComissao ? "Liberação de Comissão" : "Liberação de Prêmio";
  const rotuloValor = eComissao ? "Valor da comissão" : "Valor do prêmio";
  // O aviso já pode vir com "Atenção:" no texto; o layout põe a palavra em negrito, então tira daqui para não repetir.
  const textoAviso = (dados.aviso ?? "")
    .replace(/^\s*aten[cç][aã]o\s*:?\s*/i, "")
    .trim();

  // O destinatário principal (corretor no house, imobiliária no imob) abre a lista, com os dados de pagamento dele.
  // OS emitidas antes desse campo existir não têm `principalPessoa` e saem como antes.
  const cartoes: BeneficiarioOS[] = dados.principalPessoa
    ? [
        {
          ...dados.principalPessoa,
          papel: dados.principal.papel,
          rotulo: dados.principal.rotulo,
          tipoValor: "Comissão",
          valorCentavos: dados.principal.valorCentavos,
          valorRegraCentavos: dados.principal.valorRegraCentavos,
        },
        ...dados.beneficiarios,
      ]
    : dados.beneficiarios;

  // Tudo cabe em uma página só: com muitos beneficiários, o documento inteiro (letras e espaços) encolhe na mesma proporção.
  const textoAvisoLinhas = Math.ceil(textoAviso.length / 95);
  const compacto = cartoes.length >= 3;
  const alturaEstimada =
    720 +
    textoAvisoLinhas * 18 +
    cartoes.reduce((soma, b) => {
      const titular = b.titular.valor && b.titular.valor !== b.nome.valor;
      return (
        soma + (compacto ? 66 + (titular ? 14 : 0) : 150 + (titular ? 55 : 0))
      );
    }, 0);
  const escala = Math.max(0.45, Math.min(1, 985 / alturaEstimada));
  const px: Px = (n) => n * PX_PT * escala;
  const s = estilos(fontes, px);

  const Secao = ({ titulo, topo }: { titulo: string; topo: number }) => (
    <View style={[s.secao, { marginTop: px(topo) }]}>
      <Text style={s.secaoTitulo}>{titulo}</Text>
      <View style={s.secaoLinha} />
    </View>
  );

  /**
   * Texto em IBM Plex Mono. O glifo do espaço dessa fonte não é lido pelo react-pdf (derruba a renderização), então os
   * espaços saem na fonte normal; e só entra em mono o que é número e pontuação (qualquer outra coisa vai na fonte normal).
   */
  const Mono = ({
    texto,
    estilo,
  }: {
    texto: string;
    estilo?: ReturnType<typeof StyleSheet.create>[string];
  }) => {
    if (!/^[0-9R$.,\-/\s]+$/.test(texto))
      return <Text style={estilo}>{texto}</Text>;
    return (
      <Text style={estilo}>
        {texto.split(/(\s+)/).map((p, i) =>
          /^\s+$/.test(p) ? (
            " "
          ) : p ? (
            <Text key={i} style={s.mono}>
              {p}
            </Text>
          ) : null,
        )}
      </Text>
    );
  };

  const Campo = ({
    rotulo,
    valor,
    largo,
    monoValor,
  }: {
    rotulo: string;
    valor: string;
    largo?: boolean;
    monoValor?: boolean;
  }) => (
    <View style={largo ? s.campoLargo : s.campo}>
      <Text style={s.campoRotulo}>{rotulo}</Text>
      {monoValor ? (
        <Mono texto={valor || "Não informado"} estilo={s.campoValorNF} />
      ) : (
        <Text style={s.campoValorNF}>{valor || "Não informado"}</Text>
      )}
    </View>
  );

  const CampoVenda = ({
    rotulo,
    valor,
    largo,
  }: {
    rotulo: string;
    valor: string;
    largo?: boolean;
  }) => (
    <View style={largo ? s.campoLargo : s.campo}>
      <Text style={s.campoRotulo}>{rotulo}</Text>
      <Text style={s.campoValor}>{valor || "Não informado"}</Text>
    </View>
  );

  const Cartao = ({ b }: { b: BeneficiarioOS }) => (
    <View style={s.cartao} wrap={false}>
      <View style={s.cartaoTopo}>
        <View style={{ flex: 1 }}>
          <Text style={s.campoRotulo}>
            {b.tipoValor === "Bonificação" ? "Bonificação · " : ""}
            {b.rotulo}
          </Text>
          <Text style={s.cartaoNome}>
            {b.nome.valor || "Nome não informado"}
          </Text>
        </View>
        <Text style={s.cartaoValor}>{formatarBRL(b.valorCentavos)}</Text>
      </View>
      <View style={s.cartaoGrade}>
        <View style={[s.cartaoCelula, s.cartaoCelulaBorda]}>
          <Text style={s.campoRotulo}>CPF/CNPJ</Text>
          <Text style={s.cartaoLinha}>{b.documento.valor}</Text>
        </View>
        <View style={[s.cartaoCelula, s.cartaoCelulaBorda]}>
          <Text style={s.campoRotulo}>Banco · Ag · Conta</Text>
          <Text style={s.cartaoLinha}>
            {dadosBancarios(b.banco.valor, b.agencia.valor, b.conta.valor)}
          </Text>
        </View>
        <View style={s.cartaoCelula}>
          <Text style={s.campoRotulo}>Chave Pix</Text>
          <Text style={s.cartaoLinha}>{b.pix.valor}</Text>
        </View>
      </View>
      {b.titular.valor && b.titular.valor !== b.nome.valor ? (
        <View style={s.cartaoTitular}>
          <Text style={s.campoRotulo}>Titular da conta</Text>
          <Text style={s.cartaoLinha}>{b.titular.valor}</Text>
        </View>
      ) : null}
    </View>
  );

  const CartaoCompacto = ({ b }: { b: BeneficiarioOS }) => {
    const titularDiferente =
      b.titular.valor && b.titular.valor !== b.nome.valor;
    return (
      <View style={s.linha} wrap={false}>
        <View
          style={[s.linhaCelula, { flex: 1.5, backgroundColor: COR.fundo }]}
        >
          <Text style={[s.campoRotulo, { fontSize: px(8.5) }]}>
            {b.tipoValor === "Bonificação" ? "Bonif. · " : ""}
            {b.rotulo}
          </Text>
          <Text style={[s.linhaTexto, s.negrito]}>
            {b.nome.valor || "Nome não informado"}
          </Text>
        </View>
        <View style={[s.linhaCelula, { flex: 1.1 }]}>
          <Text style={[s.campoRotulo, { fontSize: px(8.5) }]}>CPF/CNPJ</Text>
          <Text style={s.linhaTexto}>{b.documento.valor || " "}</Text>
        </View>
        <View style={[s.linhaCelula, { flex: 1.7 }]}>
          <Text style={[s.campoRotulo, { fontSize: px(8.5) }]}>
            Banco · Ag · Conta
          </Text>
          <Text style={s.linhaTexto}>
            {dadosBancarios(b.banco.valor, b.agencia.valor, b.conta.valor) ||
              " "}
          </Text>
          {titularDiferente ? (
            <Text
              style={[s.linhaTexto, { color: COR.suave, fontSize: px(9.5) }]}
            >
              Titular: {b.titular.valor}
            </Text>
          ) : null}
        </View>
        <View style={[s.linhaCelula, { flex: 1.3 }]}>
          <Text style={[s.campoRotulo, { fontSize: px(8.5) }]}>Chave Pix</Text>
          <Text style={s.linhaTexto}>{b.pix.valor || " "}</Text>
        </View>
        <View
          style={[
            s.linhaCelula,
            {
              flex: 1,
              borderRightWidth: 0,
              justifyContent: "center",
              alignItems: "flex-end",
            },
          ]}
        >
          <Text style={s.linhaValor}>{formatarBRL(b.valorCentavos)}</Text>
        </View>
      </View>
    );
  };

  const LinhaMemoria = ({
    rotulo,
    valor,
  }: {
    rotulo: string;
    valor: string;
  }) => (
    <View style={s.memoriaLinha}>
      <Text style={s.memoriaRotulo}>{rotulo}</Text>
      <Mono texto={valor} />
    </View>
  );

  return (
    <Document
      title={`${dados.titulo}${numero ? ` ${numero}` : ""}`}
      author="Domma Pay"
      language="pt-BR"
    >
      <Page size="A4" style={s.pagina}>
        <View style={s.barra} fixed />

        <View style={s.topo}>
          {logo ? (
            <Image src={logo} style={s.logo} />
          ) : (
            <Text style={[s.negrito, { fontSize: px(22), color: COR.azul }]}>
              Domma
            </Text>
          )}
          <View>
            <Text style={s.docRotulo}>DOCUMENTO</Text>
            <Text style={s.docTitulo}>{tituloDoc}</Text>
          </View>
        </View>

        <View style={s.destaque}>
          <View style={s.destaqueEsq}>
            <Text style={s.destaqueSaud}>
              Prezado(a), o seu repasse está disponível.
            </Text>
            <Text style={s.destaqueAviso}>
              Para que o pagamento seja liberado, é preciso emitir a Nota
              Fiscal.
            </Text>
          </View>
          <View style={s.destaqueDir}>
            <Text style={s.destaqueRotulo}>{rotuloValor}</Text>
            <Text style={s.destaqueValor}>{principal}</Text>
          </View>
        </View>

        <Secao titulo="Dados da venda" topo={20} />
        <View style={[s.grade, { marginTop: px(14) }]}>
          <CampoVenda rotulo="Empreendimento" valor={v.empreendimento.valor} />
          <CampoVenda
            rotulo="Bloco · Unidade"
            valor={[v.bloco.valor, v.unidade.valor].filter(Boolean).join(" · ")}
          />
          <CampoVenda rotulo="Cliente" valor={v.cliente.valor} largo />
          <CampoVenda rotulo="Imobiliária" valor={v.imobiliaria.valor} />
          <CampoVenda rotulo="Corretor(a)" valor={v.corretor.valor} />
        </View>

        <View wrap={false}>
          <Secao titulo="Memória de cálculo" topo={20} />
          <View style={{ marginTop: px(8) }}>
            <LinhaMemoria
              rotulo="Valor de avaliação"
              valor={formatarBRL(v.valorUnidadeCentavos.valor)}
            />
            <LinhaMemoria
              rotulo="Bônus"
              valor={formatarBRL(v.descontoCentavos.valor)}
            />
            <LinhaMemoria
              rotulo="Valor de venda"
              valor={formatarBRL(v.valorVendaCentavos.valor)}
            />
            <LinhaMemoria
              rotulo={eComissao ? "Comissão" : "Prêmio"}
              valor={principal}
            />
            <View style={s.memoriaTotal}>
              <Text>A receber</Text>
              <Mono texto={principal} estilo={s.memoriaTotalValor} />
            </View>
          </View>
          <Text style={s.memoriaNota}>
            Importar na descrição dos serviços da Nota Fiscal.
          </Text>
        </View>

        <Secao titulo="Liberação por beneficiário" topo={18} />
        {cartoes.map((b, i) =>
          compacto ? (
            <CartaoCompacto key={`${b.papel}-${i}`} b={b} />
          ) : (
            <Cartao key={`${b.papel}-${i}`} b={b} />
          ),
        )}

        <View wrap={false}>
          <Secao titulo="Dados para emissão da Nota Fiscal" topo={18} />
          <View style={[s.grade, { marginTop: px(12), rowGap: px(14) }]}>
            <Campo rotulo="Razão social" valor={dados.spe.razaoSocial.valor} />
            <Campo rotulo="CNPJ" valor={dados.spe.cnpj.valor} monoValor />
            <Campo rotulo="Endereço" valor={dados.spe.endereco.valor} largo />
          </View>
        </View>

        {textoAviso ? (
          <Text style={s.aviso} wrap={false}>
            <Text style={s.negrito}>Atenção:</Text> {textoAviso}
          </Text>
        ) : null}

        <View style={s.rodape} fixed>
          <Text>
            {numero ? `${numero} · ` : "Prévia · "}gerada pelo Domma Pay
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Página ${pageNumber} de ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}
