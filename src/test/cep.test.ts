import { describe, it, expect, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buscarCep, cepCompleto, mesclarEndereco, somenteDigitos } from '@/lib/cep';

const resposta = (corpo: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } }));

const viaCep = {
  cep: '01001-000', logradouro: 'Praça da Sé', bairro: 'Sé', localidade: 'São Paulo', uf: 'SP',
};

afterEach(() => vi.unstubAllGlobals());

describe('somenteDigitos / cepCompleto', () => {
  it('extrai dígitos e só aceita 8', () => {
    expect(somenteDigitos('01001-000')).toBe('01001000');
    expect(somenteDigitos(null)).toBe('');
    expect(cepCompleto('01001-000')).toBe(true);
    expect(cepCompleto('01001-00')).toBe(false);
    expect(cepCompleto('')).toBe(false);
  });
});

describe('buscarCep', () => {
  it('devolve o endereço do ViaCEP', async () => {
    const fetchMock = vi.fn().mockImplementation(() => resposta(viaCep));
    vi.stubGlobal('fetch', fetchMock);
    expect(await buscarCep('01001-000')).toEqual({ logradouro: 'Praça da Sé', bairro: 'Sé', cidade: 'São Paulo', uf: 'SP' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('https://viacep.com.br/ws/01001000/json/');
  });

  it('CEP com menos de 8 dígitos nem sai do navegador', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await buscarCep('0100')).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('CEP inexistente (erro do ViaCEP) devolve null e não consulta a reserva', async () => {
    const fetchMock = vi.fn().mockImplementation(() => resposta({ erro: true }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await buscarCep('99999999')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('se o ViaCEP cai, usa a BrasilAPI', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => Promise.reject(new TypeError('Failed to fetch')))
      .mockImplementationOnce(() => resposta({ street: 'Rua A', neighborhood: 'Centro', city: 'Rio de Janeiro', state: 'RJ' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(await buscarCep('20000000')).toEqual({ logradouro: 'Rua A', bairro: 'Centro', cidade: 'Rio de Janeiro', uf: 'RJ' });
    expect(fetchMock.mock.calls[1][0]).toBe('https://brasilapi.com.br/api/cep/v2/20000000');
  });

  it('ViaCEP com erro de servidor também cai na reserva; 404 da reserva = CEP inexistente', async () => {
    const fetchMock = vi.fn()
      .mockImplementationOnce(() => resposta({}, 503))
      .mockImplementationOnce(() => resposta({ message: 'CEP não encontrado' }, 404));
    vi.stubGlobal('fetch', fetchMock);
    expect(await buscarCep('20000000')).toBeNull();
  });

  it('se os dois serviços falham, lança erro (a tela mostra "não foi possível consultar")', async () => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(buscarCep('20000000')).rejects.toThrow();
  });

  it('não manda dado do cliente: só o CEP na URL, sem corpo nem credenciais', async () => {
    const fetchMock = vi.fn().mockImplementation(() => resposta(viaCep));
    vi.stubGlobal('fetch', fetchMock);
    await buscarCep('01001000');
    const [url, opcoes] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/^https:\/\/viacep\.com\.br\/ws\/\d{8}\/json\/$/);
    expect(opcoes.body).toBeUndefined();
    expect(opcoes.credentials).toBeUndefined();
  });
});

describe('mesclarEndereco (não pisa no que a pessoa digitou)', () => {
  const buscado = { logradouro: 'Praça da Sé', bairro: 'Sé' };

  it('preenche os campos vazios', () => {
    expect(mesclarEndereco({ address: '', bairro: '' }, buscado)).toEqual({ address: 'Praça da Sé', bairro: 'Sé' });
  });

  it('preserva o que foi digitado à mão', () => {
    expect(mesclarEndereco({ address: 'Rua dos Bobos, 0', bairro: '' }, buscado))
      .toEqual({ address: 'Rua dos Bobos, 0', bairro: 'Sé' });
  });

  it('troca o que a busca anterior colocou (CEP corrigido)', () => {
    const anterior = { address: 'Rua Velha', bairro: 'Bairro Velho' };
    expect(mesclarEndereco({ address: 'Rua Velha', bairro: 'Bairro Velho' }, buscado, anterior))
      .toEqual({ address: 'Praça da Sé', bairro: 'Sé' });
  });

  it('se a pessoa completou o endereço depois da busca, não troca mais', () => {
    const anterior = { address: 'Rua Velha', bairro: 'Bairro Velho' };
    expect(mesclarEndereco({ address: 'Rua Velha, 123 apto 4', bairro: 'Bairro Velho' }, buscado, anterior))
      .toEqual({ address: 'Rua Velha, 123 apto 4', bairro: 'Sé' });
  });

  it('valor vazio do serviço (CEP geral da cidade) nunca apaga o que existe', () => {
    expect(mesclarEndereco({ address: 'Rua X', bairro: 'Y' }, { logradouro: '', bairro: '' }))
      .toEqual({ address: 'Rua X', bairro: 'Y' });
  });
});

describe('integração no formulário de clientes', () => {
  const tela = readFileSync(join(process.cwd(), 'src/components/wizard/steps/ClientsStep.tsx'), 'utf-8');

  it('o campo CEP dispara a busca e a resposta velha é descartada', () => {
    expect(tela).toContain('onChange={(e) => handleCepChange(index, e.target.value)}');
    expect(tela).toContain('cepPedido.current[index] !== digitos');
  });

  it('mostra os quatro estados: buscando, ok, não encontrado e erro', () => {
    for (const estado of ['buscando', 'ok', 'nao_encontrado', 'erro']) {
      expect(tela).toContain(`estado === '${estado}'`);
    }
  });

  it('a busca só escreve endereço e bairro, nunca outros campos do cliente', () => {
    const trecho = tela.slice(tela.indexOf('const handleCepChange'), tela.indexOf('const addClient'));
    expect(trecho).toContain('address: depois.address, bairro: depois.bairro');
    expect(trecho).not.toMatch(/full_name|cpf|monthly_income|phone|email/);
  });
});
