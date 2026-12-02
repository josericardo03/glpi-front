import { api } from '@/lib/api';
import type { ApiSolicitante } from '@/lib/backend/types';
import { data, getAll, getPagina, matches, paginate, request, TETO_PAGINA } from '@/lib/http';
import { uid } from '@/lib/utils';
import * as db from '@/mocks/db';
import type { ID, Paginated, SituacaoAd, Solicitante, SolicitanteFiltros, SolicitanteInput } from '@/types';

export const toSolicitante = (s: ApiSolicitante): Solicitante => ({
  id: s.id,
  tipo: s.tipo,
  nome: s.nome,
  cpf: s.cpf,
  email: s.email,
  departamentoId: s.id_departamento,
  departamentoNome: s.departamento?.nome ?? null,
  status: s.status,
  origem: s.origem,
  login: s.login ?? null,
  setorAd: s.setor_ad ?? null,
});

const params = (f: SolicitanteFiltros) => ({
  ...(f.search?.trim() && { busca: f.search.trim() }),
  ...(f.tipo && { tipo: f.tipo }),
  ...(f.status && { status: f.status }),
});

/** Campo vazio vai como `null`; o setor não se aplica a quem é de fora. */
const corpo = (i: SolicitanteInput) => ({
  tipo: i.tipo,
  nome: i.nome.trim(),
  cpf: i.cpf.replace(/\D/g, '') || null,
  email: i.email.trim() || null,
  id_departamento: i.tipo === 'EXTERNO' ? null : i.departamentoId,
  ...(i.status && { status: i.status }),
});

/** Dados do interno vêm do AD: dele o gestor só define o setor. */
const corpoEdicao = (i: SolicitanteInput) => (i.tipo === 'INTERNO' ? { id_departamento: i.departamentoId } : corpo(i));

function filtrarMock(f: SolicitanteFiltros) {
  const digitos = f.search?.replace(/\D/g, '');
  return db.solicitantes
    .filter(
      (s) =>
        (matches(s.nome, f.search) || matches(s.email ?? '', f.search) || matches(s.login ?? '', f.search) || (!!digitos && !!s.cpf?.includes(digitos))) &&
        (!f.tipo || s.tipo === f.tipo) &&
        (!f.status || s.status === f.status),
    )
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

function doMock(input: SolicitanteInput, id: ID): Solicitante {
  const c = corpo(input);
  if (c.cpf && db.solicitantes.some((s) => s.cpf === c.cpf && s.id !== id)) throw new Error('Já existe um solicitante com este CPF (HTTP 409).');
  return {
    id,
    tipo: c.tipo,
    nome: c.nome,
    cpf: c.cpf,
    email: c.email,
    departamentoId: c.id_departamento,
    departamentoNome: db.departamentos.find((d) => d.id === c.id_departamento)?.nome ?? null,
    status: input.status ?? 'ATIVO',
    origem: 'MANUAL',
    login: null,
    setorAd: null,
  };
}

type ApiResultadoAd = { concluido_em: string; encontrados: number; criados: number; atualizados: number; inativados: number; ignorados: number };
const toResultado = (r: ApiResultadoAd) => ({
  concluidoEm: r.concluido_em,
  encontrados: r.encontrados,
  criados: r.criados,
  atualizados: r.atualizados,
  inativados: r.inativados,
  ignorados: r.ignorados,
});

export const solicitantesService = {
  situacaoAd: () =>
    request<SituacaoAd>(
      async () => {
        const r = await data(
          api.get<{ configurado: boolean; sincronizando: boolean; hora_automatica: number; ultima: ApiResultadoAd | null; ultimo_erro: { mensagem: string } | null }>('/solicitantes/ad'),
        );
        return {
          configurado: r.configurado,
          sincronizando: r.sincronizando,
          horaAutomatica: r.hora_automatica,
          ultima: r.ultima ? toResultado(r.ultima) : null,
          ultimoErro: r.ultimo_erro?.mensagem ?? null,
        };
      },
      () => ({ configurado: false, sincronizando: false, horaAutomatica: 2, ultima: null, ultimoErro: null }),
    ),

  sincronizarAd: () =>
    request<SituacaoAd['ultima'] & object>(
      async () => toResultado(await data(api.post<ApiResultadoAd>('/solicitantes/ad/sincronizar', {}, { timeout: 300_000 }))),
      () => ({ concluidoEm: new Date().toISOString(), encontrados: 0, criados: 0, atualizados: 0, inativados: 0, ignorados: 0 }),
    ),

  pagina: (f: SolicitanteFiltros) =>
    request<Paginated<Solicitante>>(
      async () => {
        const p = await getPagina<ApiSolicitante>('/solicitantes', params(f), f.page ?? 1, f.pageSize ?? 10);
        return { ...p, data: p.data.map(toSolicitante) };
      },
      () => paginate(filtrarMock(f), f.page, f.pageSize),
    ),

  exportar: (f: SolicitanteFiltros) =>
    request<Solicitante[]>(
      async () => (await getAll<ApiSolicitante>('/solicitantes', TETO_PAGINA.solicitantes, params(f))).map(toSolicitante),
      () => filtrarMock(f),
    ),

  criar: (input: SolicitanteInput) =>
    request<Solicitante>(
      async () => toSolicitante(await data(api.post<ApiSolicitante>('/solicitantes', corpo(input)))),
      () => {
        const novo = doMock(input, uid());
        db.solicitantes.push(novo);
        return novo;
      },
    ),

  atualizar: (id: ID, input: SolicitanteInput) =>
    request<Solicitante>(
      async () => toSolicitante(await data(api.patch<ApiSolicitante>(`/solicitantes/${id}`, corpoEdicao(input)))),
      () => {
        const i = db.solicitantes.findIndex((s) => s.id === id);
        if (i < 0) throw new Error('Solicitante não encontrado (HTTP 404).');
        db.solicitantes[i] = doMock(input, id);
        return db.solicitantes[i]!;
      },
    ),
};
