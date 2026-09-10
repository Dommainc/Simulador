import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Users, BarChart3, Building, Landmark, UsersRound, UserCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import AdminUsuarios from './AdminUsuarios';
import AdminCorretores from './AdminCorretores';
import AdminSimulacoes from './AdminSimulacoes';
import AdminEmpreendimentos from './AdminEmpreendimentos';
import AdminCCA from './AdminCCA';
import AdminTimes from './AdminTimes';
import AdminSincronizacao from './AdminSincronizacao';
import AdminPerfis from './AdminPerfis';

export default function AdminPanel() {
  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Painel Administrativo</h1>
        <p className="text-muted-foreground">
          Gestão de usuários, corretores, simulações, empreendimentos, CCA e times
        </p>
      </div>

      <Tabs defaultValue="usuarios" className="space-y-4">
        <TabsList className="grid w-full grid-cols-8">
          <TabsTrigger value="usuarios" className="gap-2">
            <Users className="h-4 w-4" />
            Usuários
          </TabsTrigger>
          <TabsTrigger value="perfis" className="gap-2">
            <ShieldCheck className="h-4 w-4" />
            Perfis
          </TabsTrigger>
          <TabsTrigger value="corretores" className="gap-2">
            <UserCheck className="h-4 w-4" />
            Corretores
          </TabsTrigger>
          <TabsTrigger value="simulacoes" className="gap-2">
            <BarChart3 className="h-4 w-4" />
            Simulações
          </TabsTrigger>
          <TabsTrigger value="empreendimentos" className="gap-2">
            <Building className="h-4 w-4" />
            Empreendimentos
          </TabsTrigger>
          <TabsTrigger value="cca" className="gap-2">
            <Landmark className="h-4 w-4" />
            CCA
          </TabsTrigger>
          <TabsTrigger value="times" className="gap-2">
            <UsersRound className="h-4 w-4" />
            Times
          </TabsTrigger>
          <TabsTrigger value="sincronizacao" className="gap-2">
            <RefreshCw className="h-4 w-4" />
            Sincronização
          </TabsTrigger>
        </TabsList>

        <TabsContent value="usuarios">
          <AdminUsuarios />
        </TabsContent>
        <TabsContent value="perfis">
          <AdminPerfis />
        </TabsContent>
        <TabsContent value="corretores">
          <AdminCorretores />
        </TabsContent>
        <TabsContent value="simulacoes">
          <AdminSimulacoes />
        </TabsContent>
        <TabsContent value="empreendimentos">
          <AdminEmpreendimentos />
        </TabsContent>
        <TabsContent value="cca">
          <AdminCCA />
        </TabsContent>
        <TabsContent value="times">
          <AdminTimes />
        </TabsContent>
        <TabsContent value="sincronizacao">
          <AdminSincronizacao />
        </TabsContent>
      </Tabs>
    </div>
  );
}
