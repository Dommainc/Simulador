import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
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
import { ScrollArea } from '@/components/ui/scroll-area';
import { useToast } from '@/hooks/use-toast';
import { Loader2, PlusCircle, Save, Building, ChevronRight, Trash2 } from 'lucide-react';
import { getUserFriendlyError } from '@/lib/errorHandler';

interface DbEmpreendimento {
  id: string;
  name: string;
  city: string | null;
}

interface EvolutionEntry {
  month_index: number;
  percentage: number;
}

const MAX_MONTHS = 120;

export default function AdminEmpreendimentos() {
  const { toast } = useToast();
  const [empreendimentos, setEmpreendimentos] = useState<DbEmpreendimento[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [evolution, setEvolution] = useState<EvolutionEntry[]>([]);
  const [isLoadingEvolution, setIsLoadingEvolution] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<DbEmpreendimento | null>(null);

  useEffect(() => {
    fetchEmpreendimentos();
  }, []);

  async function fetchEmpreendimentos() {
    try {
      const { data } = await supabase
        .from('empreendimentos')
        .select('*')
        .order('name');
      setEmpreendimentos((data || []) as DbEmpreendimento[]);
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error:', error);
    } finally {
      setIsLoading(false);
    }
  }

  async function fetchEvolution(empId: string) {
    setIsLoadingEvolution(true);
    setSelectedId(empId);
    try {
      const { data } = await (supabase
        .from('evolucao_obra' as any)
        .select('*')
        .eq('empreendimento_id', empId)
        .order('month_index') as any);

      if (data && data.length > 0) {
        // Build entries from 0 to max month_index found
        const maxMonth = Math.max(...data.map((d: any) => Number(d.month_index)));
        const entries: EvolutionEntry[] = [];
        for (let i = 0; i <= maxMonth; i++) {
          const found = data.find((d: any) => Number(d.month_index) === i);
          entries.push({
            month_index: i,
            percentage: found ? Number(found.percentage) : 0,
          });
        }
        setEvolution(entries);
      } else {
        // Start with 24 empty months
        const entries: EvolutionEntry[] = [];
        for (let i = 0; i < 24; i++) {
          entries.push({ month_index: i, percentage: 0 });
        }
        setEvolution(entries);
      }
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error:', error);
    } finally {
      setIsLoadingEvolution(false);
    }
  }

  async function handleAddEmpreendimento(e: React.FormEvent) {
    e.preventDefault();
    try {
      const { error } = await supabase
        .from('empreendimentos')
        .insert({ name: newName, city: newCity || null } as any);

      if (error) throw error;

      toast({ title: 'Empreendimento cadastrado!' });
      setDialogOpen(false);
      setNewName('');
      setNewCity('');
      await fetchEmpreendimentos();
    } catch (error: any) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
    }
  }

  async function handleDeleteEmpreendimento() {
    if (!deleteTarget) return;
    try {
      // First snapshot: update simulacoes that reference this empreendimento name
      // so old simulations keep the name as text (dados_completos already has snapshot)

      // Delete evolution data first (FK constraint)
      await (supabase
        .from('evolucao_obra' as any)
        .delete()
        .eq('empreendimento_id', deleteTarget.id) as any);

      // Delete the empreendimento
      const { error } = await supabase
        .from('empreendimentos')
        .delete()
        .eq('id', deleteTarget.id);

      if (error) throw error;

      toast({ title: `"${deleteTarget.name}" excluído com sucesso.` });
      
      if (selectedId === deleteTarget.id) {
        setSelectedId(null);
        setEvolution([]);
      }
      setDeleteTarget(null);
      await fetchEmpreendimentos();
    } catch (error: any) {
      toast({ title: 'Erro ao excluir', description: getUserFriendlyError(error), variant: 'destructive' });
    }
  }

  function updateEvolution(monthIndex: number, percentage: number) {
    setEvolution((prev) =>
      prev.map((e) =>
        e.month_index === monthIndex ? { ...e, percentage } : e
      )
    );
  }

  async function handleSaveEvolution() {
    if (!selectedId) return;
    setIsSaving(true);
    try {
      // Delete existing entries
      await (supabase
        .from('evolucao_obra' as any)
        .delete()
        .eq('empreendimento_id', selectedId) as any);

      // Insert all entries with percentage > 0
      const toInsert = evolution
        .filter((e) => e.percentage > 0)
        .map((e) => ({
          empreendimento_id: selectedId,
          month_index: e.month_index,
          percentage: e.percentage,
        }));

      if (toInsert.length > 0) {
        const { error } = await (supabase
          .from('evolucao_obra' as any)
          .insert(toInsert) as any);
        if (error) throw error;
      }

      toast({ title: 'Evolução de obra salva com sucesso!' });
    } catch (error: any) {
      toast({ title: 'Erro ao salvar', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  }

  const selectedEmp = empreendimentos.find((e) => e.id === selectedId);

  // Find the last month with data > 0 for display optimization
  const addMonth = () => {
    if (evolution.length >= MAX_MONTHS) return;
    setEvolution(prev => [
      ...prev,
      { month_index: prev.length, percentage: 0 },
    ]);
  };

  const removeMonth = (monthIndex: number) => {
    setEvolution(prev => {
      const filtered = prev.filter(e => e.month_index !== monthIndex);
      // Re-index remaining months
      return filtered.map((e, i) => ({ ...e, month_index: i }));
    });
  };

  const lastFilledMonth = evolution.reduceRight(
    (acc, entry, idx) => (acc === -1 && entry.percentage > 0 ? idx : acc),
    -1
  );
  const visibleMonths = evolution.length;

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {empreendimentos.length} empreendimento(s) cadastrado(s)
        </p>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <PlusCircle className="h-4 w-4" />
              Novo Empreendimento
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Cadastrar Empreendimento</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleAddEmpreendimento} className="space-y-4">
              <div className="space-y-2">
                <Label>Nome *</Label>
                <Input
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  required
                  placeholder="Ex: Reserva Equitativa"
                />
              </div>
              <div className="space-y-2">
                <Label>Cidade</Label>
                <Input
                  value={newCity}
                  onChange={(e) => setNewCity(e.target.value)}
                  placeholder="Ex: São Paulo"
                />
              </div>
              <Button type="submit" className="w-full">
                Cadastrar
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: List */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building className="h-5 w-5 text-primary" />
              Empreendimentos
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {empreendimentos.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground text-center">
                Nenhum empreendimento cadastrado
              </p>
            ) : (
              <div className="divide-y">
                {empreendimentos.map((emp) => (
                  <div
                    key={emp.id}
                    className={`flex items-center transition-colors ${
                      selectedId === emp.id
                        ? 'bg-primary/10 border-l-2 border-primary'
                        : ''
                    }`}
                  >
                    <button
                      onClick={() => fetchEvolution(emp.id)}
                      className="flex-1 flex items-center justify-between px-4 py-3 text-left hover:bg-muted/50"
                    >
                      <div>
                        <p className="font-medium text-sm">{emp.name}</p>
                        {emp.city && (
                          <p className="text-xs text-muted-foreground">{emp.city}</p>
                        )}
                      </div>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="mr-2 text-destructive hover:text-destructive"
                      onClick={() => setDeleteTarget(emp)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Evolution Table */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">
                {selectedEmp
                  ? `Cronograma de Evolução - ${selectedEmp.name}`
                  : 'Selecione um Empreendimento'}
              </CardTitle>
              {selectedId && (
                <Button
                  onClick={handleSaveEvolution}
                  disabled={isSaving}
                  className="gap-2"
                >
                  {isSaving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Salvar Alterações
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            {!selectedId ? (
              <p className="text-muted-foreground text-center py-8">
                Selecione um empreendimento à esquerda para editar o cronograma de evolução
              </p>
            ) : isLoadingEvolution ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : (
              <ScrollArea className="h-[500px]">
                <div className="rounded-md border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-16">Mês</TableHead>
                        <TableHead className="text-right w-32">% Evolução</TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {evolution.slice(0, visibleMonths).map((entry) => (
                        <TableRow key={entry.month_index}>
                          <TableCell className="font-mono text-sm">
                            {entry.month_index + 1}
                          </TableCell>
                          <TableCell className="text-right">
                            <Input
                              type="number"
                              min="0"
                              max="200"
                              step="0.1"
                              value={entry.percentage}
                              onChange={(e) =>
                                updateEvolution(
                                  entry.month_index,
                                  parseFloat(e.target.value) || 0
                                )
                              }
                              className="w-24 text-right ml-auto"
                            />
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => removeMonth(entry.month_index)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex items-center justify-between mt-3">
                  <p className="text-xs text-muted-foreground">
                    {evolution.length} meses no cronograma (máx. {MAX_MONTHS})
                  </p>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={addMonth}
                    disabled={evolution.length >= MAX_MONTHS}
                  >
                    <PlusCircle className="h-4 w-4" />
                    Adicionar Mês
                  </Button>
                </div>
              </ScrollArea>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Empreendimento</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir <strong>"{deleteTarget?.name}"</strong>?
              <br /><br />
              Esta ação é irreversível. O cronograma de evolução será apagado.
              Simulações já salvas manterão os dados como snapshot e não serão afetadas.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteEmpreendimento}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
