import { byId, lookups } from '@/lib/backend/lookups';
import { PAPEL_LABEL } from '@/lib/backend/usuario.mapper';
import type { ApiCategoria, ApiChamado, ApiChamadoDetalhe, ApiGrupo, ApiUsuario } from '@/lib/backend/types';
import type { Chamado, ChamadoDetalhe, HistoricoEvento, MotivoPausa, Nivel, Origem, Prioridade, StatusChamado, TipoChamado } from '@/types';
import { MOTIVO_PAUSA_LABEL, STATUS_LABEL } from '../utils/transicoes';

export interface ChamadoCtx {
  usuarios: Map<number, ApiUsuario>;
  categorias: Map<number, ApiCategoria>;
  grupos: Map<number, ApiGrupo>;
}

export async function loadCtx(): Promise<ChamadoCtx> {
  const [usuarios, categorias, grupos] = await Promise.all([lookups.usuarios(), lookups.categorias(), lookups.grupos()]);
  return { usuarios: byId(usuarios), categorias: byId(categorias), grupos: byId(grupos) };
}

/** A API não persiste impacto/urgência; são inferidos da prioridade para a matriz ITIL. */
const NIVEIS: Record<Prioridade, [Nivel, Nivel]> = {
  CRITICA: ['ALTO', 'ALTO'],
  ALTA: ['ALTO', 'MEDIO'],
  MEDIA: ['MEDIO', 'MEDIO'],
  BAIXA: ['BAIXO', 'BAIXO'],
};

function categoriaNome(c: ApiChamado, ctx?: ChamadoCtx) {
  if (c.categoria) return c.categoria.nome_pai ? `${c.categoria.nome_pai} / ${c.categoria.nome}` : c.categoria.nome;
  const cat = ctx?.categorias.get(c.id_categoria);
  if (!cat) return `Categoria #${c.id_categoria}`;
  const pai = cat.id_categoria_pai ? ctx!.categorias.get(cat.id_categoria_pai) : undefined;
  return pai ? `${pai.nome} / ${cat.nome}` : cat.nome;
}

/** Listagens já trazem os nomes; o contexto de lookups só é necessário no detalhe. */
export function toChamado(c: ApiChamado, ctx?: ChamadoCtx): Chamado {
  const prioridade = c.prioridade as Prioridade;
  const [impacto, urgencia] = NIVEIS[prioridade] ?? ['MEDIO', 'MEDIO'];
  const abertura = new Date(c.data_abertura).getTime();
  const prazo = c.data_previsao_resolucao ? new Date(c.data_previsao_resolucao).getTime() : null;
  const referencia = c.data_resolucao ? new Date(c.data_resolucao).getTime() : Date.now();
  const slaTotalMin = prazo ? Math.max(1, Math.round((prazo - abertura) / 60_000)) : null;
  let slaRestanteMin = prazo ? Math.round((prazo - referencia) / 60_000) : null;
  if (c.sla_vencido && (slaRestanteMin === null || slaRestanteMin >= 0)) slaRestanteMin = -1;
  const atualizado = [c.data_fechamento, c.data_resolucao, c.data_abertura].find(Boolean)!;
  const criadorNome = c.criador?.nome ?? ctx?.usuarios.get(c.id_criador)?.nome ?? `Usuário #${c.id_criador}`;

  return {
    id: c.id,
    titulo: c.titulo,
    descricao: c.descricao,
    tipo: c.tipo as TipoChamado,
    origem: c.origem as Origem,
    status: c.status as StatusChamado,
    prioridade,
    impacto,
    urgencia,
    categoriaId: c.id_categoria,
    categoriaNome: categoriaNome(c, ctx),
    criadorId: c.id_criador,
    criadorNome,
    solicitanteId: c.id_solicitante,
    solicitanteNome: c.solicitante?.nome ?? criadorNome,
    redmineNumero: c.redmine_numero ?? null,
    podeAssumir: c.pode_assumir ?? false,
    grupoId: c.id_grupo_responsavel,
    grupoNome: c.id_grupo_responsavel ? (c.grupo?.nome ?? ctx?.grupos.get(c.id_grupo_responsavel)?.nome ?? null) : null,
    tecnicoId: c.id_tecnico_atribuido,
    tecnicoNome: c.id_tecnico_atribuido ? (c.tecnico?.nome ?? ctx?.usuarios.get(c.id_tecnico_atribuido)?.nome ?? null) : null,
    abertoEm: c.data_abertura,
    atualizadoEm: atualizado,
    prazoResposta: c.data_previsao_resposta ?? null,
    prazoSla: c.data_previsao_resolucao,
    slaVencido: c.sla_vencido,
    slaRestanteMin,
    slaTotalMin,
    slaPausado: c.status === 'PENDENTE',
  };
}

