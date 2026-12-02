import { api } from '@/lib/api';
import type { ApiSolicitante } from '@/lib/backend/types';
import { data, getAll, getPagina, matches, paginate, request, TETO_PAGINA } from '@/lib/http';
import { uid } from '@/lib/utils';
import * as db from '@/mocks/db';
import type { ID, Paginated, Solicitante, SolicitanteFiltros, SolicitanteInput } from '@/types';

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

/** Dados do interno vêm do AD: dele só se altera o status. */
const corpoEdicao = (i: SolicitanteInput) => (i.tipo === 'INTERNO' ? { status: i.status } : corpo(i));

function filtrarMock(f: SolicitanteFiltros) {
  const digitos = f.search?.replace(/\D/g, '');
  return db.solicitantes
    .filter(
      (s) =>
        (matches(s.nome, f.search) || matches(s.email ?? '', f.search) || (!!digitos && !!s.cpf?.includes(digitos))) &&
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
  };
}

export const solicitantesService = {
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
