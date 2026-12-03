import { api } from '@/lib/api';
import { currentTenantId } from '@/lib/backend/lookups';
import type { ApiChamado, ApiChamadoDetalhe } from '@/lib/backend/types';
import { contar, data, getAll, getPagina, matches, paginate, request, TETO_PAGINA } from '@/lib/http';
import { uid } from '@/lib/utils';
import * as db from '@/mocks/db';
import type {
  Anexo,
  AtualizarStatusInput,
  Chamado,
  ChamadoDetalhe,
  ChamadoFiltros,
  ChamadoInput,
  DestinosChamado,
  Comentario,
  MotivoPausa,
  Paginated,
  PausaSla,
  Worklog,
} from '@/types';
import { ANEXO_MAX_BYTES } from '../utils/anexos';
import { calcularPrioridade, categoriaAceitaTipo, politicaAplicavel } from '../utils/prioridade';
import { STATUS_LABEL, TRANSICOES } from '../utils/transicoes';
import { loadCtx, toChamado, toChamadoDetalhe } from './chamado.mapper';

const toResumo = ({ comentarios, worklogs, pausas, anexos, historico, problemas, mudancas, solicitante, redmine, ...c }: ChamadoDetalhe): Chamado => c;
const find = (id: number) => {
  const c = db.chamados.find((x) => x.id === id);
  if (!c) throw new Error('Chamado não encontrado (HTTP 404).');
  return c;
};
const nowIso = () => new Date().toISOString();

const statusDoFiltro = (f: ChamadoFiltros) => (f.status ? [f.status] : f.statusIn);

function paramsChamados(f: ChamadoFiltros): Record<string, unknown> {
  const status = statusDoFiltro(f);
  return {
    ...(status?.length && { status: status.join(',') }),
    ...(f.prioridade && { prioridade: f.prioridade }),
    ...(f.tipo && { tipo: f.tipo }),
    ...(f.categoriaId && { id_categoria: f.categoriaId }),
    ...(f.tecnicoId && { id_tecnico: f.tecnicoId }),
    ...(f.grupoId && { id_grupo: f.grupoId }),
    ...(f.slaVencido !== undefined && { sla_vencido: f.slaVencido }),
    ...(f.search?.trim() && { busca: f.search.trim() }),
    ...(f.ordenar && { ordenar: f.ordenar }),
  };
}

/** `statusIn: []` significa "nenhum status": a resposta é vazia sem consultar a API. */
const semResultado = (f: ChamadoFiltros) => statusDoFiltro(f)?.length === 0;
const paginaVazia = (f: ChamadoFiltros): Paginated<Chamado> => ({ data: [], total: 0, page: f.page ?? 1, pageSize: f.pageSize ?? 10 });

function filtrarMock(f: ChamadoFiltros) {
  const status = statusDoFiltro(f);
  return db.chamados
    .map(toResumo)
    .filter(
      (c) =>
        (matches(c.titulo, f.search) || matches(c.descricao, f.search) || matches(String(c.id), f.search)) &&
        (!status || status.includes(c.status)) &&
        (!f.prioridade || c.prioridade === f.prioridade) &&
        (!f.tipo || c.tipo === f.tipo) &&
        (!f.categoriaId || c.categoriaId === Number(f.categoriaId)) &&
        (!f.tecnicoId || (f.tecnicoId === 'sem' ? !c.tecnicoId : c.tecnicoId === Number(f.tecnicoId))) &&
        (!f.grupoId || c.grupoId === Number(f.grupoId)) &&
        (f.slaVencido === undefined || c.slaVencido === f.slaVencido),
    )
    .sort((a, b) => b.abertoEm.localeCompare(a.abertoEm));
}

async function paginaReal(url: '/chamados' | '/triagem', f: ChamadoFiltros, teto: number): Promise<Paginated<Chamado>> {
  if (semResultado(f)) return paginaVazia(f);
  const p = await getPagina<ApiChamado>(url, paramsChamados(f), f.page ?? 1, Math.min(f.pageSize ?? 10, teto));
  return { ...p, data: p.data.map((r) => toChamado(r)) };
}

