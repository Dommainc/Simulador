import { useSearchParams } from 'react-router-dom';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAcessoComissoes } from '@/lib/comissoes/acesso';
import { AbaCentrosCusto, AbaEmpresas } from '@/components/comissoes/config/AbasCadastro';
import { FormularioParametros } from '@/components/comissoes/config/FormularioParametros';
import Beneficiarios from '@/pages/comissoes/Beneficiarios';
import Regras from '@/pages/comissoes/Regras';
import { SecaoPadroesSienge } from '@/pages/comissoes/Sienge';

const SUBABAS = [
  { id: 'beneficiarios', rotulo: 'Beneficiários' },
  { id: 'regras', rotulo: 'Regras' },
  { id: 'empresas', rotulo: 'Empresas' },
  { id: 'centros-custo', rotulo: 'Centros de custo' },
  { id: 'sienge', rotulo: 'Sienge' },
  { id: 'cv', rotulo: 'CV' },
  { id: 'fixos', rotulo: 'Valores fixos' },
] as const;

export type SecaoComissao = (typeof SUBABAS)[number]['id'];

/** Conteúdo de uma seção dos parâmetros de comissão, sem as sub-abas em volta. */
function ConteudoSecao({ id }: { id: SecaoComissao }) {
  switch (id) {
    case 'beneficiarios':
      return <Beneficiarios embutida />;
    case 'regras':
      return <Regras embutida />;
    case 'empresas':
      return <AbaEmpresas />;
    case 'centros-custo':
      return <AbaCentrosCusto />;
    case 'sienge':
      return (
        <div className="flex flex-col gap-6">
          <SecaoPadroesSienge />
          <FormularioParametros grupo="sienge" titulo="Quem paga cada canal" descricao="Os títulos de comissão são lançados no Contas a Pagar, um por beneficiário, e a empresa devedora depende do canal da regra." />
        </div>
      );
    case 'cv':
      return <FormularioParametros grupo="cv" titulo="Envio de comissões ao CV" descricao="Valores gravados em cada comissão criada na reserva do CV." />;
    case 'fixos':
      return (
        <FormularioParametros
          grupo="fixos"
          titulo="Valores fixos e diretores"
          descricao="Valores pagos em toda OS e o vínculo dos diretores no CV. Os nomes dos beneficiários fixos continuam no cadastro."
        />
      );
  }
}

function AvisoSomenteConsulta() {
  const { configurar } = useAcessoComissoes();
  if (configurar) return null;
  return (
    <p className="rounded-lg border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-primary">
      Cadastros, regras e parâmetros só podem ser alterados por quem configura o módulo. Você pode consultar.
    </p>
  );
}

/**
 * Uma ou mais seções dos parâmetros de comissão, empilhadas, com o aviso de somente consulta. O painel administrativo
 * usa esta forma para mostrar cada seção na sua área (Comissões ou Integrações).
 */
export function SecoesComissoes({ ids }: { ids: SecaoComissao[] }) {
  return (
    <div className="space-y-6">
      <AvisoSomenteConsulta />
      {ids.map((id) => (
        <ConteudoSecao key={id} id={id} />
      ))}
    </div>
  );
}

/**
 * Parâmetros do módulo de comissões com todas as sub-abas: beneficiários (quem recebe), regras de cálculo,
 * cadastros e padrões do Sienge, parâmetros de envio ao CV e valores fixos. Quem não configura só consulta; o servidor
 * confere a permissão de novo a cada gravação.
 */
export default function AdminComissoes() {
  const [params, setParams] = useSearchParams();
  const pedida = params.get('sub');
  const sub = SUBABAS.some((a) => a.id === pedida) ? (pedida as string) : SUBABAS[0].id;

  return (
    <div className="space-y-4">
      <AvisoSomenteConsulta />

      <Tabs
        value={sub}
        onValueChange={(v) => setParams((p) => { const n = new URLSearchParams(p); n.set('sub', v); return n; }, { replace: true })}
        className="flex flex-col gap-5"
      >
        <TabsList className="h-auto flex-wrap justify-start gap-1 rounded-xl bg-[#dbe9fc] p-1.5">
          {SUBABAS.map((a) => (
            <TabsTrigger
              key={a.id}
              value={a.id}
              className="rounded-lg px-3.5 py-2 text-[13.5px] font-semibold text-[#2c5fb3] data-[state=active]:bg-[#2c5fb3] data-[state=active]:text-white data-[state=active]:shadow-md"
            >
              {a.rotulo}
            </TabsTrigger>
          ))}
        </TabsList>

        {SUBABAS.map((a) => (
          <TabsContent key={a.id} value={a.id} className="mt-0">
            <ConteudoSecao id={a.id} />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
