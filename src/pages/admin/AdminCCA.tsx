import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Plus, Pencil, Trash2, Building2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

interface CCACompany {
  id: string;
  name: string;
  created_at: string;
}

export default function AdminCCA() {
  const [companies, setCompanies] = useState<CCACompany[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const { toast } = useToast();

  const fetchCompanies = async () => {
    setIsLoading(true);
    const { data, error } = await supabase
      .from('cca_companies')
      .select('*')
      .order('name');
    
    if (error) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao carregar empresas CCA.' });
    } else {
      setCompanies(data || []);
    }
    setIsLoading(false);
  };

  useEffect(() => { fetchCompanies(); }, []);

  const handleSave = async () => {
    if (!name.trim()) {
      toast({ variant: 'destructive', title: 'Nome obrigatório', description: 'Informe o nome da empresa.' });
      return;
    }

    if (editingId) {
      const { error } = await supabase.from('cca_companies').update({ name: name.trim() }).eq('id', editingId);
      if (error) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao atualizar empresa.' });
        return;
      }
      toast({ title: 'Atualizado', description: 'Empresa CCA atualizada com sucesso.' });
    } else {
      const { error } = await supabase.from('cca_companies').insert({ name: name.trim() });
      if (error) {
        toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao cadastrar empresa.' });
        return;
      }
      toast({ title: 'Cadastrado', description: 'Empresa CCA cadastrada com sucesso.' });
    }

    setDialogOpen(false);
    setEditingId(null);
    setName('');
    fetchCompanies();
  };

  const handleEdit = (company: CCACompany) => {
    setEditingId(company.id);
    setName(company.name);
    setDialogOpen(true);
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from('cca_companies').delete().eq('id', id);
    if (error) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao excluir empresa. Pode haver propostas vinculadas.' });
      return;
    }
    toast({ title: 'Excluído', description: 'Empresa CCA removida.' });
    fetchCompanies();
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          <Building2 className="h-5 w-5 text-primary" />
          Empresas Correspondentes (CCA)
        </CardTitle>
        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) { setEditingId(null); setName(''); } }}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              Nova Empresa
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingId ? 'Editar Empresa CCA' : 'Cadastrar Empresa CCA'}</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 pt-4">
              <div className="space-y-2">
                <Label>Nome da Empresa *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nome da empresa correspondente"
                />
              </div>
              <Button onClick={handleSave} className="w-full">
                {editingId ? 'Salvar Alterações' : 'Cadastrar'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <p className="text-muted-foreground text-center py-8">Carregando...</p>
        ) : companies.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">Nenhuma empresa CCA cadastrada.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead className="w-24 text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.map((company) => (
                <TableRow key={company.id}>
                  <TableCell className="font-medium">{company.name}</TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1">
                      <Button variant="ghost" size="icon" onClick={() => handleEdit(company)}>
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button variant="ghost" size="icon" className="text-destructive" onClick={() => handleDelete(company.id)}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
