import type { ID, PageParams } from './common';

export type TipoSolicitante = 'EXTERNO' | 'INTERNO' | 'INTERNO_SEM_CADASTRO';

/** Tabela `solicitantes`: pessoas atendidas, sem acesso ao sistema. */
export interface Solicitante {
  id: ID;
  tipo: TipoSolicitante;
  nome: string;
  /** Somente dígitos. */
  cpf: string | null;
  email: string | null;
  departamentoId: ID | null;
  departamentoNome: string | null;
  status: 'ATIVO' | 'INATIVO';
  /** `AD` quando importado do diretório. */
  origem: 'MANUAL' | 'AD';
}

export interface SolicitanteInput {
  tipo: TipoSolicitante;
  nome: string;
  cpf: string;
  email: string;
  departamentoId: ID | null;
  status?: 'ATIVO' | 'INATIVO';
}

export interface SolicitanteFiltros extends PageParams {
  tipo?: TipoSolicitante | '';
  status?: 'ATIVO' | 'INATIVO' | '';
}
