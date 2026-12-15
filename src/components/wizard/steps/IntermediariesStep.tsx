import { useState, useEffect } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { useCVCRMLock } from '@/contexts/CVCRMLockContext';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { escopoDeSimulacoes } from '@/lib/permissoes';
import { LockedInput } from '@/components/ui/locked-input';
import { Input } from '@/components/ui/input';
import { LockedSelect } from '@/components/ui/locked-select';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Building2, User, Users, Landmark } from 'lucide-react';

interface CCACompany {
  id: string;
  name: string;
}

interface CorretorDoTime {
  user_id: string;
  full_name: string;
}

/** Valor do select para "o corretor não está na lista": volta ao texto livre, sem vínculo. */
const OUTRO = '__outro__';

/**
 * Corretores do mesmo time do CVCRM (cvcrm_idtime) que o gerente, sem ele mesmo
 * e sem contas bloqueadas. É o mesmo vínculo que o banco confere ao gravar.
 */
async function buscarCorretoresDoTime(gerenteId: string): Promise<CorretorDoTime[]> {
  const { data: eu } = await supabase
    .from('profiles')
    .select('cvcrm_idtime')
    .eq('user_id', gerenteId)
    .maybeSingle();
  if (!eu?.cvcrm_idtime) return [];
  const { data } = await supabase
    .from('profiles')
    .select('user_id, full_name, is_blocked')
    .eq('cvcrm_idtime', eu.cvcrm_idtime)
    .neq('user_id', gerenteId)
    .order('full_name');
  return (data ?? [])
    .filter((p) => !p.is_blocked && p.user_id && p.full_name)
    .map((p) => ({ user_id: p.user_id, full_name: p.full_name as string }));
}

