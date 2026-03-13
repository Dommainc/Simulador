import { useState, useEffect, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Loader2, Search } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';

interface SimulacaoRow {
  id: string;
  created_at: string;
  user_id: string;
  cliente_nome: string;
  empreendimento: string | null;
  valor_venda: number | null;
  pro_soluto_final: number | null;
  corretor_nome?: string;
}

export default function AdminSimulacoes() {
  const [simulacoes, setSimulacoes] = useState<SimulacaoRow[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filterCliente, setFilterCliente] = useState('');
  const [filterEmpreendimento, setFilterEmpreendimento] = useState('');

  useEffect(() => {
    fetchSimulacoes();
  }, []);

  async function fetchSimulacoes() {
    try {
      const { data: sims } = await supabase
        .from('simulacoes')
        .select('*')
        .order('created_at', { ascending: false });

      const { data: profiles } = await supabase
        .from('profiles')
        .select('user_id, full_name');

      const profileMap = new Map(
        (profiles || []).map((p) => [p.user_id, p.full_name])
      );

      const merged: SimulacaoRow[] = (sims || []).map((s) => ({
        ...s,
        corretor_nome: profileMap.get(s.user_id) || 'Desconhecido',
      }));

      setSimulacoes(merged);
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

  const formatCurrency = (value: number | null) => {
    if (!value) return '-';
    return new Intl.NumberFormat('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    }).format(value);
  };

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-4 flex-col sm:flex-row">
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

      <p className="text-sm text-muted-foreground">
        {filtered.length} de {simulacoes.length} simulação(ões)
      </p>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Corretor</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Empreendimento</TableHead>
                <TableHead className="text-right">Valor de Venda</TableHead>
                <TableHead className="text-right">Pró-Soluto</TableHead>
                <TableHead>Data</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    Nenhuma simulação encontrada
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-medium">{s.corretor_nome}</TableCell>
                    <TableCell>{s.cliente_nome}</TableCell>
                    <TableCell>{s.empreendimento || '-'}</TableCell>
                    <TableCell className="text-right font-mono">
                      {formatCurrency(s.valor_venda)}
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {formatCurrency(s.pro_soluto_final)}
                    </TableCell>
                    <TableCell className="text-sm">
                      {format(new Date(s.created_at), 'dd/MM/yyyy', { locale: ptBR })}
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
