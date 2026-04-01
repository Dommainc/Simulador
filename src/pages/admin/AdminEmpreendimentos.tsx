import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, PlusCircle, Save, Building, Trash2, Zap, X, Plus } from 'lucide-react';
import { getUserFriendlyError } from '@/lib/errorHandler';

interface DbEmpreendimento {
  id: string;
  name: string;
  city: string | null;
  start_date: string | null;
}

interface EvolutionEntry {
  month_index: number;
  percentage: number;
}

type EmpStatus = 'done' | 'partial' | 'empty';

const MAX_MONTHS = 120;

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

/** Calendar always starts in January of the year from start_date */
function formatMonthLabel(monthIndex: number, startDate: string | null): string {
  if (!startDate) return `Mês ${monthIndex + 1}`;
  const d = new Date(startDate + 'T12:00:00');
  const year = d.getFullYear();
  // Calendar always starts in January regardless of start_date month
  const totalMonth = monthIndex; // 0 = January
  const displayYear = year + Math.floor(totalMonth / 12);
  const displayMonth = ((totalMonth % 12) + 12) % 12;
  return `${MONTH_NAMES[displayMonth]} ${displayYear}`;
}

/** Returns the 0-based month offset where construction starts (e.g. March = 2) */
function getConstructionStartOffset(startDate: string | null): number {
  if (!startDate) return 0;
  const d = new Date(startDate + 'T12:00:00');
  return d.getMonth(); // 0=Jan, 1=Feb, ...
}

function getStatus(evolution: EvolutionEntry[]): EmpStatus {
  const filled = evolution.filter(e => e.percentage > 0);
  if (filled.length === 0) return 'empty';
  if (filled.some(e => e.percentage >= 100)) return 'done';
  return 'partial';
}

function getMaxPct(evolution: EvolutionEntry[]): number {
  if (evolution.length === 0) return 0;
  return Math.max(...evolution.map(e => e.percentage));
}

function getConstructionMonths(evolution: EvolutionEntry[]): number {
  const idx = evolution.findIndex(e => e.percentage >= 100);
  return idx >= 0 ? idx + 1 : evolution.length;
}

