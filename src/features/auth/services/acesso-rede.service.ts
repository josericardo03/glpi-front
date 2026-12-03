import { api } from '@/lib/api';
import { data, request, USE_MOCKS } from '@/lib/http';
import type { ID, Papel } from '@/types';

/** Resposta do login com a conta da rede (AD). Só `ATIVO` abre a sessão. */
export type ResultadoLoginRede =
  | { situacao: 'ATIVO'; accessToken: string }
  | {
      situacao: 'CADASTRO';
      token: string;
      dados: { nome: string; login: string; email: string | null; setorAd: string | null };
      departamentos: { id: ID; nome: string; sigla: string }[];
    }
  | { situacao: 'AGUARDANDO'; nome: string }
  | { situacao: 'RECUSADO'; nome: string; motivo: string | null };

type ApiLoginRede =
  | { situacao: 'ATIVO'; access_token: string }
  | {
      situacao: 'CADASTRO';
      token_cadastro: string;
      dados: { nome: string; login: string; email: string | null; setor_ad: string | null };
      departamentos: { id: number; nome: string; codigo_sigla: string }[];
    }
  | { situacao: 'AGUARDANDO'; nome: string }
  | { situacao: 'RECUSADO'; nome: string; motivo: string | null };

export interface PedidoAcessoInput {
  token: string;
  email: string;
  cargo: string;
  departamentoId: ID | null;
  motivo: string;
}

export interface PedidoAcesso {
  id: ID;
  nome: string;
  email: string;
  cargo: string;
  login: string | null;
  motivo: string | null;
  setor: string | null;
  pedidoEm: string;
}

export type DecisaoAcesso = { decisao: 'APROVAR'; perfil: Exclude<Papel, never> } | { decisao: 'RECUSAR'; motivo: string };

export const acessoRedeService = {
  /** No modo de demonstração (mocks) não há AD. */
  habilitado: () =>
    request<boolean>(
      async () => (await data(api.get<{ habilitado: boolean }>('/auth/ad'))).habilitado,
      () => false,
    ),

  entrar: (login: string, senha: string) =>
    request<ResultadoLoginRede>(
      async () => {
        const r = await data(api.post<ApiLoginRede>('/auth/ad/login', { login: login.trim(), senha }));
        switch (r.situacao) {
          case 'ATIVO':
            return { situacao: 'ATIVO', accessToken: r.access_token };
          case 'CADASTRO':
            return {
              situacao: 'CADASTRO',
              token: r.token_cadastro,
              dados: { nome: r.dados.nome, login: r.dados.login, email: r.dados.email, setorAd: r.dados.setor_ad },
              departamentos: r.departamentos.map((d) => ({ id: d.id, nome: d.nome, sigla: d.codigo_sigla })),
            };
          default:
            return r;
        }
      },
      () => {
        throw new Error('O login com a conta da rede não está disponível no modo de demonstração.');
      },
    ),

  pedir: (input: PedidoAcessoInput) =>
    request<{ nome: string }>(
      () =>
        data(
          api.post<{ nome: string }>('/auth/ad/pedido', {
            token_cadastro: input.token,
            email: input.email.trim(),
            cargo: input.cargo.trim(),
            ...(input.departamentoId && { id_departamento: input.departamentoId }),
            ...(input.motivo.trim() && { motivo: input.motivo.trim() }),
          }),
        ),
      () => ({ nome: '' }),
    ),

  pedidos: () =>
    request<PedidoAcesso[]>(
      async () => {
        type Api = { id: number; nome: string; email: string; cargo: string; login_ad: string | null; pedido_motivo: string | null; data_cadastro: string; departamento: { nome: string } | null };
        return (await data(api.get<Api[]>('/admin/acessos'))).map((p) => ({
          id: p.id,
          nome: p.nome,
          email: p.email,
          cargo: p.cargo,
          login: p.login_ad,
          motivo: p.pedido_motivo,
          setor: p.departamento?.nome ?? null,
          pedidoEm: p.data_cadastro,
        }));
      },
      () => [],
    ),

  decidir: (id: ID, input: DecisaoAcesso) =>
    request<unknown>(
      () => data(api.post(`/admin/acessos/${id}`, input)),
      () => null,
    ),
};

export const loginRedeDisponivel = !USE_MOCKS;
