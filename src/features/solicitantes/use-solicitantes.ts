'use client';

import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useApiMutation } from '@/hooks/use-api-mutation';
import type { ID, SolicitanteFiltros, SolicitanteInput } from '@/types';
import { solicitantesService } from './solicitantes.service';

export const solicitantesKeys = {
  all: ['solicitantes'] as const,
  pagina: (f: SolicitanteFiltros) => ['solicitantes', f] as const,
};

export const useSolicitantes = (f: SolicitanteFiltros, enabled = true) =>
  useQuery({ queryKey: solicitantesKeys.pagina(f), queryFn: () => solicitantesService.pagina(f), placeholderData: keepPreviousData, enabled });

/** Cria (sem `id`) ou atualiza. */
export function useSalvarSolicitante() {
  return useApiMutation({
    mutationFn: ({ id, input }: { id?: ID; input: SolicitanteInput }) =>
      id ? solicitantesService.atualizar(id, input) : solicitantesService.criar(input),
    invalidate: [solicitantesKeys.all],
    successMessage: (s, { id }) => (id ? `Cadastro de ${s.nome} atualizado.` : `${s.nome} cadastrado.`),
  });
}
