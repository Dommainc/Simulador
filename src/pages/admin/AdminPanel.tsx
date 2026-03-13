import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Users, BarChart3, Building, Landmark } from 'lucide-react';
import AdminUsuarios from './AdminUsuarios';
import AdminSimulacoes from './AdminSimulacoes';
import AdminEmpreendimentos from './AdminEmpreendimentos';
import AdminCCA from './AdminCCA';

export default function AdminPanel() {
  return (
    <div className="p-4 lg:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Painel Administrativo</h1>
        <p className="text-muted-foreground">
          Gestão de usuários, simulações, empreendimentos e CCA
        </p>
      </div>

      <Tabs defaultValue="usuarios" className="space-y-4">
        <TabsList className="grid w-full grid-cols-4">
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
      </Tabs>
    </div>
  );
}
