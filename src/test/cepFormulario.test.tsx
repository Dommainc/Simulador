import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// A tela importa o cliente do Supabase e o hook de empreendimentos; aqui só importa o CEP.
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: vi.fn(), functions: { invoke: vi.fn() }, auth: { getSession: vi.fn() } },
}));
vi.mock('@/hooks/useEmpreendimentoData', () => ({
  useEmpreendimentoData: () => ({ empreendimentos: [], isLoading: false }),
}));

import { ProposalProvider } from '@/contexts/ProposalContext';
import { CVCRMLockProvider } from '@/contexts/CVCRMLockContext';
import { ClientsStep } from '@/components/wizard/steps/ClientsStep';

const respostaCep = (corpo: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

const SE = { logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP' };

function abrirFormulario() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProposalProvider>
        <CVCRMLockProvider>
          <ClientsStep />
        </CVCRMLockProvider>
      </ProposalProvider>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: /Adicionar Cliente/i }));
}

const campo = (id: string) => document.getElementById(id) as HTMLInputElement;

describe('CEP preenche endereço e bairro no formulário de clientes', () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('ao completar o CEP, preenche endereço e bairro e mostra a cidade', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => respostaCep({ ...SE, cep: '01001-000' })));
    abrirFormulario();

    fireEvent.change(campo('cep-0'), { target: { value: '01001000' } });

    await waitFor(() => expect(campo('address-0').value).toBe('Praça da Sé'));
    expect(campo('bairro-0').value).toBe('Sé');
    expect(campo('cep-0').value).toBe('01001-000');
    expect(screen.getByText(/São Paulo - SP/)).toBeTruthy();
  });

  it('CEP incompleto não consulta nada', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    abrirFormulario();

    fireEvent.change(campo('cep-0'), { target: { value: '0100' } });
    await new Promise((r) => setTimeout(r, 30));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(campo('address-0').value).toBe('');
  });

  it('não sobrescreve o que a pessoa já digitou', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => respostaCep(SE)));
    abrirFormulario();

    fireEvent.change(campo('address-0'), { target: { value: 'Rua Digitada, 10' } });
    fireEvent.change(campo('cep-0'), { target: { value: '01001000' } });

    await waitFor(() => expect(campo('bairro-0').value).toBe('Sé'));
    expect(campo('address-0').value).toBe('Rua Digitada, 10');
  });

  it('CEP corrigido troca o endereço que a busca anterior colocou', async () => {
    const outro = { logradouro: 'Rua Augusta', bairro: 'Consolação', localidade: 'São Paulo', uf: 'SP' };
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => respostaCep(SE))
      .mockImplementationOnce(() => respostaCep(outro)));
    abrirFormulario();

    fireEvent.change(campo('cep-0'), { target: { value: '01001000' } });
    await waitFor(() => expect(campo('address-0').value).toBe('Praça da Sé'));

    fireEvent.change(campo('cep-0'), { target: { value: '01304000' } });
    await waitFor(() => expect(campo('address-0').value).toBe('Rua Augusta'));
    expect(campo('bairro-0').value).toBe('Consolação');
  });

  it('CEP inexistente avisa e deixa preencher à mão', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => respostaCep({ erro: true })));
    abrirFormulario();

    fireEvent.change(campo('cep-0'), { target: { value: '99999999' } });

    await waitFor(() => expect(screen.getByText(/CEP não encontrado/)).toBeTruthy());
    expect(campo('address-0').value).toBe('');
    fireEvent.change(campo('address-0'), { target: { value: 'Digitado à mão' } });
    expect(campo('address-0').value).toBe('Digitado à mão');
  });

  it('serviços fora do ar: avisa, sem travar o formulário', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.reject(new TypeError('Failed to fetch'))));
    abrirFormulario();

    fireEvent.change(campo('cep-0'), { target: { value: '01001000' } });

    await waitFor(() => expect(screen.getByText(/Não foi possível consultar o CEP/)).toBeTruthy());
    expect(campo('address-0').disabled).toBe(false);
  });

  it('resposta antiga não atropela um CEP mais novo (corrida)', async () => {
    let liberarPrimeira: (r: Response) => void = () => {};
    const primeira = new Promise<Response>((res) => { liberarPrimeira = res; });
    const outro = { logradouro: 'Rua Augusta', bairro: 'Consolação', localidade: 'São Paulo', uf: 'SP' };
    vi.stubGlobal('fetch', vi.fn()
      .mockImplementationOnce(() => primeira)
      .mockImplementationOnce(() => respostaCep(outro)));
    abrirFormulario();

    fireEvent.change(campo('cep-0'), { target: { value: '01001000' } }); // fica pendente
    fireEvent.change(campo('cep-0'), { target: { value: '01304000' } }); // chega primeiro
    await waitFor(() => expect(campo('address-0').value).toBe('Rua Augusta'));

    liberarPrimeira(new Response(JSON.stringify(SE), { status: 200 })); // a velha chega depois
    await new Promise((r) => setTimeout(r, 50));

    expect(campo('address-0').value).toBe('Rua Augusta');
    expect(campo('bairro-0').value).toBe('Consolação');
  });
});