export function IntermediariesStep() {
  const { state, dispatch } = useProposal();
  const { intermediary } = state.proposal;
  const { isLocked } = useCVCRMLock();
  const { user, can } = useAuth();
  const [ccaCompanies, setCcaCompanies] = useState<CCACompany[]>([]);
  const [corretoresDoTime, setCorretoresDoTime] = useState<CorretorDoTime[]>([]);
  const [digitandoOutro, setDigitandoOutro] = useState(false);
  // Gerentes da base para o campo Gerente. Vazio se a função não existir (migração não aplicada).
  const [gerentes, setGerentes] = useState<string[]>([]);
  const gerenteTravado = isLocked('intermediary.manager_name');

  // Só o gerente (vê as do time, não todas) escolhe o corretor da lista, e só
  // quando o pré-cadastro não definiu o corretor.
  const ehGerente = escopoDeSimulacoes(can) === 'time';
  const usaSelectDoTime =
    ehGerente && !isLocked('intermediary.corretor_name') && corretoresDoTime.length > 0;

  useEffect(() => {
    supabase.from('cca_companies').select('id, name').order('name').then(({ data }) => {
      setCcaCompanies(data || []);
    });
  }, []);

  useEffect(() => {
    if (gerenteTravado) return;
    let ativo = true;
    supabase.rpc('listar_gerentes' as any).then(({ data, error }) => {
      if (!ativo || error || !Array.isArray(data)) return;
      setGerentes(data.map((g: { full_name: string }) => g.full_name));
    });
    return () => { ativo = false; };
  }, [gerenteTravado]);

  useEffect(() => {
    if (!ehGerente || !user) return;
    let ativo = true;
    buscarCorretoresDoTime(user.id).then((lista) => { if (ativo) setCorretoresDoTime(lista); });
    return () => { ativo = false; };
  }, [ehGerente, user]);

  const vinculadoNaLista = corretoresDoTime.some((c) => c.user_id === intermediary.corretor_user_id);
  // Simulação reaberta com nome digitado (sem vínculo) mostra "Outro" com o nome.
  const valorSelect = vinculadoNaLista
    ? intermediary.corretor_user_id!
    : digitandoOutro || intermediary.corretor_name
      ? OUTRO
      : '';

  const escolherCorretor = (valor: string) => {
    if (valor === OUTRO) {
      setDigitandoOutro(true);
      dispatch({
        type: 'UPDATE_INTERMEDIARY',
        payload: { ...intermediary, corretor_user_id: null, corretor_name: vinculadoNaLista ? '' : intermediary.corretor_name },
      });
      return;
    }
    const escolhido = corretoresDoTime.find((c) => c.user_id === valor);
    if (!escolhido) return;
    setDigitandoOutro(false);
    dispatch({
      type: 'UPDATE_INTERMEDIARY',
      payload: { ...intermediary, corretor_user_id: escolhido.user_id, corretor_name: escolhido.full_name },
    });
  };

  const updateField = (field: string, value: string) => {
    dispatch({
      type: 'UPDATE_INTERMEDIARY',
      payload: { ...intermediary, [field]: value },
    });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">Intermediadores</h2>
        <p className="text-muted-foreground mt-1">
          Informe os dados da imobiliária e dos profissionais envolvidos
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Imobiliária */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Building2 className="h-5 w-5 text-primary" />
              Imobiliária
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="imobiliaria">Nome da Imobiliária <span className="text-destructive">*</span></Label>
              <LockedInput
                locked={isLocked('intermediary.imobiliaria_name')}
                fieldLabel="Nome da Imobiliária"
                id="imobiliaria"
                value={intermediary.imobiliaria_name || ''}
                onChange={(e) => updateField('imobiliaria_name', e.target.value)}
                placeholder="Nome da imobiliária"
              />
            </div>
          </CardContent>
        </Card>

        {/* Corretor */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <User className="h-5 w-5 text-primary" />
              Corretor
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="corretor">Nome do Corretor <span className="text-destructive">*</span></Label>
              {usaSelectDoTime ? (
                <>
                  <Select value={valorSelect} onValueChange={escolherCorretor}>
                    <SelectTrigger id="corretor">
                      <SelectValue placeholder="Selecione o corretor do seu time" />
                    </SelectTrigger>
                    <SelectContent>
                      {corretoresDoTime.map((c) => (
                        <SelectItem key={c.user_id} value={c.user_id}>
                          {c.full_name}
                        </SelectItem>
                      ))}
                      <SelectItem value={OUTRO}>Outro corretor (digitar o nome)</SelectItem>
                    </SelectContent>
                  </Select>
                  {valorSelect === OUTRO && (
                    <Input
                      value={intermediary.corretor_name || ''}
                      onChange={(e) => updateField('corretor_name', e.target.value)}
                      placeholder="Nome do corretor responsável"
                      aria-label="Nome do corretor"
                    />
                  )}
                  <p className="text-xs text-muted-foreground">
                    O corretor escolhido da lista passa a ver esta simulação em Meus registros.
                  </p>
                </>
              ) : (
                <LockedInput
                  locked={isLocked('intermediary.corretor_name')}
                  fieldLabel="Nome do Corretor"
                  id="corretor"
                  value={intermediary.corretor_name || ''}
                  onChange={(e) => dispatch({
                    type: 'UPDATE_INTERMEDIARY',
                    // Texto livre não aponta para conta nenhuma: desfaz um vínculo anterior.
                    payload: { ...intermediary, corretor_name: e.target.value, corretor_user_id: null },
                  })}
                  placeholder="Nome do corretor responsável"
                />
              )}
            </div>
          </CardContent>
        </Card>

        {/* Coordenador */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" />
              Coordenador
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="coordinator">Nome do Coordenador</Label>
              <Input
                id="coordinator"
                value={intermediary.coordinator_name || ''}
                onChange={(e) => updateField('coordinator_name', e.target.value.replace(/[0-9]/g, ''))}
                onKeyDown={(e) => { if (/^[0-9]$/.test(e.key)) e.preventDefault(); }}
                placeholder="Nome do coordenador"
              />
            </div>
          </CardContent>
        </Card>

        {/* Gerente */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" />
              Gerente
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="manager">Nome do Gerente <span className="text-destructive">*</span></Label>
              {!gerenteTravado && gerentes.length > 0 ? (
                <Select value={intermediary.manager_name || ''} onValueChange={(v) => updateField('manager_name', v)}>
                  <SelectTrigger id="manager" aria-label="Nome do Gerente">
                    <SelectValue placeholder="Escolha o gerente" />
                  </SelectTrigger>
                  <SelectContent>
                    {/* Valor já gravado que não está na base (simulação antiga) continua visível. */}
                    {intermediary.manager_name && !gerentes.includes(intermediary.manager_name) && (
                      <SelectItem value={intermediary.manager_name}>{intermediary.manager_name}</SelectItem>
                    )}
                    {gerentes.map((nome) => (
                      <SelectItem key={nome} value={nome}>{nome}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <LockedInput
                  locked={gerenteTravado}
                  fieldLabel="Nome do Gerente"
                  motivo={{ bloqueio: 'preenchido com o gerente do seu time', dica: 'Preenchido pelo seu time' }}
                  id="manager"
                  value={intermediary.manager_name || ''}
                  onChange={(e) => updateField('manager_name', e.target.value.replace(/[0-9]/g, ''))}
                  onKeyDown={(e) => { if (/^[0-9]$/.test(e.key)) e.preventDefault(); }}
                  placeholder="Nome do gerente"
                />
              )}
            </div>
          </CardContent>
        </Card>

        {/* CCA Responsável */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Landmark className="h-5 w-5 text-primary" />
              CCA Responsável
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="cca">Empresa Correspondente (CCA) <span className="text-destructive">*</span></Label>
              <LockedSelect
                locked={isLocked('intermediary.cca_company_id')}
                fieldLabel="Empresa Correspondente (CCA)"
                displayValue={intermediary.cca_company_name}
              >
                <Select
                  value={intermediary.cca_company_id || ''}
                  onValueChange={(val) => {
                    const company = ccaCompanies.find(c => c.id === val);
                    dispatch({
                      type: 'UPDATE_INTERMEDIARY',
                      payload: { 
                        ...intermediary, 
                        cca_company_id: val,
                        cca_company_name: company?.name || '',
                      },
                    });
                  }}
                >
                  <SelectTrigger id="cca">
                    <SelectValue placeholder="Selecione a empresa CCA" />
                  </SelectTrigger>
                  <SelectContent>
                    {ccaCompanies.map((company) => (
                      <SelectItem key={company.id} value={company.id}>
                        {company.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </LockedSelect>
              {ccaCompanies.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Nenhuma empresa CCA cadastrada. Solicite ao administrador.
                </p>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
