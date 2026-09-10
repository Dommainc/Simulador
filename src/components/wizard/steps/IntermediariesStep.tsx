import { useState, useEffect } from 'react';
import { useProposal } from '@/contexts/ProposalContext';
import { useCVCRMLock } from '@/contexts/CVCRMLockContext';
import { supabase } from '@/integrations/supabase/client';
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

export function IntermediariesStep() {
  const { state, dispatch } = useProposal();
  const { intermediary } = state.proposal;
  const { isLocked } = useCVCRMLock();
  const [ccaCompanies, setCcaCompanies] = useState<CCACompany[]>([]);

  useEffect(() => {
    supabase.from('cca_companies').select('id, name').order('name').then(({ data }) => {
      setCcaCompanies(data || []);
    });
  }, []);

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
              <LockedInput
                locked={isLocked('intermediary.corretor_name')}
                fieldLabel="Nome do Corretor"
                id="corretor"
                value={intermediary.corretor_name || ''}
                onChange={(e) => updateField('corretor_name', e.target.value)}
                placeholder="Nome do corretor responsável"
              />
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
              <LockedInput
                locked={isLocked('intermediary.manager_name')}
                fieldLabel="Nome do Gerente"
                motivo={{ bloqueio: 'preenchido com o gerente do seu time', dica: 'Preenchido pelo seu time' }}
                id="manager"
                value={intermediary.manager_name || ''}
                onChange={(e) => updateField('manager_name', e.target.value.replace(/[0-9]/g, ''))}
                onKeyDown={(e) => { if (/^[0-9]$/.test(e.key)) e.preventDefault(); }}
                placeholder="Nome do gerente"
              />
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