/** Filtros, ordenação e paginação são aplicados pela API. */
export const chamadosService = {
  list: (f: ChamadoFiltros) =>
    request<Paginated<Chamado>>(
      () => paginaReal('/chamados', f, TETO_PAGINA.chamados),
      () => (semResultado(f) ? paginaVazia(f) : paginate(filtrarMock(f), f.page, f.pageSize)),
    ),

  contar: (f: ChamadoFiltros) =>
    request<number>(
      async () => (semResultado(f) ? 0 : contar('/chamados', paramsChamados(f))),
      () => (semResultado(f) ? 0 : filtrarMock(f).length),
    ),

  /** Todos os chamados do filtro, para exportação. */
  exportar: (f: ChamadoFiltros) =>
    request<Chamado[]>(
      async () => (semResultado(f) ? [] : (await getAll<ApiChamado>('/chamados', TETO_PAGINA.chamados, paramsChamados(f))).map((r) => toChamado(r))),
      () => filtrarMock(f),
    ),

  /** Chamados novos sem técnico, os mais urgentes primeiro. */
  triagem: (f: ChamadoFiltros) => {
    const filtros: ChamadoFiltros = { ...f, status: '', statusIn: undefined, tecnicoId: 'sem', ordenar: f.ordenar ?? 'prioridade:desc' };
    return request<Paginated<Chamado>>(
      () => paginaReal('/triagem', filtros, TETO_PAGINA.triagem),
      () => paginate(filtrarMock({ ...filtros, statusIn: ['NOVO'] }), f.page, f.pageSize),
    );
  },

  destinos: () =>
    request<DestinosChamado>(
      () => data(api.get<DestinosChamado>('/grupos-suporte/destinos')),
      () => ({
        grupos: db.grupos
          .filter((g) => g.status === 'ATIVO')
          .map((g) => ({ id: g.id, nome: g.nome, membros: g.membros.map((m) => ({ id: m.usuarioId, nome: m.nome })) })),
        tecnicos: db.tecnicos.map((t) => ({ id: t.id, nome: t.nome })),
      }),
    ),

  get: (id: number) =>
    request<ChamadoDetalhe>(
      async () => {
        const [row, ctx] = await Promise.all([data(api.get<ApiChamadoDetalhe>(`/chamados/${currentTenantId()}/${id}`)), loadCtx()]);
        return toChamadoDetalhe(row, ctx);
      },
      () => find(id),
    ),

  create: (input: ChamadoInput) =>
    request<Pick<Chamado, 'id'>>(
      async () => {
        const r = await data(
          api.post<{ id: number }>('/chamados', {
            id_solicitante: input.solicitanteId,
            titulo: input.titulo,
            descricao: input.descricao,
            id_categoria: input.categoriaId,
            tipo: input.tipo,
            origem: input.origem,
            prioridade: calcularPrioridade(input.impacto, input.urgencia),
            ...(input.ativoAfetadoId && { id_ativo_afetado: input.ativoAfetadoId }),
            ...(input.grupoId && { id_grupo_responsavel: input.grupoId }),
            ...(input.tecnicoId && { id_tecnico_atribuido: input.tecnicoId }),
            ...(input.redmine?.trim() && { redmine: input.redmine.trim() }),
          }),
        );
        return { id: r.id };
      },
      () => {
        const prioridade = calcularPrioridade(input.impacto, input.urgencia);
        const cat = db.categorias.find((c) => c.id === input.categoriaId);
        if (!cat) throw new Error('Categoria não encontrada (HTTP 404).');
        if (!categoriaAceitaTipo(cat.aplicacao, input.tipo)) throw new Error('A categoria não se aplica a este tipo de chamado (HTTP 400).');
        const politica = politicaAplicavel(db.politicasSla, prioridade, input.tipo) ?? db.politicasSla.find((p) => p.ativa);
        if (!politica) throw new Error('Não há política de SLA ativa neste cliente (HTTP 422).');
        const sla = politica.tempoSolucaoMin;
        const pai = db.categorias.find((c) => c.id === cat.categoriaPaiId);
        const pessoa = db.solicitantes.find((s) => s.id === input.solicitanteId);
        if (!pessoa) throw new Error('Solicitante não encontrado (HTTP 404).');
        const criador = db.usuarios[0]!;
        const c: ChamadoDetalhe = {
          ...input,
          id: Math.max(...db.chamados.map((x) => x.id)) + 1,
          status: 'NOVO',
          prioridade,
          categoriaNome: pai ? `${pai.nome} / ${cat.nome}` : cat.nome,
          criadorId: criador.id,
          criadorNome: criador.nome,
          solicitanteNome: pessoa.nome,
          solicitante: { tipo: pessoa.tipo, login: pessoa.login, email: pessoa.email, setor: pessoa.departamentoNome },
          redmineNumero: Number(/(\d+)\/?$/.exec(input.redmine ?? '')?.[1]) || null,
          podeAssumir: true,
          redmine: null,
          grupoNome: db.grupos.find((g) => g.id === input.grupoId)?.nome ?? null,
          tecnicoNome: db.usuarios.find((u) => u.id === input.tecnicoId)?.nome ?? null,
          abertoEm: nowIso(),
          atualizadoEm: nowIso(),
          prazoResposta: new Date(Date.now() + politica.tempoRespostaMin * 60_000).toISOString(),
          prazoSla: new Date(Date.now() + sla * 60_000).toISOString(),
          slaVencido: false,
          slaRestanteMin: sla,
          slaTotalMin: sla,
          slaPausado: false,
          comentarios: [],
          worklogs: [],
          pausas: [],
          anexos: [],
          historico: [{ id: 1, descricao: 'Chamado aberto', autor: criador.nome, criadoEm: nowIso() }],
          itensConfiguracao: db.ativos.filter((a) => a.id === input.ativoAfetadoId).map((a) => ({ id: a.id, nome: a.nome, detalhe: a.codigo })),
          problemas: [],
          mudancas: [],
        };
        db.chamados.unshift(c);
        return toResumo(c);
      },
    ),

  /**
   * Multipart com o campo `arquivo`. O Content-Type explícito impede o axios de serializar o FormData
   * como JSON (padrão da instância); no navegador ele é trocado pelo valor com boundary.
   */
  uploadAnexo: (id: number, file: File, idComentario?: number) => {
    if (file.size > ANEXO_MAX_BYTES) return Promise.reject(new Error(`"${file.name}" excede o limite de 20 MB.`));
    const form = new FormData();
    form.append('arquivo', file, file.name);
    if (idComentario) form.append('id_comentario', String(idComentario));
    return request<unknown>(
      () => data(api.post(`/chamados/${id}/anexos`, form, { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 })),
      () => {
        const a: Anexo = { id: uid(), chamadoId: id, nomeArquivo: file.name, tamanhoBytes: file.size, mimeType: file.type, enviadoPor: 'Você', criadoEm: nowIso(), comentarioId: idComentario ?? null };
        find(id).anexos.push(a);
        return a;
      },
    );
  },

  baixarAnexo: (anexo: Anexo) =>
    request<Blob>(
      () => data(api.get<Blob>(`/chamados/${anexo.chamadoId}/anexos/${anexo.id}`, { responseType: 'blob' })),
      () => new Blob([`Arquivo de demonstração: ${anexo.nomeArquivo}`], { type: 'text/plain' }),
    ),

  atualizarStatus: (id: number, input: AtualizarStatusInput) =>
    request<unknown>(
      async () => {
        if (input.grupoId !== undefined || input.tecnicoId !== undefined) {
          await data(
            api.patch(`/chamados/${id}`, {
              ...(input.tecnicoId !== undefined && { id_tecnico_atribuido: input.tecnicoId }),
              ...(input.grupoId !== undefined && { id_grupo_responsavel: input.grupoId }),
            }),
          );
        }
        if (!input.status) return null;
        return data(
          api.patch(`/chamados/${id}/status`, {
            status_novo: input.status,
            ...(input.status === 'RESOLVIDO' && { resolucao: input.resolucao }),
            ...(input.status === 'PENDENTE' && { motivo_pausa: input.motivoPausa }),
            ...(input.motivoReabertura?.trim() && { motivo_reabertura: input.motivoReabertura.trim() }),
          }),
        );
      },
      () => {
        const c = find(id);
        const changes: string[] = [];
        if (input.status && input.status !== c.status) {
          if (!TRANSICOES[c.status].includes(input.status)) throw new Error(`Transição inválida: ${c.status} → ${input.status}.`);
          if (input.status === 'RESOLVIDO' && !input.resolucao?.trim()) throw new Error('resolucao é obrigatória para RESOLVIDO.');
          if (input.status === 'PENDENTE' && !input.motivoPausa) throw new Error('motivo_pausa é obrigatório para PENDENTE.');
          const reabrindo = c.status === 'RESOLVIDO' && input.status === 'EM_ATENDIMENTO';
          if (reabrindo && (input.motivoReabertura?.trim().length ?? 0) < 5) throw new Error('Descreva o problema que continua para reabrir o chamado (HTTP 400).');
          if (reabrindo) {
            const u = db.usuarios[0]!;
            c.comentarios.push({ id: uid(), chamadoId: id, autorId: u.id, autorNome: u.nome, autorPapel: 'Técnico', conteudo: `Chamado reaberto: ${input.motivoReabertura!.trim()}`, interno: false, criadoEm: nowIso() });
          }
          changes.push(`Status alterado para ${STATUS_LABEL[input.status]}`);
          c.status = input.status;
          c.slaPausado = input.status === 'PENDENTE';
        }
        if (input.grupoId !== undefined) {
          c.grupoId = input.grupoId;
          c.grupoNome = db.grupos.find((g) => g.id === input.grupoId)?.nome ?? null;
          changes.push(`Encaminhado ao grupo ${c.grupoNome}`);
        }
        if (input.tecnicoId !== undefined) {
          c.tecnicoId = input.tecnicoId;
          c.tecnicoNome = db.usuarios.find((u) => u.id === input.tecnicoId)?.nome ?? null;
          changes.push(`Atribuído a ${c.tecnicoNome}`);
          if (c.status === 'NOVO' && c.tecnicoId) c.status = 'EM_ATENDIMENTO';
        }
        c.atualizadoEm = nowIso();
        changes.forEach((d) => c.historico.push({ id: uid(), descricao: d, autor: 'Você', criadoEm: nowIso() }));
        return toResumo(c);
      },
    ),

  /** O técnico logado puxa o chamado para si, mesmo que esteja com outra pessoa. */
  assumir: (id: number) =>
    request<unknown>(
      () => data(api.post(`/chamados/${id}/assumir`)),
      () => {
        const c = find(id);
        const u = db.usuarios[0]!;
        c.tecnicoId = u.id;
        c.tecnicoNome = u.nome;
        c.historico.push({ id: uid(), descricao: `Assumido por ${u.nome}`, autor: u.nome, criadoEm: nowIso() });
        return toResumo(c);
      },
    ),

  /** `null` desfaz o vínculo. */
  vincularRedmine: (id: number, referencia: string | null) =>
    request<unknown>(
      () => data(api.patch(`/chamados/${id}/redmine`, { referencia })),
      () => {
        const c = find(id);
        const numero = Number(/(\d+)\/?$/.exec(referencia ?? '')?.[1]) || null;
        const url = referencia?.startsWith('http') ? referencia : null;
        c.redmineNumero = numero;
        c.redmine = numero ? { numero, url, link: url } : null;
        return c.redmine;
      },
    ),

  /** `reaberto`: comentário público num chamado resolvido reabre o chamado. */
  comentar: (id: number, body: { conteudo: string; interno: boolean }) =>
    request<{ id: number; reaberto: boolean }>(
      async () => {
        const r = await data(api.post<{ id: number; reaberto?: boolean }>(`/chamados/${id}/comentarios`, { mensagem: body.conteudo, tipo_visibilidade: body.interno ? 'INTERNO' : 'PUBLICO' }));
        return { id: r.id, reaberto: r.reaberto === true };
      },
      () => {
        const u = db.usuarios[0]!;
        const c = find(id);
        const cm: Comentario = { id: uid(), chamadoId: id, autorId: u.id, autorNome: u.nome, autorPapel: 'Técnico', ...body, criadoEm: nowIso() };
        c.comentarios.push(cm);
        const reaberto = c.status === 'RESOLVIDO' && !body.interno;
        if (reaberto) c.status = 'EM_ATENDIMENTO';
        return { id: cm.id, reaberto };
      },
    ),

  pausar: (id: number, body: { motivo: MotivoPausa }) =>
    request<unknown>(
      () => data(api.post(`/chamados/${id}/pausas`, { motivo_pausa: body.motivo })),
      () => {
        const c = find(id);
        if (!TRANSICOES[c.status].includes('PENDENTE')) throw new Error('Só é possível pausar chamados novos ou em atendimento.');
        const p: PausaSla = { id: uid(), chamadoId: id, motivo: body.motivo, iniciadaEm: nowIso(), finalizadaEm: null };
        c.pausas.push(p);
        c.status = 'PENDENTE';
        c.slaPausado = true;
        c.historico.push({ id: uid(), descricao: `SLA pausado: ${body.motivo}`, autor: 'Você', criadoEm: nowIso() });
        return p;
      },
    ),

  retomar: (id: number) =>
    request<unknown>(
      () => data(api.patch(`/chamados/${id}/pausas/retomar`)),
      () => {
        const c = find(id);
        if (c.status !== 'PENDENTE') throw new Error('O chamado não está pausado (HTTP 400).');
        const pausa = c.pausas.find((p) => !p.finalizadaEm);
        if (pausa) pausa.finalizadaEm = nowIso();
        c.status = 'EM_ATENDIMENTO';
        c.slaPausado = false;
        c.historico.push({ id: uid(), descricao: 'Atendimento retomado; SLA voltou a contar', autor: 'Você', criadoEm: nowIso() });
        return toResumo(c);
      },
    ),

  vincularAtivo: (id: number, ativoId: number) =>
    request<unknown>(
      () => data(api.post(`/chamados/${id}/ativos`, { id_ativo: ativoId })),
      () => {
        const c = find(id);
        const a = db.ativos.find((x) => x.id === ativoId);
        if (!a) throw new Error('Ativo não encontrado (HTTP 404).');
        c.itensConfiguracao ??= [];
        if (c.itensConfiguracao.some((ic) => ic.id === ativoId)) throw new Error('Este ativo já está vinculado ao chamado (HTTP 409).');
        c.itensConfiguracao.push({ id: a.id, nome: a.nome, detalhe: a.codigo });
        return a;
      },
    ),


  registrarWorklog: (id: number, body: { descricao: string; minutos: number }) =>
    request<unknown>(
      () =>
        data(
          api.post(`/chamados/${id}/worklogs`, {
            descricao_atividade: body.descricao,
            tempo_trabalhado_min: body.minutos,
            data_execucao: nowIso(),
          }),
        ),
      () => {
        const w: Worklog = { id: uid(), chamadoId: id, tecnicoNome: db.usuarios[0]!.nome, ...body, realizadoEm: nowIso() };
        find(id).worklogs.push(w);
        return w;
      },
    ),
};
