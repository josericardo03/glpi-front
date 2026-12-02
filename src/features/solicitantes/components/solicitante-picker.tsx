'use client';

import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { Badge, Button, Field, SearchInput } from '@/components/ui';
import { useDebounce } from '@/hooks/use-filters';
import { getErrorMessage } from '@/lib/api';
import type { Solicitante } from '@/types';
import { formatCpf, TIPO_SOLICITANTE } from '../solicitante-meta';
import { useSolicitantes } from '../use-solicitantes';
import { SolicitanteModal } from './solicitante-modal';

interface Props {
  value: Solicitante | null;
  onChange: (s: Solicitante | null) => void;
  error?: string;
}

/** Escolhe a pessoa atendida pelo chamado, buscando no cadastro ou fazendo um mini cadastro na hora. */
export function SolicitantePicker({ value, onChange, error }: Props) {
  const [busca, setBusca] = useState('');
  const [cadastrando, setCadastrando] = useState(false);
  const termo = useDebounce(busca.trim());
  const { data, isFetching, isError, error: erroBusca } = useSolicitantes({ search: termo, status: 'ATIVO', page: 1, pageSize: 6 }, !value && termo.length >= 2);
  const resultados = termo.length >= 2 ? (data?.data ?? []) : [];
  // Número digitado vira CPF; texto vira nome do novo cadastro.
  const inicial = /^[\d.\- ]+$/.test(busca) ? { cpf: formatCpf(busca) } : { nome: busca.trim() };

  if (value) {
    return (
      <Field label="Solicitante" required error={error}>
        {(id) => (
          <div id={id} className="rounded-md border border-brand-border bg-slate-50 p-3">
            <p className="text-sm font-semibold text-brand-darker">{value.nome}</p>
            <p className="truncate text-xs text-brand-muted">{[value.login, value.email, value.departamentoNome ?? value.setorAd].filter(Boolean).join(' · ') || 'Sem e-mail informado'}</p>
            <div className="mt-2 flex items-center justify-between gap-2">
              <Badge tone={TIPO_SOLICITANTE[value.tipo].tone}>{TIPO_SOLICITANTE[value.tipo].label}</Badge>
              <Button variant="ghost" size="sm" onClick={() => onChange(null)}>Trocar</Button>
            </div>
          </div>
        )}
      </Field>
    );
  }

  return (
    <div className="space-y-2">
      <Field label="Solicitante" required error={error} hint="Pessoa atendida. Busque por nome, login de rede, CPF ou e-mail. Os internos vêm do AD.">
        {(id) => (
          <SearchInput
            id={id}
            placeholder="Digite ao menos 2 caracteres"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            // Enter na busca não pode abrir o chamado.
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          />
        )}
      </Field>
      {termo.length >= 2 && (
        <div aria-live="polite">
          {isError ? (
            <p role="alert" className="text-xs text-status-critica">{getErrorMessage(erroBusca)}</p>
          ) : !resultados.length ? (
            <p className="text-xs text-brand-muted">{isFetching ? 'Buscando...' : 'Ninguém encontrado. Externos e internos sem cadastro podem ser cadastrados abaixo.'}</p>
          ) : (
            <ul className="divide-y divide-brand-border overflow-hidden rounded-md border border-brand-border">
              {resultados.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="w-full px-3 py-2 text-left hover:bg-slate-50 focus-visible:bg-slate-100 focus-visible:outline-none"
                    onClick={() => {
                      onChange(s);
                      setBusca('');
                    }}
                  >
                    <span className="block text-sm font-semibold text-brand-darker">{s.nome}</span>
                    <span className="block truncate text-xs text-brand-muted">
                      {[TIPO_SOLICITANTE[s.tipo].label, s.login, s.cpf && formatCpf(s.cpf), s.departamentoNome ?? s.setorAd, s.email].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {(data?.total ?? 0) > resultados.length && <p className="mt-1 text-xs text-brand-muted">Há mais resultados: refine a busca.</p>}
        </div>
      )}
      <Button variant="outline" size="sm" className="w-full" icon={<UserPlus className="h-4 w-4" />} onClick={() => setCadastrando(true)}>
        Cadastrar novo solicitante
      </Button>
      <SolicitanteModal open={cadastrando} inicial={inicial} onClose={() => setCadastrando(false)} onSaved={onChange} />
    </div>
  );
}
