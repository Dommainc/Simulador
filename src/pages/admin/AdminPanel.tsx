import type { ComponentType } from 'react';
import { CabecalhoPagina } from '@/components/layout/shell/CabecalhoPagina';
import type { LucideIcon } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Users, BarChart3, Building, Landmark, UsersRound, UserCheck, RefreshCw, ShieldCheck, FileCheck, SlidersHorizontal } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import type { Pode } from '@/lib/permissoes';
import AdminUsuarios from './AdminUsuarios';
import AdminCorretores from './AdminCorretores';
import AdminSimulacoes from './AdminSimulacoes';
import AdminEmpreendimentos from './AdminEmpreendimentos';
import AdminCCA from './AdminCCA';
import AdminTimes from './AdminTimes';
import AdminSincronizacao from './AdminSincronizacao';
import AdminPerfis from './AdminPerfis';
import AdminConferenciaCV from './AdminConferenciaCV';
import AdminParametros from './AdminParametros';
import { podeConfigurarReservaCv, reservaCvDisponivel } from '@/lib/reservaCvConfig';

interface Aba {
  valor: string;
  rotulo: string;
  Icone: LucideIcon;
  Conteudo: ComponentType;
  visivel: (pode: Pode) => boolean;
}

/**
 * Cada aba aparece só para quem tem a permissão correspondente. É conveniência
 * de tela: o que cada aba lê e grava continua barrado pelo RLS para quem não tem.
 */
const ABAS: Aba[] = [
  { valor: 'usuarios', rotulo: 'Usuários', Icone: Users, Conteudo: AdminUsuarios,
    visivel: (pode) => pode('usuarios.gerenciar') || pode('usuarios.atribuir_perfil') },
  { valor: 'perfis', rotulo: 'Perfis', Icone: ShieldCheck, Conteudo: AdminPerfis,
    visivel: (pode) => pode('perfis.gerenciar') },
  // Criar, bloquear e excluir corretor passa pela mesma função que usuários.
  { valor: 'corretores', rotulo: 'Corretores', Icone: UserCheck, Conteudo: AdminCorretores,
    visivel: (pode) => pode('usuarios.gerenciar') },
  { valor: 'simulacoes', rotulo: 'Simulações', Icone: BarChart3, Conteudo: AdminSimulacoes,
    visivel: (pode) => pode('simulacoes.ver_todas') || pode('simulacoes.gerenciar_todas') },
  { valor: 'empreendimentos', rotulo: 'Empreendimentos', Icone: Building, Conteudo: AdminEmpreendimentos,
    visivel: (pode) => pode('empreendimentos.gerenciar') },
  { valor: 'cca', rotulo: 'CCA', Icone: Landmark, Conteudo: AdminCCA,
    visivel: (pode) => pode('cca.gerenciar') },
  // A composição dos times vem do cadastro de corretores do CVCRM, que a edge
  // function só entrega a quem executa a sincronização.
  { valor: 'times', rotulo: 'Times', Icone: UsersRound, Conteudo: AdminTimes,
    visivel: (pode) => pode('times.ver') && pode('sincronizacao.executar') },
  { valor: 'sincronizacao', rotulo: 'Sincronização', Icone: RefreshCw, Conteudo: AdminSincronizacao,
    visivel: (pode) => pode('sincronizacao.executar') },
  // Resultado do agente de conferência de documentos (só leitura).
  { valor: 'conferencia-cv', rotulo: 'Conferência CV', Icone: FileCheck, Conteudo: AdminConferenciaCV,
    visivel: (pode) => pode('conferencia_cv.ver') },
  // Séries, tabelas de preço e tipo de venda da reserva no CV (só no ambiente local por enquanto).
  { valor: 'parametros', rotulo: 'Parâmetros', Icone: SlidersHorizontal, Conteudo: AdminParametros,
    visivel: (pode) => reservaCvDisponivel && podeConfigurarReservaCv(pode) },
];

export default function AdminPanel() {
  const { can } = useAuth();
  const abas = ABAS.filter((aba) => aba.visivel(can));

  return (
    <div className="space-y-6 animate-fade-in">
      <CabecalhoPagina sobretitulo="Configurações" titulo="Painel administrativo" />

      <Tabs defaultValue={abas[0]?.valor} className="space-y-4">
        <TabsList
          className="grid w-full"
          style={{ gridTemplateColumns: `repeat(${Math.max(abas.length, 1)}, minmax(0, 1fr))` }}
        >
          {abas.map(({ valor, rotulo, Icone }) => (
            <TabsTrigger key={valor} value={valor} className="gap-2">
              <Icone className="h-4 w-4" />
              {rotulo}
            </TabsTrigger>
          ))}
        </TabsList>

        {abas.map(({ valor, Conteudo }) => (
          <TabsContent key={valor} value={valor}>
            <Conteudo />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