const rotuloStatus = (s: string | null) => (s ? (STATUS_LABEL[s as StatusChamado] ?? s) : '—');

/** Linha do tempo: abertura, trocas de status (com o motivo quando é pausa) e retomadas. */
function montarHistorico(c: ApiChamadoDetalhe, ctx: ChamadoCtx, criador: string): HistoricoEvento[] {
  const nome = (id: number | null, embutido?: { nome: string } | null) =>
    id ? (embutido?.nome ?? ctx.usuarios.get(id)?.nome ?? `Usuário #${id}`) : 'Sistema';
  const motivoPorOrigem = new Map(c.pausas_sla.map((p) => [p.id_historico_origem, p.motivo_pausa]));
  const eventos: HistoricoEvento[] = [{ id: 0, descricao: 'Chamado aberto', autor: criador, criadoEm: c.data_abertura }];
  c.historico_status_chamados.forEach((h) => {
    const motivo = motivoPorOrigem.get(h.id);
    let descricao = `Status alterado: ${rotuloStatus(h.status_anterior)} → ${rotuloStatus(h.status_novo)}`;
    if (motivo) descricao += ` (${MOTIVO_PAUSA_LABEL[motivo as MotivoPausa] ?? motivo})`;
    if (h.status_novo === 'RESOLVIDO' && c.resolucao) descricao += `. Resolução: ${c.resolucao}`;
    eventos.push({ id: h.id, descricao, autor: nome(h.id_usuario_alterou, h.usuario), criadoEm: h.data_alteracao });
  });
  c.pausas_sla
    .filter((p) => p.data_retomada)
    .forEach((p) => eventos.push({ id: -p.id, descricao: 'SLA retomado após pausa', autor: 'Sistema', criadoEm: p.data_retomada! }));
  return eventos.sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
}

export function toChamadoDetalhe(c: ApiChamadoDetalhe, ctx: ChamadoCtx): ChamadoDetalhe {
  const base = toChamado(c, ctx);

  return {
    ...base,
    resolucao: c.resolucao,
    itensConfiguracao: c.ativos.map((a) => ({ id: a.id, nome: a.nome, detalhe: a.codigo_patrimonio })),
    problemas: c.problemas,
    mudancas: c.mudancas,
    csat: c.csat.avaliado
      ? { avaliado: true, nota: c.csat.nota_satisfacao, comentario: c.csat.comentarios, respondidoEm: c.csat.data_resposta }
      : { avaliado: false },
    comentarios: c.comentarios_chamados
      .map((cm) => {
        const autor = cm.autor ?? ctx.usuarios.get(cm.id_autor);
        return {
          id: cm.id,
          chamadoId: cm.id_chamado,
          autorId: cm.id_autor,
          autorNome: autor?.nome ?? `Usuário #${cm.id_autor}`,
          autorPapel: autor ? PAPEL_LABEL[autor.perfil] : '',
          conteudo: cm.mensagem,
          interno: cm.tipo_visibilidade === 'INTERNO',
          criadoEm: cm.data_criacao,
        };
      })
      .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)),
    anexos: c.anexos_chamados.map((a) => ({
      id: a.id,
      chamadoId: a.id_chamado,
      nomeArquivo: a.nome_arquivo,
      tamanhoBytes: a.tamanho_bytes,
      mimeType: a.tipo_mime,
      enviadoPor: '—',
      criadoEm: a.data_upload,
      comentarioId: a.id_comentario ?? null,
    })),
    worklogs: c.worklogs.map((w) => ({
      id: w.id,
      chamadoId: w.id_chamado,
      tecnicoNome: w.tecnico?.nome ?? ctx.usuarios.get(w.id_tecnico)?.nome ?? `Usuário #${w.id_tecnico}`,
      descricao: w.descricao_atividade,
      minutos: w.tempo_trabalhado_min,
      realizadoEm: w.data_execucao,
    })),
    pausas: c.pausas_sla.map((p) => ({ id: p.id, chamadoId: p.id_chamado, motivo: p.motivo_pausa, iniciadaEm: p.data_pausa, finalizadaEm: p.data_retomada })),
    historico: montarHistorico(c, ctx, base.criadorNome),
    solicitante: c.solicitante
      ? { tipo: c.solicitante.tipo, login: c.solicitante.login ?? null, email: c.solicitante.email ?? null, setor: c.solicitante.departamento?.nome ?? c.solicitante.setor_ad ?? null }
      : null,
    redmine: c.redmine_numero ? { numero: c.redmine_numero, url: c.redmine_url ?? null, link: c.redmine_link ?? null } : null,
  };
}