import { useState, useEffect, useMemo } from 'react';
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
import { SelectComBusca } from '@/components/ui/select-com-busca';
import { intermediadoresPorPerfil } from '@/lib/intermediadoresPorPerfil';
import { canalDaImobiliaria } from '@/lib/canalImobiliaria';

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

/** Valor da lista de imobiliárias para "a imobiliária não está na lista": volta ao texto livre. */
const OUTRA_IMOB = '__outra_imobiliaria__';

/** Todos os corretores ativos (com vínculo no CV e sem bloqueio), para quem vê todas as simulações. */
async function buscarTodosCorretores(): Promise<CorretorDoTime[]> {
  // A função do banco lista todos sem abrir a tabela de perfis; sem ela (migração
  // ainda não aplicada), cai na leitura direta, que mostra o que o perfil deixar ver.
  const rpc = await supabase.rpc('listar_corretores' as any);
  if (!rpc.error && Array.isArray(rpc.data)) {
    return (rpc.data as CorretorDoTime[]).filter((c) => c.user_id && c.full_name);
  }
  const { data } = await supabase
    .from('profiles')
    .select('user_id, full_name, is_blocked, cvcrm_corretor_id')
    .not('cvcrm_corretor_id', 'is', null)
    .order('full_name');
  return (data ?? [])
    .filter((p) => !p.is_blocked && p.user_id && p.full_name)
    .map((p) => ({ user_id: p.user_id, full_name: p.full_name as string }));
}

