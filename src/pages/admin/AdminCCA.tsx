import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Plus, Pencil, Trash2, Building2, Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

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
  const [deleteTarget, setDeleteTarget] = useState<CCACompany | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const { toast } = useToast();

  const fetchCompanies = async () => {
    setIsLoading(true);
    const { data, error } = await supabase.from('cca_companies').select('*').order('name');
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
    // Sem esta trava, Enter no campo e clique no botão cadastram duas vezes.
    if (isSaving) return;
    setIsSaving(true);
    try {
    if (editingId) {
      const { error } = await supabase.from('cca_companies').update({ name: name.trim() }).eq('id', editingId);
      if (error) { toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao atualizar empresa.' }); return; }
      toast({ title: 'Empresa CCA atualizada com sucesso.' });
    } else {
      const { error } = await supabase.from('cca_companies').insert({ name: name.trim() });
      if (error) { toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao cadastrar empresa.' }); return; }
      toast({ title: 'Empresa CCA cadastrada com sucesso.' });
    }
    setDialogOpen(false);
    setEditingId(null);
    setName('');
    fetchCompanies();
    } finally {
      setIsSaving(false);
    }
  };

  const handleEdit = (company: CCACompany) => {
    setEditingId(company.id);
    setName(company.name);
    setDialogOpen(true);
  };

  // Única exclusão do painel que não pedia confirmação: um clique na lixeira já
  // apagava a empresa. As demais telas do módulo usam AlertDialog — aqui também.
  const handleDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    const { error } = await supabase.from('cca_companies').delete().eq('id', deleteTarget.id);
    setIsDeleting(false);
    setDeleteTarget(null);
    if (error) {
      toast({ variant: 'destructive', title: 'Erro', description: 'Erro ao excluir empresa. Pode haver propostas vinculadas.' });
      return;
    }
    toast({ title: 'Empresa CCA removida.' });
    fetchCompanies();
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
            <Building2 className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h3 className="font-semibold">Empresas Correspondentes (CCA)</h3>
            <p className="text-xs text-muted-foreground">
              {companies.length} empresa(s) cadastrada(s)
            </p>
          </div>
        </div>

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
                  onKeyDown={(e) => e.key === 'Enter' && handleSave()}
                />
              </div>
              <Button onClick={handleSave} className="w-full gap-2" disabled={isSaving}>
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                {editingId ? 'Salvar Alterações' : 'Cadastrar'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <p className="text-muted-foreground text-center py-10 text-sm">Carregando...</p>
          ) : companies.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="w-12 h-12 rounded-2xl bg-muted flex items-center justify-center mb-3">
                <Building2 className="h-6 w-6 text-muted-foreground/40" />
              </div>
              <p className="font-medium text-muted-foreground">Nenhuma empresa CCA cadastrada</p>
              <p className="text-sm text-muted-foreground/60 mt-1">Clique em "Nova Empresa" para começar</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/40">
                  <TableHead className="font-semibold">Empresa</TableHead>
                  <TableHead className="font-semibold">Cadastro</TableHead>
                  <TableHead className="w-24 text-right font-semibold">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {companies.map((company) => (
                  <TableRow key={company.id} className="hover:bg-muted/30">
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
                          <Building2 className="h-3.5 w-3.5 text-primary" />
                        </div>
                        <span className="font-medium">{company.name}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {format(new Date(company.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => handleEdit(company)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" onClick={() => setDeleteTarget(company)}>
                          <Trash2 className="h-3.5 w-3.5" />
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

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir empresa CCA?</AlertDialogTitle>
            <AlertDialogDescription>
              <strong>{deleteTarget?.name}</strong> será removida permanentemente.
              Propostas já vinculadas a ela impedem a exclusão.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleDelete(); }}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
