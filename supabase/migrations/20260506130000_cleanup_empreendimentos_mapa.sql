-- Remove todos e reinsere apenas os 6 empreendimentos corretos
DELETE FROM public.empreendimentos_mapa;

INSERT INTO public.empreendimentos_mapa (id_empreendimento, nome, cidade, estado, ativo)
VALUES
  ('2', 'Reserva Equitativa',   NULL,              NULL, true),
  ('3', 'Unic Primavera',       NULL,              NULL, true),
  ('4', 'LIV Primavera',        NULL,              NULL, true),
  ('5', 'Seleto Primavera',     NULL,              NULL, true),
  ('6', 'Unic São Gonçalo',     'São Gonçalo',     'RJ', true),
  ('7', 'Prime Caxias',         'Duque de Caxias', 'RJ', true);
