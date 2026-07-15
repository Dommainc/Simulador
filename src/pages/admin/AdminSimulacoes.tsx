import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Loader2, Search, FileDown, BarChart3, TrendingUp, Users, Building } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { generatePaymentFlowPdf } from '@/lib/pdfGenerator';
import { calculateTotalFamilyIncome } from '@/lib/calculations';
import { useToast } from '@/hooks/use-toast';

interface SimulacaoRow {
  id: string;
  created_at: string;
  user_id: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  dados_completos: any;
  corretor_nome?: string;
}

export default function AdminSimulacoes() {
  const { toast } = useToast();
  const [simulacoes, setSimulacoes] = useState<SimulacaoRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterCliente, setFilterCliente] = useState('');
  const [filterEmpreendimento, setFilterEmpreendimento] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  useEffect(() => {
    fetchSimulacoes();
  }, []);

  async function fetchSimulacoes() {
    try {
      const { data: sims } = await supabase
        .from('simulacoes')
        .select('id, created_at, user_id, cliente_nome, empreendimento, valor_venda, pro_soluto_final, dados_completos')
        .order('created_at', { ascending: false });

      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, full_name');

      const profileMap = new Map(
        (profiles || []).map((p) => [p.user_id, p.full_name])
      );

      setSimulacoes(
        (sims || []).map((s) => ({
          ...s,
          corretor_nome: profileMap.get(s.user_id) || 'Desconhecido',
        }))
      );
    } catch (error) {
      if (import.meta.env.DEV) console.error('Error fetching simulacoes:', error);
    } finally {
      setIsLoading(false);
    }
  }

  const filtered = useMemo(() => {
    return simulacoes.filter((s) => {
      const matchCliente =
        !filterCliente ||
        s.cliente_nome.toLowerCase().includes(filterCliente.toLowerCase()) ||
        (s.corretor_nome || '').toLowerCase().includes(filterCliente.toLowerCase());
      const matchEmp =
        !filterEmpreendimento ||
        (s.empreendimento || '').toLowerCase().includes(filterEmpreendimento.toLowerCase());
      return matchCliente && matchEmp;
    });
  }, [simulacoes, filterCliente, filterEmpreendimento]);

  const totalValor = simulacoes.reduce((s, sim) => s + (sim.valor_venda || 0), 0);
  const corretoresUnicos = new Set(simulacoes.map((s) => s.user_id)).size;
  const empreendimentosUnicos = new Set(simulacoes.map((s) => s.empreendimento).filter(Boolean)).size;

  const formatCurrency = (value: number | null) => {
    if (!value) return '—';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const handleDownloadPdf = async (s: SimulacaoRow) => {
    if (!s.dados_completos) {
      toast({ title: 'PDF indisponível', description: 'Esta simulação não possui dados completos.', variant: 'destructive' });
      return;
    }
    setDownloadingId(s.id);
    try {
      const d = s.dados_completos;
      generatePaymentFlowPdf({
        clients:              d.clients || [],
        property:             d.property || {},
        intermediary:         d.intermediary || {},
        summary:              d.summary || {},
        flow:                 d.flow || [],
        simulationDate:       d.simulation_params?.simulation_start_date || '',
        constructionMonths:   d.simulation_params?.construction_months || 24,
        entryTermMonths:      d.simulation_params?.entry_term_months || 60,
        monthlyIncomeCeiling: d.monthlyIncomeCeiling || 0,
        commitmentPercentage: d.commitmentPercentage || 30,
        totalFamilyIncome:    d.totalFamilyIncome || d.totalIncome || calculateTotalFamilyIncome(d.clients || []),
        hasResidualBalance:   d.hasResidualBalance || false,
        residualBalance:      d.residualBalance || 0,
        hasGuarantor:         d.simulation_params?.has_guarantor || false,
        guarantorName:        d.simulation_params?.guarantor_name || '',
        guarantorEmail:       d.simulation_params?.guarantor_email || '',
        modalidade:           d.simulation_params?.modalidade || '',
        simulationId:         s.id,
      });
    } catch {
      toast({ title: 'Erro ao gerar PDF', variant: 'destructive' });
    } finally {
      setDownloadingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total de simulações', value: simulacoes.length, icon: <BarChart3 className="h-4 w-4" />, color: 'text-primary bg-primary/10' },
          { label: 'Valor total simulado', value: formatCurrency(totalValor), icon: <TrendingUp className="h-4 w-4" />, color: 'text-emerald-600 bg-emerald-100' },
          { label: 'Corretores ativos', value: corretoresUnicos, icon: <Users className="h-4 w-4" />, color: 'text-blue-600 bg-blue-100' },
          { label: 'Empreendimentos', value: empreendimentosUnicos, icon: <Building className="h-4 w-4" />, color: 'text-amber-600 bg-amber-100' },
        ].map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={`flex h-9 w-9 items-center justify-center rounded-lg flex-shrink-0 ${s.color}`}>
                {s.icon}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground truncate">{s.label}</p>
                <p className="text-lg font-bold leading-tight truncate">{s.value}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filtros */}
      <div className="flex gap-3 flex-col sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Filtrar por cliente ou corretor..."
            value={filterCliente}
            onChange={(e) => setFilterCliente(e.target.value)}
            className="pl-10"
          />
        </div>
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Filtrar por empreendimento..."
            value={filterEmpreendimento}
            onChange={(e) => setFilterEmpreendimento(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {/* Contagem */}
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          {filtered.length === simulacoes.length
            ? `${simulacoes.length} simulação(ões)`
            : `${filtered.length} de ${simulacoes.length} simulação(ões)`}
        </p>
        {(filterCliente || filterEmpreendimento) && (
          <Button variant="ghost" size="sm" className="text-xs h-7 gap-1"
            onClick={() => { setFilterCliente(''); setFilterEmpreendimento(''); }}>
            Limpar filtros
          </Button>
        )}
      </div>

      {/* Tabela */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40">
                <TableHead className="font-semibold">Corretor</TableHead>
                <TableHead className="font-semibold">Cliente</TableHead>
                <TableHead className="font-semibold">Empreendimento</TableHead>
                <TableHead className="text-right font-semibold">Valor de Venda</TableHead>
                <TableHead className="text-right font-semibold">Pró-Soluto</TableHead>
                <TableHead className="font-semibold">Data</TableHead>
                <TableHead className="w-12"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                    <BarChart3 className="h-8 w-8 mx-auto mb-2 opacity-30" />
                    Nenhuma simulação encontrada
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s) => (
                  <TableRow key={s.id} className="hover:bg-muted/30">
                    <TableCell className="font-medium">{s.corretor_nome}</TableCell>
                    <TableCell>{s.cliente_nome}</TableCell>
                    <TableCell>
                      {s.empreendimento
                        ? <Badge variant="secondary" className="text-xs font-normal">{s.empreendimento}</Badge>
                        : <span className="text-muted-foreground text-sm">—</span>}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatCurrency(s.valor_venda)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-sm">
                      {formatCurrency(s.pro_soluto_final)}
                    </TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {format(new Date(s.created_at), 'dd/MM/yyyy', { locale: ptBR })}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        disabled={!s.dados_completos || downloadingId === s.id}
                        onClick={() => handleDownloadPdf(s)}
                        title={s.dados_completos ? 'Baixar PDF' : 'PDF indisponível'}
                      >
                        {downloadingId === s.id
                          ? <Loader2 className="h-4 w-4 animate-spin" />
                          : <FileDown className={`h-4 w-4 ${s.dados_completos ? 'text-primary' : 'text-muted-foreground/40'}`} />
                        }
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
