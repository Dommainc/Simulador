import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { Loader2, PlusCircle, Save, Building, Trash2, Zap, X, Plus, TrendingUp } from 'lucide-react';
import { getUserFriendlyError } from '@/lib/errorHandler';
import { PixEmpreendimentoForm } from '@/components/admin/PixEmpreendimentoForm';
import { LimiteParcelasEntradaForm } from '@/components/admin/LimiteParcelasEntradaForm';
import { ReservaCvConfigForm } from '@/components/admin/ReservaCvConfigForm';

interface DbEmpreendimento {
  id: string;
  name: string;
  city: string | null;
  start_date: string | null;
  spe_nome: string | null;
  pix_cnpj: string | null;
  pix_banco: string | null;
  max_parcelas_entrada: number | null;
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
const MONTH_SHORT = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];

function formatMonthLabel(monthIndex: number, startDate: string | null): string {
  if (!startDate) return `Mês ${monthIndex + 1}`;
  const d = new Date(startDate + 'T12:00:00');
  const rawYear = d.getFullYear();
  const year = rawYear >= 2000 ? rawYear : new Date().getFullYear();
  const totalMonth = monthIndex;
  const displayYear = year + Math.floor(totalMonth / 12);
  const displayMonth = ((totalMonth % 12) + 12) % 12;
  return `${MONTH_NAMES[displayMonth]} ${displayYear}`;
}

function formatMonthShort(monthIndex: number, startDate: string | null): { short: string; year: number } {
  if (!startDate) return { short: `M${monthIndex + 1}`, year: 0 };
  const d = new Date(startDate + 'T12:00:00');
  const rawYear = d.getFullYear();
  const year = rawYear >= 2000 ? rawYear : new Date().getFullYear();
  const displayYear = year + Math.floor(monthIndex / 12);
  const displayMonth = ((monthIndex % 12) + 12) % 12;
  return { short: MONTH_SHORT[displayMonth], year: displayYear };
}

