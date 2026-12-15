import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { CartaoEmpreendimento } from '@/components/mapa/CartaoEmpreendimento';
import { fotoDoEmpreendimento } from '@/lib/fotosEmpreendimento';

describe('foto do empreendimento', () => {
  it('acha a foto de cada empreendimento pelo nome, com ou sem acento', () => {
    const nomes = ['LIV Primavera', 'Prime Caxias', 'Reserva Equitativa', 'Seleto Inhaúma', 'Seleto Primavera', 'Unic Primavera', 'Unic São Gonçalo'];
    const fotos = nomes.map(fotoDoEmpreendimento);

    expect(fotos.every(Boolean)).toBe(true);
    expect(new Set(fotos).size).toBe(nomes.length);
    expect(fotoDoEmpreendimento('  UNIC  SAO GONCALO ')).toBe(fotoDoEmpreendimento('Unic São Gonçalo'));
  });

  it('não inventa foto para quem não tem', () => {
    expect(fotoDoEmpreendimento('Empreendimento Novo')).toBeNull();
    expect(fotoDoEmpreendimento(undefined)).toBeNull();
  });
});

describe('cartão do empreendimento', () => {
  it('mostra a foto, o nome e a cidade, e avisa o clique', () => {
    const aoClicar = vi.fn();
    const { container } = render(
      <CartaoEmpreendimento nome="Unic Primavera" cidade="Duque de Caxias" ativo={false} onClick={aoClicar} />,
    );

    expect(container.querySelector('img')?.getAttribute('src')).toBe(fotoDoEmpreendimento('Unic Primavera'));
    expect(screen.getByText('Duque de Caxias')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Unic Primavera/ }));
    expect(aoClicar).toHaveBeenCalledOnce();
  });

  it('sem foto continua selecionável e marca o escolhido', () => {
    const { container } = render(<CartaoEmpreendimento nome="Empreendimento Novo" ativo onClick={() => {}} />);

    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: /Empreendimento Novo/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
