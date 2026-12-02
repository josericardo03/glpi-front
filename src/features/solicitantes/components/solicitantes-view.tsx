'use client';

import { useMemo, useState } from 'react';
import { Download, Pencil, UserPlus } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Field,
  FilterBar,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  Tabs,
  useToast,
  UserCell,
  type Column,
} from '@/components/ui';
import { useAjustarPagina, useDebounce, useFilters } from '@/hooks/use-filters';
import { getErrorMessage } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import type { Solicitante, SolicitanteFiltros, TipoSolicitante } from '@/types';
import { formatCpf, TIPO_SOLICITANTE, TIPOS_SOLICITANTE } from '../solicitante-meta';
import { solicitantesService } from '../solicitantes.service';
import { useSolicitantes } from '../use-solicitantes';
import { SincronizarAd } from './sincronizar-ad';
import { useAuth } from '@/features/auth/auth-provider';
import { SolicitanteModal } from './solicitante-modal';

const ABAS: { value: TipoSolicitante | ''; label: string }[] = [
  { value: '', label: 'Todos' },
  ...TIPOS_SOLICITANTE.map((value) => ({ value, label: TIPO_SOLICITANTE[value].label })),
];
const STATUS = [
  { value: 'ATIVO', label: 'Ativos' },
  { value: 'INATIVO', label: 'Inativos' },
];
const INITIAL: SolicitanteFiltros = { page: 1, pageSize: 10, search: '', tipo: '', status: '' };

export function SolicitantesView() {
  const { filters, setFilter, reset } = useFilters(INITIAL);
  const search = useDebounce(filters.search);
  const { page = 1, pageSize = 10 } = filters;
  const consulta = { ...filters, search };
  const { data: pagina, isLoading, isError, error, refetch } = useSolicitantes(consulta);
  useAjustarPagina(pagina, (p) => setFilter('page', p));
  const [editando, setEditando] = useState<Solicitante | 'novo' | null>(null);
  const [exportando, setExportando] = useState(false);
  const toast = useToast();
  const { hasRole } = useAuth();

  const columns = useMemo<Column<Solicitante>[]>(
    () => [
      { key: 'nome', header: 'Nome', cell: (s) => <UserCell name={s.nome} subtitle={[s.login, s.email].filter(Boolean).join(' · ') || 'Sem e-mail'} /> },
      { key: 'tipo', header: 'Tipo', cell: (s) => <Badge tone={TIPO_SOLICITANTE[s.tipo].tone}>{TIPO_SOLICITANTE[s.tipo].label}</Badge> },
      { key: 'cpf', header: 'CPF', cell: (s) => <span className="whitespace-nowrap font-mono text-sm">{s.cpf ? formatCpf(s.cpf) : '—'}</span> },
      { key: 'setor', header: 'Setor', cell: (s) => s.departamentoNome ?? (s.setorAd ? <span title="Como está no AD; não corresponde a um departamento cadastrado">{s.setorAd} <span className="text-xs text-brand-muted">(AD)</span></span> : '—') },
      { key: 'status', header: 'Status', cell: (s) => <Badge tone={s.status === 'ATIVO' ? 'success' : 'neutral'} dot>{s.status === 'ATIVO' ? 'Ativo' : 'Inativo'}</Badge> },
      {
        key: 'acoes',
        header: <span className="sr-only">Ações</span>,
        align: 'right',
        cell: (s) => (
          <Button variant="ghost" size="icon" onClick={() => setEditando(s)} aria-label={s.tipo === 'INTERNO' ? `Ver ${s.nome}` : `Editar ${s.nome}`}>
            <Pencil className="h-4 w-4" />
          </Button>
        ),
      },
    ],
    [],
  );

  async function exportar() {
    setExportando(true);
    try {
      exportCsv('solicitantes', await solicitantesService.exportar(consulta), [
        { header: 'Nome', value: (s) => s.nome },
        { header: 'Tipo', value: (s) => TIPO_SOLICITANTE[s.tipo].label },
        { header: 'CPF', value: (s) => (s.cpf ? formatCpf(s.cpf) : '') },
        { header: 'E-mail', value: (s) => s.email },
        { header: 'Login', value: (s) => s.login },
        { header: 'Setor', value: (s) => s.departamentoNome ?? s.setorAd },
        { header: 'Status', value: (s) => (s.status === 'ATIVO' ? 'Ativo' : 'Inativo') },
      ]);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setExportando(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Solicitantes"
        description="Pessoas atendidas pelos chamados. Elas não acessam o sistema. Os usuários internos vêm do AD."
        actions={
          <>
            {hasRole('ADMIN') && <SincronizarAd />}
            <Button size="lg" icon={<UserPlus className="h-4 w-4" />} onClick={() => setEditando('novo')}>
              Novo solicitante
            </Button>
          </>
        }
      />

      <Tabs variant="pills" className="mb-4" aria-label="Tipo de solicitante" value={filters.tipo ?? ''} onChange={(v) => setFilter('tipo', v)} items={ABAS} />

      <FilterBar
        actions={
          <>
            <Button variant="ghost" onClick={reset}>Limpar</Button>
            <Button variant="outline" icon={<Download className="h-4 w-4" />} disabled={!pagina?.total || exportando} loading={exportando} onClick={exportar}>
              CSV
            </Button>
          </>
        }
      >
        <Field label="Buscar">{(id) => <SearchInput id={id} placeholder="Nome, login, CPF ou e-mail" value={filters.search} onChange={(e) => setFilter('search', e.target.value)} />}</Field>
        <Field label="Status">
          {(id) => <Select id={id} placeholder="Todos" options={STATUS} value={filters.status} onChange={(e) => setFilter('status', e.target.value as SolicitanteFiltros['status'])} />}
        </Field>
      </FilterBar>

      {isError ? (
        <ErrorState message={getErrorMessage(error)} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={pagina?.data}
          loading={isLoading}
          caption="Solicitantes cadastrados"
          rowKey={(s) => s.id}
          rowClassName={(s) => (s.status === 'INATIVO' ? 'opacity-60' : undefined)}
          emptyMessage="Nenhum solicitante encontrado."
          footer={pagina && <Pagination page={page} pageSize={pageSize} total={pagina.total} onPageChange={(p) => setFilter('page', p)} label="solicitantes" />}
        />
      )}

      <SolicitanteModal open={editando !== null} solicitante={editando === 'novo' ? null : editando} onClose={() => setEditando(null)} />
    </>
  );
}
