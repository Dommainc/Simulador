export type UnidadeStatus =
  | 'disponivel'
  | 'reservada'
  | 'vendida'
  | 'bloqueada'
  | 'em_processo'
  | 'desconhecido';

export interface MapaUnidade {
  id?: string | number;
  unidade: string;        // ex: "101"
  bloco: string;          // ex: "BL 01"
  fase?: string;          // ex: "Fase 1"
  status: UnidadeStatus;
  area_total?: number;
  area_privativa?: number;
  area_comum?: number;
  fracao_ideal?: number;
  vagas?: number;
  tipo?: string;
  descricao?: string;
  raw?: any;              // payload original do CVCRM
}

export interface MapaBloco {
  fase: string;
  bloco: string;
  unidades: MapaUnidade[];
}

export interface MapaEmpreendimento {
  id_empreendimento: string;
  nome: string;
  blocos: MapaBloco[];
  totais: Record<UnidadeStatus, number> & { total: number };
}

export const STATUS_COLOR: Record<UnidadeStatus, string> = {
  disponivel:  'bg-emerald-500 hover:bg-emerald-600 text-white',
  reservada:   'bg-amber-400 hover:bg-amber-500 text-black',
  vendida:     'bg-rose-500 hover:bg-rose-600 text-white',
  bloqueada:   'bg-gray-400 hover:bg-gray-500 text-white',
  em_processo: 'bg-blue-500 hover:bg-blue-600 text-white',
  desconhecido:'bg-zinc-300 hover:bg-zinc-400 text-black',
};

export const STATUS_LABEL: Record<UnidadeStatus, string> = {
  disponivel:  'Disponível',
  reservada:   'Reservada',
  vendida:     'Vendida',
  bloqueada:   'Bloqueada',
  em_processo: 'Em Processo',
  desconhecido:'Desconhecido',
};
