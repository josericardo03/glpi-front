'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useApiMutation } from '@/hooks/use-api-mutation';
import type { ID, SolicitanteFiltros, SolicitanteInput } from '@/types';
import { solicitantesService } from './solicitantes.service';

export const solicitantesKeys = {
  all: ['solicitantes'] as const,
  ad: ['solicitantes-ad'] as const,
  pagina: (f: SolicitanteFiltros) => ['solicitantes', f] as const,
};

export const useSolicitantes = (f: SolicitanteFiltros, enabled = true) =>
  useQuery({ queryKey: solicitantesKeys.pagina(f), queryFn: () => solicitantesService.pagina(f), placeholderData: keepPreviousData, enabled });

export const useSituacaoAd = (enabled = true) =>
  useQuery({ queryKey: solicitantesKeys.ad, queryFn: solicitantesService.situacaoAd, enabled, refetchInterval: (q) => (q.state.data?.sincronizando ? 5000 : false) });

export function useSincronizarAd() {
  return useApiMutation({
    mutationFn: () => solicitantesService.sincronizarAd(),
    invalidate: [solicitantesKeys.all, solicitantesKeys.ad],
    successMessage: (r) => `AD sincronizado: ${r.criados} novos, ${r.atualizados} atualizados, ${r.inativados} inativados.`,
  });
}

/** Cria (sem `id`) ou atualiza. */
export function useSalvarSolicitante() {
  return useApiMutation({
    mutationFn: ({ id, input }: { id?: ID; input: SolicitanteInput }) =>
      id ? solicitantesService.atualizar(id, input) : solicitantesService.criar(input),
    invalidate: [solicitantesKeys.all],
    successMessage: (s, { id }) => (id ? `Cadastro de ${s.nome} atualizado.` : `${s.nome} cadastrado.`),
  });
}