/** Group evolution entries by year */
function groupByYear(evolution: EvolutionEntry[], startDate: string | null) {
  const map = new Map<number, EvolutionEntry[]>();
  for (const e of evolution) {
    const { year } = formatMonthShort(e.month_index, startDate);
    if (!map.has(year)) map.set(year, []);
    map.get(year)!.push(e);
  }
  return Array.from(map.entries()).sort((a, b) => a[0] - b[0]);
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
      } else {
        setEvolution(Array.from({ length: 24 }, (_, i) => ({ month_index: i, percentage: 0 })));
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
  const yearGroups = groupByYear(evolution, selectedEmp?.start_date || null);

  if (isLoading) return (
    <div className="flex justify-center py-12">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Page header */}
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
                <Input value={newName} onChange={(e) => setNewName(e.target.value)} required placeholder="Ex: Prime Caxias" />
              </div>
              <div className="space-y-2">
                <Label>Cidade</Label>
                <Input value={newCity} onChange={(e) => setNewCity(e.target.value)} placeholder="Ex: Duque de Caxias" />
              </div>
              <div className="space-y-2">
                <Label>Mês de Início da Obra</Label>
                <div className="flex gap-2">
                  <Select
                    value={newStartDate ? String(parseInt(newStartDate.slice(5, 7))) : '1'}
                    onValueChange={(mes) => {
                      const ano = newStartDate ? newStartDate.slice(0, 4) : String(new Date().getFullYear());
                      setNewStartDate(`${ano}-${mes.padStart(2, '0')}-01`);
                    }}
                  >
                    <SelectTrigger className="flex-1">
                      <SelectValue placeholder="Mês" />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_NAMES.map((m, i) => (
                        <SelectItem key={i + 1} value={String(i + 1)}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={newStartDate ? newStartDate.slice(0, 4) : String(new Date().getFullYear())}
                    onValueChange={(ano) => {
                      const mes = newStartDate ? newStartDate.slice(5, 7) : '01';
                      setNewStartDate(`${ano}-${mes}-01`);
                    }}
                  >
                    <SelectTrigger className="w-24">
                      <SelectValue placeholder="Ano" />
                    </SelectTrigger>
                    <SelectContent>
                      {Array.from({ length: new Date().getFullYear() - 2020 + 11 }, (_, i) => 2020 + i).map(y => (
                        <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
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
          <div className="px-4 py-3 border-b flex items-center gap-2">
            <Building className="h-4 w-4 text-primary" />
            <span className="font-semibold text-sm">Empreendimentos</span>
            <Badge variant="secondary" className="ml-auto text-xs">{empreendimentos.length}</Badge>
          </div>
          <div className="divide-y">
            {empreendimentos.length === 0 ? (
              <p className="p-6 text-sm text-muted-foreground text-center">Nenhum empreendimento cadastrado</p>
            ) : (
              empreendimentos.map(emp => {
                const evol = evolutionMap[emp.id] || [];
                const status = getStatus(evol);
                const maxP = getMaxPct(evol);
                const isSelected = selectedId === emp.id;
                return (
                  <div
                    key={emp.id}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-primary/5 border-l-2 border-primary' : 'hover:bg-muted/40'}`}
                    onClick={() => fetchEvolution(emp.id)}
                  >
                    <div className="flex items-center justify-between px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`flex-shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-xs ${status === 'done' ? 'bg-emerald-100 text-emerald-700' : status === 'partial' ? 'bg-amber-100 text-amber-700' : 'bg-muted text-muted-foreground'}`}>
                          <Building className="h-3.5 w-3.5" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-sm truncate">{emp.name}</p>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            {status === 'done' && <Badge className="text-[10px] px-1.5 py-0 bg-emerald-100 text-emerald-700 border-0">Completo</Badge>}
                            {status === 'partial' && <Badge variant="secondary" className="text-[10px] px-1.5 py-0">{maxP.toFixed(0)}%</Badge>}
                            {status === 'empty' && <Badge variant="outline" className="text-[10px] px-1.5 py-0">Vazio</Badge>}
                            <span className="text-[10px] text-muted-foreground">{evol.length || '—'} meses</span>
                          </div>
                        </div>
                      </div>
                      <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive flex-shrink-0 h-7 w-7 p-0"
                        onClick={(ev) => { ev.stopPropagation(); setDeleteTarget(emp); }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    {/* Mini curva no item selecionado */}
                    {isSelected && evol.length > 0 && (
                      <div className="px-4 pb-3">
                        <div className="flex items-flex-end gap-0.5 h-7 bg-primary/5 rounded-md px-2 py-1 overflow-hidden">
                          {evol.map((e, i) => (
                            <div
                              key={i}
                              className={`flex-1 rounded-sm min-w-0 ${e.percentage >= 100 ? 'bg-emerald-500' : 'bg-primary/60'}`}
                              style={{ height: `${Math.min((e.percentage / Math.max(maxP, 1)) * 100, 100)}%` }}
                            />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Editor */}
        <Card className="lg:col-span-2 overflow-hidden">
          {!selectedId ? (
            <CardContent className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-14 h-14 rounded-2xl bg-muted flex items-center justify-center mb-4">
                <Building className="h-7 w-7 text-muted-foreground/40" />
              </div>
              <p className="font-medium text-muted-foreground">Selecione um empreendimento</p>
              <p className="text-sm text-muted-foreground/60 mt-1">para editar o cronograma de obra</p>
            </CardContent>
          ) : isLoadingEvolution ? (
            <CardContent className="flex justify-center py-20">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </CardContent>
          ) : (
            <>
              {/* Header com gradiente */}
              <div className="bg-gradient-to-r from-[#1e3a5f] to-[#2563eb] p-5 text-white">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold leading-tight">{selectedEmp?.name}</h2>
                    <p className="text-sm text-white/60 mt-0.5">{evolution.length} meses no cronograma</p>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <Button variant="outline" size="sm" onClick={handleLinear}
                      className="bg-white/10 border-white/30 text-white hover:bg-white/20 hover:text-white h-8 gap-1.5">
                      <Zap className="h-3 w-3" /> Linear
                    </Button>
                    <Button variant="outline" size="sm" onClick={handleClear}
                      className="bg-white/10 border-white/30 text-white hover:bg-white/20 hover:text-white h-8 gap-1.5">
                      <X className="h-3 w-3" /> Limpar
                    </Button>
                    <Button onClick={handleSaveEvolution} disabled={isSaving} size="sm"
                      className="bg-white text-[#1e3a5f] hover:bg-white/90 h-8 gap-1.5 font-semibold">
                      {isSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3" />}
                      Salvar
                    </Button>
                  </div>
                </div>

                {/* Stats + início da obra */}
                <div className="flex items-center gap-6 mt-4 flex-wrap">
                  <div>
                    <div className="text-lg font-bold">{evolution.length}</div>
                    <div className="text-[10px] text-white/60 uppercase tracking-wide">Meses</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold">{filledCount}</div>
                    <div className="text-[10px] text-white/60 uppercase tracking-wide">Preenchidos</div>
                  </div>
                  <div>
                    <div className={`text-lg font-bold ${maxPct >= 100 ? 'text-emerald-300' : 'text-amber-300'}`}>{maxPct.toFixed(1)}%</div>
                    <div className="text-[10px] text-white/60 uppercase tracking-wide">Pico</div>
                  </div>
                  <div>
                    <div className="text-sm font-semibold">
                      {progressStatus === 'done'
                        ? <span className="text-emerald-300">✅ Completo</span>
                        : progressStatus === 'partial'
                        ? <span className="text-amber-300">⚠️ Incompleto</span>
                        : <span className="text-white/60">⬜ Vazio</span>}
                    </div>
                    <div className="text-[10px] text-white/60 uppercase tracking-wide">Status</div>
                  </div>
                  {(() => {
                    const curYear = new Date().getFullYear();
                    const rawYear = selectedEmp?.start_date ? parseInt(selectedEmp.start_date.slice(0, 4)) : curYear;
                    const safeYear = rawYear >= 2000 ? rawYear : curYear;
                    const rawMonth = selectedEmp?.start_date ? parseInt(selectedEmp.start_date.slice(5, 7)) : 1;
                    const safeMonth = rawMonth >= 1 && rawMonth <= 12 ? rawMonth : 1;
                    const yearStr = String(safeYear);
                    const monthStr = String(safeMonth);
                    const years = Array.from({ length: curYear - 2020 + 11 }, (_, i) => 2020 + i);

                    const handleChange = async (newMes: string, newAno: string) => {
                      const startDate = `${newAno}-${newMes.padStart(2, '0')}-01`;
                      const offset = parseInt(newMes) - 1;
                      setEvolution(prev => {
                        const firstNonZero = prev.findIndex(e => e.percentage > 0);
                        const dataStart = firstNonZero >= 0 ? firstNonZero : 0;
                        const values = prev.slice(dataStart).map(entry => entry.percentage);
                        return prev.map((entry, i) => {
                          if (i < offset) return { ...entry, percentage: 0 };
                          const vi = i - offset;
                          return { ...entry, percentage: vi < values.length ? values[vi] : 0 };
                        });
                      });
                      await supabase.from('empreendimentos').update({ start_date: startDate } as any).eq('id', selectedId!);
                      await fetchEmpreendimentos();
                    };

                    return (
                      <div className="ml-auto flex items-center gap-2">
                        <span className="text-xs text-white/70">Início:</span>
                        <Select value={monthStr} onValueChange={(m) => handleChange(m, yearStr)}>
                          <SelectTrigger className="h-7 w-28 text-xs bg-white/15 border-white/25 text-white hover:bg-white/20 focus:ring-white/30 [&>span]:text-white [&_svg]:text-white/70">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {MONTH_NAMES.map((m, i) => (
                              <SelectItem key={i + 1} value={String(i + 1)} className="text-xs">{m}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select value={yearStr} onValueChange={(a) => handleChange(monthStr, a)}>
                          <SelectTrigger className="h-7 w-20 text-xs bg-white/15 border-white/25 text-white hover:bg-white/20 focus:ring-white/30 [&>span]:text-white [&_svg]:text-white/70">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {years.map(y => (
                              <SelectItem key={y} value={String(y)} className="text-xs">{y}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {selectedEmp && (
                <PixEmpreendimentoForm empreendimento={selectedEmp} onSalvo={fetchEmpreendimentos} />
              )}
              {selectedEmp && (
                <LimiteParcelasEntradaForm empreendimento={selectedEmp} onSalvo={fetchEmpreendimentos} />
              )}
              {selectedEmp && <ReservaCvConfigForm empreendimentoId={selectedEmp.id} />}

              {/* Toolbar */}
              <div className="flex justify-end gap-2 px-4 py-2 border-b bg-muted/30">
                <Button variant="outline" size="sm" className="h-7 text-xs gap-1" onClick={addMonth} disabled={evolution.length >= MAX_MONTHS}>
                  <Plus className="h-3 w-3" /> Adicionar mês
                </Button>
                {evolution.length > 1 && (
                  <Button variant="outline" size="sm" className="h-7 text-xs gap-1 text-destructive hover:text-destructive" onClick={removeLastMonth}>
                    <X className="h-3 w-3" /> Remover último
                  </Button>
                )}
              </div>

              {/* Grid de meses agrupados por ano */}
              <ScrollArea className="h-[400px]">
                <div className="p-4 space-y-5">
                  {yearGroups.map(([year, entries]) => (
                    <div key={year}>
                      {/* Separador de ano */}
                      <div className="flex items-center gap-3 mb-3">
                        <span className="text-xs font-bold uppercase tracking-widest text-muted-foreground">{year}</span>
                        <div className="flex-1 h-px bg-border" />
                        <span className="text-[10px] text-muted-foreground">
                          {formatMonthShort(entries[0].month_index, selectedEmp?.start_date || null).short} →{' '}
                          {formatMonthShort(entries[entries.length - 1].month_index, selectedEmp?.start_date || null).short}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                        {entries.map(entry => {
                          const isComplete = entry.percentage >= 100;
                          const isHigh = entry.percentage >= 80 && entry.percentage < 100;
                          return (
                            <div
                              key={entry.month_index}
                              className={`rounded-lg border p-2.5 text-center transition-all focus-within:ring-2 focus-within:ring-primary/30 ${
                                isComplete
                                  ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30'
                                  : isHigh
                                  ? 'border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/30'
                                  : 'border-border bg-muted/20 hover:border-muted-foreground/30'
                              }`}
                            >
                              <p className={`text-[9px] font-semibold uppercase tracking-wider mb-1.5 ${
                                isComplete ? 'text-emerald-600' : isHigh ? 'text-blue-600' : 'text-muted-foreground'
                              }`}>
                                {formatMonthShort(entry.month_index, selectedEmp?.start_date || null).short}
                              </p>
                              <input
                                type="number"
                                min="0"
                                max="200"
                                step="0.1"
                                value={entry.percentage}
                                onChange={(e) => updateEvolution(entry.month_index, parseFloat(e.target.value) || 0)}
                                className={`w-full border-none bg-transparent text-sm font-bold text-center outline-none ${
                                  isComplete ? 'text-emerald-700' : isHigh ? 'text-blue-700' : 'text-foreground'
                                }`}
                              />
                              <p className="text-[9px] text-muted-foreground">%</p>
                              {/* Mini barra */}
                              <div className="h-1 rounded-full bg-muted mt-1.5 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${isComplete ? 'bg-emerald-500' : isHigh ? 'bg-blue-500' : 'bg-primary/50'}`}
                                  style={{ width: `${Math.min(entry.percentage, 100)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>

              {/* Footer */}
              <div className="px-4 py-2.5 border-t bg-muted/20 flex items-center justify-between text-xs text-muted-foreground">
                <span>{filledCount} meses preenchidos · Meses de obra: {constructionMonths}</span>
                <div className="flex items-center gap-1">
                  <TrendingUp className="h-3 w-3" />
                  <span>Pico: {maxPct.toFixed(1)}%</span>
                </div>
              </div>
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