export function IntermediariesStep() {
  const { state, dispatch } = useProposal();
  const { intermediary } = state.proposal;
  const { isLocked } = useCVCRMLock();
  const { user, profile, can } = useAuth();
  const [ccaCompanies, setCcaCompanies] = useState<CCACompany[]>([]);
  const [corretoresDoTime, setCorretoresDoTime] = useState<CorretorDoTime[]>([]);
  const [digitandoOutro, setDigitandoOutro] = useState(false);
  // Gerentes da base para o campo Gerente. Vazio se a função não existir (migração não aplicada).
  const [gerentes, setGerentes] = useState<string[]>([]);
  const escopo = escopoDeSimulacoes(can);
  // O campo do próprio papel vem com o nome de quem usa e fica travado (corretor e gerente).
  const trava = useMemo(
    () => intermediadoresPorPerfil({
      escopo,
      eu: user && profile ? { id: user.id, nome: profile.full_name } : null,
      intermediario: intermediary,
      travadoPeloCv: { corretor: isLocked('intermediary.corretor_name'), gerente: isLocked('intermediary.manager_name') },
    }),
    [escopo, user, profile, intermediary, isLocked],
  );
  const gerenteTravadoPeloCv = isLocked('intermediary.manager_name');
  const gerenteTravado = gerenteTravadoPeloCv || trava.travarGerente;

  // O gerente escolhe o corretor do time; quem vê todas escolhe entre todos os corretores.
  // Só quando o pré-cadastro não definiu o corretor.
  const ehGerente = escopo === 'time';
  const veTodas = escopo === 'todas';
  const usaSelectDoTime =
    (ehGerente || veTodas) && !isLocked('intermediary.corretor_name') && corretoresDoTime.length > 0;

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
    if (Object.keys(trava.mudancas).length === 0) return;
    dispatch({ type: 'UPDATE_INTERMEDIARY', payload: { ...intermediary, ...trava.mudancas } });
  }, [trava, intermediary, dispatch]);

  useEffect(() => {
    if (!(ehGerente || veTodas) || !user) return;
    let ativo = true;
    (veTodas ? buscarTodosCorretores() : buscarCorretoresDoTime(user.id)).then((lista) => { if (ativo) setCorretoresDoTime(lista); });
    return () => { ativo = false; };
  }, [ehGerente, veTodas, user]);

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

  // Imobiliária pelo CV: corretor da HOUSE (MAD) tem o campo preenchido e travado;
  // os demais (IMOB) escolhem numa lista com busca. Sem a migração aplicada, as
  // funções do banco falham e o campo continua texto livre, como antes.
  const imobTravadaPeloCv = isLocked('intermediary.imobiliaria_name');
  const [imobDoCorretor, setImobDoCorretor] = useState<string | null>(null);
  const [imobiliariasCv, setImobiliariasCv] = useState<string[]>([]);
  const [imobOutra, setImobOutra] = useState(false);

  useEffect(() => {
    let ativo = true;
    supabase.rpc('listar_imobiliarias_cv' as any).then(({ data, error }) => {
      if (!ativo || error || !Array.isArray(data)) return;
      setImobiliariasCv((data as { nome: string }[]).map((r) => r.nome).filter(Boolean));
    });
    return () => { ativo = false; };
  }, []);

  const corretorVinculado = intermediary.corretor_user_id ?? null;
  useEffect(() => {
    setImobDoCorretor(null);
    if (!corretorVinculado) return;
    let ativo = true;
    supabase.rpc('imobiliaria_do_corretor' as any, { p_user_id: corretorVinculado } as any).then(({ data, error }) => {
      if (ativo && !error && typeof data === 'string') setImobDoCorretor(data.trim() || null);
    });
    return () => { ativo = false; };
  }, [corretorVinculado]);

  const canalImob = canalDaImobiliaria(imobDoCorretor);
  const imobHouse = !imobTravadaPeloCv && canalImob === 'house';

  useEffect(() => {
    if (imobTravadaPeloCv || !imobDoCorretor) return;
    const atual = (intermediary.imobiliaria_name || '').trim();
    // HOUSE: sempre a imobiliária do corretor. IMOB: sugere a dele só com o campo vazio.
    if ((canalImob === 'house' && atual !== imobDoCorretor) || (canalImob === 'imob' && !atual)) {
      dispatch({ type: 'UPDATE_INTERMEDIARY', payload: { ...intermediary, imobiliaria_name: imobDoCorretor } });
    }
  }, [imobTravadaPeloCv, imobDoCorretor, canalImob, intermediary, dispatch]);

  const opcoesImob = useMemo(() => {
    const atual = (intermediary.imobiliaria_name || '').trim();
    const nomes = new Set(imobiliariasCv);
    if (imobDoCorretor) nomes.add(imobDoCorretor);
    const lista = [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    return { lista, atualNaLista: !!atual && nomes.has(atual) };
  }, [imobiliariasCv, imobDoCorretor, intermediary.imobiliaria_name]);
  const usaListaImob = !imobTravadaPeloCv && !imobHouse && opcoesImob.lista.length > 0;
  const valorImob = opcoesImob.atualNaLista && !imobOutra
    ? (intermediary.imobiliaria_name || '').trim()
    : (imobOutra || (intermediary.imobiliaria_name || '').trim()) ? OUTRA_IMOB : '';

  const escolherImobiliaria = (valor: string) => {
    if (valor === OUTRA_IMOB) {
      setImobOutra(true);
      dispatch({ type: 'UPDATE_INTERMEDIARY', payload: { ...intermediary, imobiliaria_name: opcoesImob.atualNaLista ? '' : intermediary.imobiliaria_name } });
      return;
    }
    setImobOutra(false);
    dispatch({ type: 'UPDATE_INTERMEDIARY', payload: { ...intermediary, imobiliaria_name: valor } });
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
              {imobHouse ? (
                <LockedInput
                  locked
                  fieldLabel="Nome da Imobiliária"
                  motivo={{ bloqueio: 'preenchido com a imobiliária do corretor no CV', dica: 'Corretor da HOUSE (MAD)' }}
                  id="imobiliaria"
                  value={intermediary.imobiliaria_name || ''}
                  readOnly
                />
              ) : usaListaImob ? (
                <>
                  <SelectComBusca
                    id="imobiliaria"
                    aria-label="Nome da Imobiliária"
                    opcoes={[
                      ...opcoesImob.lista.map((n) => ({ valor: n, rotulo: n })),
                      { valor: OUTRA_IMOB, rotulo: 'Outra imobiliária (digitar o nome)' },
                    ]}
                    valor={valorImob}
                    onChange={escolherImobiliaria}
                    placeholder="Selecione a imobiliária"
                    textoBusca="Buscar imobiliária..."
                    textoVazio="Nenhuma imobiliária com esse nome."
                  />
                  {valorImob === OUTRA_IMOB && (
                    <Input
                      value={intermediary.imobiliaria_name || ''}
                      onChange={(e) => updateField('imobiliaria_name', e.target.value)}
                      placeholder="Nome da imobiliária"
                      aria-label="Nome da imobiliária"
                    />
                  )}
                </>
              ) : (
                <LockedInput
                  locked={imobTravadaPeloCv}
                  fieldLabel="Nome da Imobiliária"
                  id="imobiliaria"
                  value={intermediary.imobiliaria_name || ''}
                  onChange={(e) => updateField('imobiliaria_name', e.target.value)}
                  placeholder="Nome da imobiliária"
                />
              )}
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
              {trava.travarCorretor ? (
                <LockedInput
                  locked
                  fieldLabel="Nome do Corretor"
                  motivo={{ bloqueio: 'preenchido com o seu nome', dica: 'Você é o corretor desta simulação' }}
                  id="corretor"
                  value={intermediary.corretor_name || ''}
                  readOnly
                />
              ) : usaSelectDoTime && veTodas ? (
                <>
                  <SelectComBusca
                    id="corretor"
                    aria-label="Nome do Corretor"
                    opcoes={[
                      ...corretoresDoTime.map((c) => ({ valor: c.user_id, rotulo: c.full_name })),
                      { valor: OUTRO, rotulo: 'Outro corretor (digitar o nome)' },
                    ]}
                    valor={valorSelect}
                    onChange={escolherCorretor}
                    placeholder="Selecione o corretor"
                    textoBusca="Buscar corretor..."
                    textoVazio="Nenhum corretor com esse nome."
                  />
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
              ) : usaSelectDoTime ? (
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
                  motivo={
                    gerenteTravadoPeloCv
                      ? { bloqueio: 'preenchido com o gerente do seu time', dica: 'Preenchido pelo seu time' }
                      : { bloqueio: 'preenchido com o seu nome', dica: 'Você é o gerente desta simulação' }
                  }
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
