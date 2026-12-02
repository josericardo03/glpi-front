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
  /** Login de rede (só dos internos vindos do AD). */
  login: string | null;
  /** Setor como veio do AD, quando não corresponde a um departamento. */
  setorAd: string | null;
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

export interface SituacaoAd {
  configurado: boolean;
  sincronizando: boolean;
  horaAutomatica: number;
  ultima: { concluidoEm: string; encontrados: number; criados: number; atualizados: number; inativados: number; ignorados: number } | null;
  ultimoErro: string | null;
}

export interface SolicitanteFiltros extends PageParams {
  tipo?: TipoSolicitante | '';
  status?: 'ATIVO' | 'INATIVO' | '';
}