export default function AdminEmpreendimentos() {
  const { toast } = useToast();
  const [empreendimentos, setEmpreendimentos] = useState<DbEmpreendimento[]>([]);
  const [evolutionMap, setEvolutionMap] = useState<Record<string, EvolutionEntry[]>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [evolution, setEvolution] = useState<EvolutionEntry[]>([]);
  const [isLoadingEvolution, setIsLoadingEvolution] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newMonths, setNewMonths] = useState(24);
  const [newStartDate, setNewStartDate] = useState('2026-01-01');
  const [deleteTarget, setDeleteTarget] = useState<DbEmpreendimento | null>(null);
  const [fillFrom, setFillFrom] = useState(0);
  const [fillTo, setFillTo] = useState(100);
  const [fillOver, setFillOver] = useState(24);
  const [fillStartMonth, setFillStartMonth] = useState(1);

  const fetchEmpreendimentos = useCallback(async () => {
    try {
      const { data: emps } = await supabase.from('empreendimentos').select('*').order('name');
      const { data: evols } = await (supabase.from('evolucao_obra' as any).select('*').order('month_index') as any);

      const list = (emps || []) as DbEmpreendimento[];
      setEmpreendimentos(list);

      const map: Record<string, EvolutionEntry[]> = {};
      for (const emp of list) {
        const entries = ((evols || []) as any[])
          .filter((e: any) => e.empreendimento_id === emp.id)
          .sort((a: any, b: any) => a.month_index - b.month_index)
          .map((e: any) => ({ month_index: Number(e.month_index), percentage: Number(e.percentage) }));
        map[emp.id] = entries;
      }
      setEvolutionMap(map);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { fetchEmpreendimentos(); }, [fetchEmpreendimentos]);

  const fetchEvolution = async (empId: string) => {
    setIsLoadingEvolution(true);
    setSelectedId(empId);
    try {
      const { data } = await (supabase.from('evolucao_obra' as any).select('*').eq('empreendimento_id', empId).order('month_index') as any);
      if (data && data.length > 0) {
        const maxMonth = Math.max(...data.map((d: any) => Number(d.month_index)));
        const entries: EvolutionEntry[] = [];
        for (let i = 0; i <= maxMonth; i++) {
          const found = data.find((d: any) => Number(d.month_index) === i);
          entries.push({ month_index: i, percentage: found ? Number(found.percentage) : 0 });
        }
        setEvolution(entries);
        setFillOver(entries.length);
      } else {
        const entries: EvolutionEntry[] = Array.from({ length: 24 }, (_, i) => ({ month_index: i, percentage: 0 }));
        setEvolution(entries);
        setFillOver(24);
      }
    } finally {
      setIsLoadingEvolution(false);
    }
  };

  const updateEvolution = (monthIndex: number, value: number) => {
    setEvolution(prev => prev.map(e => e.month_index === monthIndex ? { ...e, percentage: value } : e));
  };

  const handleLinear = () => {
    const n = evolution.length;
    setEvolution(evolution.map((e, i) => ({ ...e, percentage: parseFloat(((i + 1) / n * 100).toFixed(2)) })));
  };

  const handleFillRange = () => {
    const startIdx = Math.max(0, fillStartMonth - 1);
    const endIdx = Math.min(startIdx + fillOver, evolution.length);
    const n = endIdx - startIdx;
    if (n <= 0) return;
    const step = n > 1 ? (fillTo - fillFrom) / (n - 1) : 0;
    setEvolution(prev => prev.map((e, i) => {
      if (i < startIdx || i >= endIdx) return e;
      const localIdx = i - startIdx;
      return { ...e, percentage: parseFloat((fillFrom + step * localIdx).toFixed(2)) };
    }));
  };

  const handleClear = () => {
    setEvolution(prev => prev.map(e => ({ ...e, percentage: 0 })));
  };

  const addMonth = () => {
    if (evolution.length >= MAX_MONTHS) return;
    setEvolution(prev => [...prev, { month_index: prev.length, percentage: 0 }]);
  };

  const removeLastMonth = () => {
    if (evolution.length <= 1) return;
    setEvolution(prev => prev.slice(0, -1));
  };

  const handleSaveEvolution = async () => {
    if (!selectedId) return;
    setIsSaving(true);
    try {
      await (supabase.from('evolucao_obra' as any).delete().eq('empreendimento_id', selectedId) as any);
      const toInsert = evolution.filter(e => e.percentage > 0).map(e => ({
        empreendimento_id: selectedId,
        month_index: e.month_index,
        percentage: e.percentage,
      }));
      if (toInsert.length > 0) {
        const { error } = await (supabase.from('evolucao_obra' as any).insert(toInsert) as any);
        if (error) throw error;
      }
      toast({ title: 'Evolução de obra salva com sucesso!' });
      await fetchEmpreendimentos();
    } catch (error: any) {
      toast({ title: 'Erro ao salvar', description: getUserFriendlyError(error), variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddEmpreendimento = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const { data, error } = await supabase.from('empreendimentos').insert({ name: newName, city: newCity || null, start_date: newStartDate || null } as any).select().single();
      if (error) throw error;
      toast({ title: 'Empreendimento cadastrado!' });
      setDialogOpen(false);
      setNewName(''); setNewCity(''); setNewMonths(24); setNewStartDate('2026-01-01');
      await fetchEmpreendimentos();
      if (data) fetchEvolution((data as any).id);
    } catch (error: any) {
      toast({ title: 'Erro', description: getUserFriendlyError(error), variant: 'destructive' });
    }
  };

  const handleDeleteEmpreendimento = async () => {
    if (!deleteTarget) return;
    try {
      await (supabase.from('evolucao_obra' as any).delete().eq('empreendimento_id', deleteTarget.id) as any);
      const { error } = await supabase.from('empreendimentos').delete().eq('id', deleteTarget.id);
      if (error) throw error;
      toast({ title: `"${deleteTarget.name}" excluído.` });
      if (selectedId === deleteTarget.id) { setSelectedId(null); setEvolution([]); }
      setDeleteTarget(null);
      await fetchEmpreendimentos();
    } catch (error: any) {
      toast({ title: 'Erro ao excluir', description: getUserFriendlyError(error), variant: 'destructive' });
    }
  };

  const selectedEmp = empreendimentos.find(e => e.id === selectedId);
  const maxPct = getMaxPct(evolution);
  const filledCount = evolution.filter(e => e.percentage > 0).length;
  const constructionMonths = getConstructionMonths(evolution);
  const progressStatus = getStatus(evolution);

  if (isLoading) return (
    <div className="flex justify-center py-12">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {empreendimentos.length} empreendimento(s) cadastrado(s)
          </p>
        </div>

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
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="Ex: Prime Caxias" />
              </div>
              <div className="space-y-2">
                <Label>Cidade</Label>
                <Input value={newCity} onChange={(e) => setNewCity(e.target.value)} placeholder="Ex: Duque de Caxias" />
              </div>
              <div className="space-y-2">
                <Label>Mês de Início da Obra</Label>
                <Input
                  type="month"
                  value={newStartDate ? newStartDate.slice(0, 7) : `${new Date().getFullYear()}-01`}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) {
                      setNewStartDate(`${val}-01`);
                    }
                  }}
                />
              </div>
              <div className="space-y-2">
                <Label>Meses de obra</Label>
                <Input type="number" value={newMonths} onChange={(e) => setNewMonths(parseInt(e.target.value) || 24)} />
              </div>
              <Button type="submit" className="w-full">Cadastrar</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Lista */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building className="h-5 w-5 text-primary" />
              Empreendimentos
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {empreendimentos.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground text-center">Nenhum empreendimento cadastrado</p>
            ) : (
              <div className="divide-y">
                {empreendimentos.map(emp => {
                  const evol = evolutionMap[emp.id] || [];
                  const status = getStatus(evol);
                  const maxP = getMaxPct(evol);
                  return (
                    <div
                      key={emp.id}
                      className={`flex items-center justify-between px-4 py-3 cursor-pointer transition-colors hover:bg-muted/50 ${
                        selectedId === emp.id ? 'bg-primary/10 border-l-2 border-primary' : ''
                      }`}
                      onClick={() => fetchEvolution(emp.id)}
                    >
                      <div className="flex items-center gap-3">
                        <Building className="h-4 w-4 text-muted-foreground" />
                        <div>
                          <p className="font-medium text-sm">{emp.name}</p>
                          <div className="flex items-center gap-2 mt-0.5">
                            {status === 'done' && <Badge variant="default" className="text-[10px] px-1.5 py-0">Completo</Badge>}
                            {status === 'partial' && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{maxP.toFixed(0)}%</Badge>}
                            {status === 'empty' && <Badge variant="outline" className="text-[10px] px-1.5 py-0">Vazio</Badge>}
                            <span className="text-[10px] text-muted-foreground">{evol.length || '—'} meses</span>
                          </div>
                        </div>
                      </div>
                      <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={(ev) => { ev.stopPropagation(); setDeleteTarget(emp); }}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Editor */}
        <Card className="lg:col-span-2">
          {!selectedId ? (
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <Building className="h-12 w-12 text-muted-foreground/40 mb-4" />
              <p className="text-muted-foreground">Selecione um empreendimento para editar o cronograma</p>
            </CardContent>
          ) : isLoadingEvolution ? (
            <CardContent className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </CardContent>
          ) : (
            <>
              {/* Editor header */}
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-lg">{selectedEmp?.name}</CardTitle>
                    <p className="text-xs text-muted-foreground mt-1">{evolution.length} meses no cronograma</p>
                    <div className="flex items-center gap-2 mt-2">
                      <Label className="text-xs text-muted-foreground whitespace-nowrap">Mês de início da obra:</Label>
                      <Input
                        type="month"
                        value={selectedEmp?.start_date ? selectedEmp.start_date.slice(0, 7) : `${new Date().getFullYear()}-01`}
                        onChange={async (e) => {
                          const val = e.target.value;
                          if (!val) return;
                          const startDate = `${val}-01`;
                          const newOffset = parseInt(val.split('-')[1]) - 1;
                          const oldOffset = getConstructionStartOffset(selectedEmp?.start_date || null);
                          setEvolution(prev => {
                            const values = prev.slice(oldOffset).map(entry => entry.percentage);
                            return prev.map((entry, i) => {
                              if (i < newOffset) return { ...entry, percentage: 0 };
                              const valueIdx = i - newOffset;
                              return { ...entry, percentage: valueIdx < values.length ? values[valueIdx] : 0 };
                            });
                          });
                          await supabase.from('empreendimentos').update({ start_date: startDate } as any).eq('id', selectedId!);
                          await fetchEmpreendimentos();
                        }}
                        className="h-7 w-36 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={handleLinear} className="gap-1">
                      <Zap className="h-3 w-3" />
                      Linear
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleClear} className="gap-1">
                      <X className="h-3 w-3" />
                      Limpar
                    </Button>
                    <Button onClick={handleSaveEvolution} disabled={isSaving} className="gap-2" size="sm">
                      {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                      Salvar
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Progress bar */}
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground">Evolução cadastrada</span>
                    <span className="font-medium">{maxPct.toFixed(1)}%</span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(maxPct, 100)}%` }}
                    />
                  </div>
                  <div className="flex gap-4 text-[11px] text-muted-foreground">
                    <span>Meses preenchidos: {filledCount}</span>
                    <span>Meses de obra: {constructionMonths}</span>
                    <span>
                      Status:{' '}
                      <span className="font-medium">
                        {progressStatus === 'done' ? '✅ Completo' : progressStatus === 'partial' ? '⚠️ Incompleto' : '⬜ Vazio'}
                      </span>
                    </span>
                  </div>
                </div>

                {/* Toolbar */}
                <div className="flex flex-wrap items-center gap-2 text-xs bg-muted/50 rounded-lg p-2">
                  <span className="text-muted-foreground">A partir do mês</span>
                  <Input type="number" value={fillStartMonth} min={1} max={evolution.length} onChange={(e) => setFillStartMonth(parseInt(e.target.value) || 1)} className="h-7 w-14 text-xs text-center px-1" />
                  <span className="text-muted-foreground">preencher de</span>
                  <Input type="number" value={fillFrom} onChange={(e) => setFillFrom(parseFloat(e.target.value) || 0)} className="h-7 w-14 text-xs text-center px-1" />
                  <span className="text-muted-foreground">até</span>
                  <Input type="number" value={fillTo} onChange={(e) => setFillTo(parseFloat(e.target.value) || 100)} className="h-7 w-14 text-xs text-center px-1" />
                  <span className="text-muted-foreground">em</span>
                  <Input type="number" value={fillOver} onChange={(e) => setFillOver(parseInt(e.target.value) || evolution.length)} className="h-7 w-14 text-xs text-center px-1" />
                  <span className="text-muted-foreground">meses</span>
                  <Button variant="secondary" size="sm" className="h-7 text-xs" onClick={handleFillRange}>Aplicar</Button>
                  <div className="flex gap-1 ml-auto">
                    <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={addMonth} disabled={evolution.length >= MAX_MONTHS}>
                      <Plus className="h-3 w-3" />
                      Adicionar mês
                    </Button>
                    {evolution.length > 1 && (
                      <Button variant="outline" size="sm" className="h-7 text-xs gap-1 text-destructive hover:text-destructive" onClick={removeLastMonth}>
                        <X className="h-3 w-3" />
                        Remover último
                      </Button>
                    )}
                  </div>
                </div>

                {/* Grid de meses */}
                <ScrollArea className="h-[400px]">
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {evolution.map(entry => {
                      const constructionOffset = getConstructionStartOffset(selectedEmp?.start_date || null);
                      const isBeforeConstruction = entry.month_index < constructionOffset;
                      return (
                        <div
                          key={entry.month_index}
                          className={`rounded-lg border p-2 text-center transition-colors ${
                            isBeforeConstruction
                              ? 'border-border bg-muted/10 opacity-50'
                              : entry.percentage >= 100
                              ? 'border-green-200 bg-green-50'
                              : 'border-border bg-muted/30'
                          } focus-within:border-primary`}
                        >
                          <p className={`text-[10px] font-medium mb-1 ${
                            isBeforeConstruction
                              ? 'text-muted-foreground/50'
                              : entry.percentage >= 100
                              ? 'text-green-600'
                              : 'text-muted-foreground'
                          }`}>
                            {formatMonthLabel(entry.month_index, selectedEmp?.start_date || null)}
                          </p>
                          <input
                            type="number"
                            min="0"
                            max="200"
                            step="0.1"
                            value={entry.percentage}
                            onChange={(e) => updateEvolution(entry.month_index, parseFloat(e.target.value) || 0)}
                            disabled={isBeforeConstruction}
                            className={`w-full border-none bg-transparent text-sm font-semibold text-center outline-none ${
                              isBeforeConstruction
                                ? 'text-muted-foreground/40'
                                : entry.percentage >= 100
                                ? 'text-green-700'
                                : 'text-foreground'
                            }`}
                          />
                          <p className="text-[10px] text-muted-foreground">%</p>
                        </div>
                      );
                    })}
                  </div>
                </ScrollArea>
              </CardContent>
            </>
          )}
        </Card>
      </div>

      {/* Delete dialog */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir Empreendimento</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir <strong>"{deleteTarget?.name}"</strong>?
              <br /><br />
              Esta ação é irreversível. O cronograma de evolução será apagado.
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
