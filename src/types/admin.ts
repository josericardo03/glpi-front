import type { ID } from './common';
import type { Prioridade, TipoChamado } from './chamado';

/** Tabela `politicas_sla` (metas em minutos) */
export interface PoliticaSla {
  id: ID;
  prioridade: Prioridade;
  tipoAlvo: TipoChamado | 'AMBOS';
  ativa: boolean;
  nome: string;
  descricao: string;
  tempoRespostaMin: number;
  tempoSolucaoMin: number;
  calendario: '24X7' | 'COMERCIAL';
  horarioComercialId: ID | null;
  notificarGestor: boolean;
  alertaPercentual: number | null;
}

export interface PoliticaSlaInput {
  nome: string;
  prioridade: Prioridade;
  tipoAlvo: TipoChamado | 'AMBOS';
  tempoRespostaMin: number;
  tempoSolucaoMin: number;
  horarioComercialId: ID;
  ativa: boolean;
}

/** Tabela `intervalos_horarios`; `diaSemana` vai de 0 (domingo) a 6 (sábado), horas em HH:mm. */
export interface IntervaloHorario {
  id: ID;
  diaSemana: number;
  inicio: string;
  fim: string;
}

/** Tabela `horarios_comerciais`. */
export interface HorarioComercial {
  id: ID;
  nome: string;
  fusoHorario: string;
  ativo: boolean;
  intervalos: IntervaloHorario[];
}

export interface HorarioInput {
  nome: string;
  fusoHorario: string;
  ativo: boolean;
}

export interface IntervaloInput {
  horarioId: ID;
  diaSemana: number;
  inicio: string;
  fim: string;
}

/** Tabela `feriados`; sem `ano`, o feriado se repete todo ano. */
export interface Feriado {
  id: ID;
  nome: string;
  dia: number;
  mes: number;
  ano: number | null;
}

export type FeriadoInput = Omit<Feriado, 'id'>;

/** Tabela `tenant_branding` */
export interface Branding {
  nomePortal: string;
  fusoHorario: string;
  logoUrl: string | null;
  corPrimaria: string;
  corSecundaria: string;
  corDestaque: string;
  corFundo: string;
}

export type TipoIntegracao = 'LDAP' | 'AD' | 'SMTP' | 'WEBHOOK' | 'EMAIL_ENTRADA';

/** Eventos que um webhook pode assinar (nomes enviados no cabeçalho X-ITSM-Event). */
export const EVENTOS_WEBHOOK = [
  { value: 'chamado.criado', label: 'Chamado criado' },
  { value: 'chamado.atribuido', label: 'Chamado atribuído' },
  { value: 'chamado.comentado', label: 'Novo comentário' },
  { value: 'chamado.status_alterado', label: 'Status alterado' },
  { value: 'sla.perto_de_vencer', label: 'SLA perto de vencer' },
  { value: 'sla.vencido', label: 'SLA vencido' },
  { value: 'aprovacao.solicitada', label: 'Aprovação solicitada' },
  { value: 'aprovacao.decidida', label: 'Aprovação decidida' },
] as const;

/** Tabela `integracoes` */
export interface Integracao {
  id: ID;
  nome: string;
  tipo: TipoIntegracao;
  host: string;
  porta: number;
  ativo: boolean;
  /** Configuração devolvida pela API, com os campos secretos mascarados. */
  configuracoes?: Record<string, unknown>;
  ultimoTeste: string | null;
  ultimoResultado: 'SUCESSO' | 'FALHA' | null;
  latenciaMs: number | null;
}

export interface IntegracaoInput {
  nome: string;
  tipo: TipoIntegracao;
  ativo: boolean;
  /** LDAP, AD e SMTP. */
  host: string;
  porta: number;
  /** SMTP */
  usuario?: string;
  senha?: string;
  remetente?: string;
  /** SMTP interno antigo: aceita TLS 1.0 e certificado vencido ou próprio. */
  tlsAntigo?: boolean;
  /** Webhook */
  url?: string;
  segredo?: string;
  eventos?: string[];
  /** Entrada de e-mail */
  token?: string;
  idCategoria?: number;
  prioridade?: 'CRITICA' | 'ALTA' | 'MEDIA' | 'BAIXA';
  tipoChamado?: 'INCIDENTE' | 'REQUISICAO';
}

export interface TesteIntegracaoResult {
  sucesso: boolean;
  latenciaMs: number;
  mensagem: string;
}

/** Tabela `clientes` (tenants) */
export interface Cliente {
  id: ID;
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  /** `null` quando o tenant não é o do usuário logado (a API só lista usuários do próprio tenant). */
  totalUsuarios: number | null;
  status: 'ATIVO' | 'BLOQUEADO' | 'INATIVO';
  criadoEm: string;
}

export interface ClienteInput {
  razaoSocial: string;
  nomeFantasia: string;
  cnpj: string;
  status: Cliente['status'];
}

export type AcaoAuditoria = 'CREATE' | 'UPDATE' | 'DELETE' | 'CONFIG' | 'LOGIN';

/** Tabela `audit_logs` (deltas em JSONB) */
export interface AuditLog {
  id: ID;
  criadoEm: string;
  usuarioNome: string;
  acao: AcaoAuditoria;
  /** Código original da ação (ex.: CREATE_CHAMADO), quando disponível. */
  acaoDetalhe?: string;
  entidade: string;
  entidadeId: string;
  valorAntigo: Record<string, unknown> | null;
  valorNovo: Record<string, unknown> | null;
  ip: string;
}

export interface AuditoriaFiltros {
  page?: number;
  pageSize?: number;
  search?: string;
  acao?: AcaoAuditoria | '';
  /** Filtros aplicados pela API (`GET /admin/auditoria`). Datas em YYYY-MM-DD. */
  dataInicio?: string;
  dataFim?: string;
  usuarioId?: ID | '';
  codigoAcao?: string;
}

export type AuditoriaFiltrosApi = Pick<AuditoriaFiltros, 'dataInicio' | 'dataFim' | 'usuarioId' | 'codigoAcao'>;
