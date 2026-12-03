import { api } from '@/lib/api';
import { data, request } from '@/lib/http';
import type { Prioridade, StatusChamado, TipoChamado } from '@/types';

/** Filtros do relatório. O universo são os chamados abertos entre `de` e `ate`. */
export interface FiltrosRelatorio {
  de: string;
  ate: string;
  /** Um status ou vários separados por vírgula (ex.: "RESOLVIDO,CONCLUIDO"). */
  status: string;
  prioridade: Prioridade | '';
  tipo: TipoChamado | '';
  /** Id do técnico ou "sem" (sem técnico atribuído). */
  tecnico: string;
  solicitante: { id: number; nome: string } | null;
  /** Setor do solicitante; inclui os setores abaixo dele. */
  setor: string;
  grupo: string;
  /** Assunto (categoria); inclui as subcategorias. */
  categoria: string;
}

export interface Metricas {
  total: number;
  resolvidos: number;
  emAberto: number;
  tmaMin: number | null;
  slaPct: number | null;
  slaVencidos: number;
  reabertos: number;
}

export interface LinhaRelatorio extends Metricas {
  /** `null` agrupa os chamados sem técnico, sem setor etc. */
  id: number | null;
  nome: string;
  detalhe: string | null;
}

export interface ChamadoRelatorio {
  id: number;
  titulo: string;
  tipo: TipoChamado;
  prioridade: Prioridade;
  status: StatusChamado;
  abertoEm: string;
  resolvidoEm: string | null;
  minutos: number | null;
  slaVencido: boolean;
  reaberto: boolean;
  tecnico: string | null;
  solicitante: string | null;
  setor: string | null;
  assunto: string;
  grupo: string | null;
}

export interface RelatorioChamados {
  agrupamento: 'DIA' | 'MES';
  totais: Metricas;
  porStatus: Partial<Record<StatusChamado, number>>;
  porPrioridade: Partial<Record<Prioridade, number>>;
  porTecnico: LinhaRelatorio[];
  porSolicitante: LinhaRelatorio[];
  porSetor: LinhaRelatorio[];
  porAssunto: LinhaRelatorio[];
  porGrupo: LinhaRelatorio[];
  volume: { periodo: string; abertos: number; resolvidos: number }[];
  chamados: ChamadoRelatorio[];
  listaCortada: boolean;
}

type ApiMetricas = { total: number; resolvidos: number; em_aberto: number; tma_min: number | null; sla_pct: number | null; sla_vencidos: number; reabertos: number };
type ApiLinha = ApiMetricas & { id: number | null; nome: string | null };
interface ApiRelatorio {
  periodo: { agrupamento: 'DIA' | 'MES' };
  totais: ApiMetricas;
  por_status: Record<string, number>;
  por_prioridade: Record<string, number>;
  por_tecnico: ApiLinha[];
  por_solicitante: (ApiLinha & { setor: string | null })[];
  por_setor: (ApiLinha & { sigla: string | null })[];
  por_categoria: (ApiLinha & { id: number; nome: string; nome_pai: string | null })[];
  por_grupo: ApiLinha[];
  volume: { periodo: string; abertos: number; resolvidos: number }[];
  chamados: {
    id: number;
    titulo: string;
    tipo: TipoChamado;
    prioridade: Prioridade;
    status: StatusChamado;
    data_abertura: string;
    data_resolucao: string | null;
    minutos: number | null;
    sla_vencido: boolean;
    reaberto: boolean;
    tecnico: string | null;
    solicitante: string | null;
    setor: string | null;
    categoria: string;
    categoria_pai: string | null;
    grupo: string | null;
  }[];
  lista_cortada: boolean;
}

const metricas = (m: ApiMetricas): Metricas => ({
  total: m.total,
  resolvidos: m.resolvidos,
  emAberto: m.em_aberto,
  tmaMin: m.tma_min,
  slaPct: m.sla_pct,
  slaVencidos: m.sla_vencidos,
  reabertos: m.reabertos,
});

const linha = (r: ApiLinha, semNome: string, detalhe: string | null = null): LinhaRelatorio => ({
  ...metricas(r),
  id: r.id,
  nome: r.nome ?? semNome,
  detalhe,
});

export const assunto = (nome: string, pai: string | null) => (pai ? `${pai} / ${nome}` : nome);

function params(f: FiltrosRelatorio) {
  const p: Record<string, string | number> = { de: f.de, ate: f.ate };
  if (f.status) p.status = f.status;
  if (f.prioridade) p.prioridade = f.prioridade;
  if (f.tipo) p.tipo = f.tipo;
  if (f.tecnico) p.id_tecnico = f.tecnico;
  if (f.solicitante) p.id_solicitante = f.solicitante.id;
  if (f.setor) p.id_departamento = f.setor;
  if (f.grupo) p.id_grupo = f.grupo;
  if (f.categoria) p.id_categoria = f.categoria;
  return p;
}

const VAZIO: RelatorioChamados = {
  agrupamento: 'DIA',
  totais: { total: 0, resolvidos: 0, emAberto: 0, tmaMin: null, slaPct: null, slaVencidos: 0, reabertos: 0 },
  porStatus: {},
  porPrioridade: {},
  porTecnico: [],
  porSolicitante: [],
  porSetor: [],
  porAssunto: [],
  porGrupo: [],
  volume: [],
  chamados: [],
  listaCortada: false,
};

export const relatorioService = {
  chamados: (f: FiltrosRelatorio) =>
    request<RelatorioChamados>(
      async () => {
        const r = await data(api.get<ApiRelatorio>('/relatorios/chamados', { params: params(f) }));
        return {
          agrupamento: r.periodo.agrupamento,
          totais: metricas(r.totais),
          porStatus: r.por_status,
          porPrioridade: r.por_prioridade,
          porTecnico: r.por_tecnico.map((x) => linha(x, 'Sem técnico atribuído')),
          porSolicitante: r.por_solicitante.map((x) => linha(x, 'Sem solicitante', x.setor)),
          porSetor: r.por_setor.map((x) => linha(x, 'Sem setor informado', x.sigla)),
          porAssunto: r.por_categoria.map((x) => ({ ...linha(x, x.nome), nome: assunto(x.nome, x.nome_pai) })),
          porGrupo: r.por_grupo.map((x) => linha(x, 'Sem grupo')),
          volume: r.volume,
          chamados: r.chamados.map((c) => ({
            id: c.id,
            titulo: c.titulo,
            tipo: c.tipo,
            prioridade: c.prioridade,
            status: c.status,
            abertoEm: c.data_abertura,
            resolvidoEm: c.data_resolucao,
            minutos: c.minutos,
            slaVencido: c.sla_vencido,
            reaberto: c.reaberto,
            tecnico: c.tecnico,
            solicitante: c.solicitante,
            setor: c.setor,
            assunto: assunto(c.categoria, c.categoria_pai),
            grupo: c.grupo,
          })),
          listaCortada: r.lista_cortada,
        };
      },
      () => VAZIO,
    ),
};
