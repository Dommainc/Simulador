import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Users, BarChart3, Building, Landmark, UsersRound } from 'lucide-react';
import AdminUsuarios from './AdminUsuarios';
import AdminSimulacoes from './AdminSimulacoes';
import AdminEmpreendimentos from './AdminEmpreendimentos';
import AdminCCA from './AdminCCA';
import AdminTimes from './AdminTimes';

export default function AdminPanel() {
  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Painel Administrativo</h1>
        <p className="text-muted-foreground">
          Gestão de usuários, simulações, empreendimentos, CCA e times
        </p>
      </div>

      <Tabs defaultValue="usuarios" className="space-y-4">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="usuarios" className="gap-2">
            <Users className="h-4 w-4" />
            Usuários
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
        </TabsList>

        <TabsContent value="usuarios">
          <AdminUsuarios />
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
      </Tabs>
    </div>
  );
}
