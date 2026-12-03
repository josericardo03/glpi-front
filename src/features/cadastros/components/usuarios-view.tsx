'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { Download, Pencil, ShieldCheck, UserCheck, UserPlus, Users } from 'lucide-react';
import {
  Badge,
  Button,
  DataTable,
  ErrorState,
  Field,
  FilterBar,
  Input,
  Modal,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  StatCard,
  useToast,
  UserCell,
  type BadgeTone,
  type Column,
} from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useAjustarPagina, useDebounce, useFilters } from '@/hooks/use-filters';
import { getErrorMessage } from '@/lib/api';
import { PAPEL_LABEL, perfilPrincipal } from '@/lib/backend/usuario.mapper';
import { exportCsv } from '@/lib/csv';
import { formatNumber } from '@/lib/format';
import { isEmail, semErros, senhaInvalida, textoInvalido } from '@/lib/validation';
import type { Papel, StatusUsuario, Usuario, UsuarioInput } from '@/types';
import { usuariosService, type UsuarioFiltros } from '../cadastros.service';
import { PedidosAcesso } from './pedidos-acesso';
import { useCreateUsuario, useDepartamentoOptions, useUpdateUsuario, useUsuariosContagens, useUsuariosPagina } from '../use-cadastros';

const PAPEL_TONE: Record<Papel, BadgeTone> = { ADMIN: 'dark', GESTOR: 'pendente', TECNICO: 'primary', CRIADOR: 'neutral' };
const PAPEIS = (Object.keys(PAPEL_TONE) as Papel[]).map((p) => ({ value: p, label: PAPEL_LABEL[p] }));
const STATUS_USUARIO: Record<StatusUsuario, { label: string; tone: BadgeTone }> = {
  ATIVO: { label: 'Ativo', tone: 'success' },
  DESATIVADO: { label: 'Desativado', tone: 'neutral' },
  PENDENTE_CONFIRMACAO: { label: 'Aguardando autorização', tone: 'pendente' },
  RECUSADO: { label: 'Recusado', tone: 'danger' },
};
const STATUS_OPTIONS = (Object.keys(STATUS_USUARIO) as StatusUsuario[]).map((s) => ({ value: s, label: STATUS_USUARIO[s].label }));
const EMPTY: UsuarioInput = { nome: '', email: '', cargo: '', departamentoId: null, papeis: ['CRIADOR'], status: 'ATIVO', senha: '' };
const INITIAL: UsuarioFiltros = { page: 1, pageSize: 10, search: '', departamentoId: '', papel: '', status: '' };

function validar(form: UsuarioInput, novo: boolean) {
  return {
    nome: textoInvalido(form.nome, { rotulo: 'O nome' }),
    email: novo && !isEmail(form.email) ? 'Informe um e-mail válido.' : undefined,
    cargo: textoInvalido(form.cargo, { rotulo: 'O cargo' }),
    senha: novo || form.senha ? senhaInvalida(form.senha ?? '') : undefined,
  };
}

export function UsuariosView() {
  const { user, updateUser, hasRole } = useAuth();
  /** A API só aceita criar e editar usuários para o perfil ADMIN; o gestor apenas consulta a lista. */
  const podeGerir = hasRole('ADMIN');
  const { filters, setFilter, reset } = useFilters(INITIAL);
  const search = useDebounce(filters.search);
  const { page = 1, pageSize = 10, ...criterios } = filters;
  const { data: pagina, isLoading, isError, error, refetch } = useUsuariosPagina({ ...criterios, search, page, pageSize });
  useAjustarPagina(pagina, (p) => setFilter('page', p));
  const { data: contagens } = useUsuariosContagens({ ...criterios, search });
  const [exportando, setExportando] = useState(false);
  const toast = useToast();
  const departamentos = useDepartamentoOptions();
  const create = useCreateUsuario();
  const update = useUpdateUsuario();
  const [editing, setEditing] = useState<Usuario | 'new' | null>(null);
  const [form, setForm] = useState<UsuarioInput>(EMPTY);
  const [tocado, setTocado] = useState(false);

  const novo = editing === 'new';
  const erros = validar(form, novo);
  const mostrar = (campo: keyof typeof erros) => (tocado ? erros[campo] : undefined);

  function openForm(u: Usuario | 'new') {
    setEditing(u);
    setTocado(false);
    setForm(
      u === 'new'
        ? EMPTY
        : { nome: u.nome, email: u.email, cargo: u.cargo, departamentoId: u.departamentoId, papeis: [perfilPrincipal(u.papeis)], status: u.status, senha: '' },
    );
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setTocado(true);
    if (!semErros(erros)) return;
    if (novo) create.mutate(form, { onSuccess: () => setEditing(null) });
    else if (editing) {
      const { email: _email, ...alteracoes } = form;
      update.mutate(
        { id: editing.id, input: { ...alteracoes, senha: form.senha || undefined } },
        {
          onSuccess: (u) => {
            if (u.id === user?.id) updateUser(u);
            setEditing(null);
          },
        },
      );
    }
  }

  const columns = useMemo<Column<Usuario>[]>(
    () => [
      { key: 'usuario', header: 'Usuário', cell: (u) => <UserCell name={u.nome} subtitle={u.origem === 'AD' ? `${u.email} · rede: ${u.loginAd ?? '—'}` : u.email} src={u.avatarUrl} /> },
      { key: 'dep', header: 'Departamento', cell: (u) => u.departamentoNome ?? '—' },
      { key: 'cargo', header: 'Cargo', cell: (u) => <span className="text-sm">{u.cargo || '—'}</span> },
      {
        key: 'perfil',
        header: 'Perfil',
        cell: (u) => {
          const p = perfilPrincipal(u.papeis);
          return <Badge tone={PAPEL_TONE[p]}>{PAPEL_LABEL[p]}</Badge>;
        },
      },
      { key: 'status', header: 'Status', cell: (u) => <Badge tone={STATUS_USUARIO[u.status].tone} dot>{STATUS_USUARIO[u.status].label}</Badge> },
      ...(podeGerir
        ? [
            {
              key: 'acoes',
              header: <span className="sr-only">Ações</span>,
              align: 'right' as const,
              cell: (u: Usuario) => (
                <Button variant="ghost" size="icon" onClick={() => openForm(u)} aria-label={`Editar ${u.nome}`}>
                  <Pencil className="h-4 w-4" />
                </Button>
              ),
            },
          ]
        : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `openForm` só usa setters de estado (estáveis)
    [podeGerir],
  );

  async function exportar() {
    setExportando(true);
    try {
      const lista = await usuariosService.exportar({ ...criterios, search });
      exportCsv('usuarios', lista, [
        { header: 'Nome', value: (u) => u.nome },
        { header: 'E-mail', value: (u) => u.email },
        { header: 'Departamento', value: (u) => u.departamentoNome },
        { header: 'Cargo', value: (u) => u.cargo },
        { header: 'Perfil', value: (u) => PAPEL_LABEL[perfilPrincipal(u.papeis)] },
        { header: 'Status', value: (u) => STATUS_USUARIO[u.status].label },
      ]);
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setExportando(false);
    }
  }

  const editandoASiMesmo = editing !== 'new' && editing?.id === user?.id;

  return (
    <>
      <PageHeader
        title="Gestão de Usuários"
        description={podeGerir ? 'Cadastro de usuários, departamentos e perfis de acesso.' : 'Consulta de usuários, departamentos e perfis de acesso.'}
        actions={
          podeGerir ? (
            <Button size="lg" icon={<UserPlus className="h-4 w-4" />} onClick={() => openForm('new')}>
              Adicionar Usuário
            </Button>
          ) : undefined
        }
      />

      {podeGerir && <PedidosAcesso />}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <StatCard label="Usuários (filtro atual)" value={contagens && formatNumber(contagens.total)} icon={<Users className="h-5 w-5" />} tone="dark" loading={isLoading} />
        <StatCard label="Administradores" value={contagens?.administradores} icon={<ShieldCheck className="h-5 w-5" />} loading={isLoading} />
        <StatCard label="Ativos" value={contagens?.ativos} icon={<UserCheck className="h-5 w-5" />} tone="success" loading={isLoading} />
      </div>

      <FilterBar
        actions={
          <>
            <Button variant="ghost" onClick={reset}>Limpar</Button>
            <Button
              variant="outline"
              icon={<Download className="h-4 w-4" />}
              disabled={!pagina?.total || exportando}
              loading={exportando}
              onClick={exportar}
            >
              CSV
            </Button>
          </>
        }
      >
        <Field label="Buscar">{(id) => <SearchInput id={id} placeholder="Nome ou e-mail" value={filters.search} onChange={(e) => setFilter('search', e.target.value)} />}</Field>
        <Field label="Departamento">{(id) => <Select id={id} placeholder="Todos" options={departamentos} value={filters.departamentoId} onChange={(e) => setFilter('departamentoId', e.target.value ? Number(e.target.value) : '')} />}</Field>
        <Field label="Perfil">{(id) => <Select id={id} placeholder="Todos" options={PAPEIS} value={filters.papel} onChange={(e) => setFilter('papel', e.target.value as Papel | '')} />}</Field>
        <Field label="Status">
          {(id) => <Select id={id} placeholder="Todos" options={STATUS_OPTIONS} value={filters.status} onChange={(e) => setFilter('status', e.target.value as StatusUsuario | '')} />}
        </Field>
      </FilterBar>

      {isError ? (
        <ErrorState message={getErrorMessage(error)} onRetry={refetch} />
      ) : (
        <DataTable
          columns={columns}
          data={pagina?.data}
          loading={isLoading}
          caption="Usuários cadastrados"
          rowKey={(u) => u.id}
          rowClassName={(u) => (u.status === 'DESATIVADO' ? 'opacity-60' : undefined)}
          footer={pagina && <Pagination page={pagina.page} pageSize={pageSize} total={pagina.total} onPageChange={(p) => setFilter('page', p)} label="usuários" />}
        />
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={novo ? 'Novo Usuário' : 'Editar Usuário'}
        size="lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button type="submit" form="form-usuario" loading={create.isPending || update.isPending}>Salvar</Button>
          </>
        }
      >
        <form id="form-usuario" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome completo" required error={mostrar('nome')} className="sm:col-span-2">
            {(id) => <Input id={id} maxLength={100} autoComplete="off" value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />}
          </Field>
          <Field label="E-mail corporativo" required error={mostrar('email')} hint={novo ? undefined : 'O e-mail não pode ser alterado.'}>
            {(id) => <Input id={id} type="email" autoComplete="off" value={form.email} disabled={!novo} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
          </Field>
          <Field label="Cargo" required error={mostrar('cargo')}>
            {(id) => <Input id={id} maxLength={100} value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} />}
          </Field>
          <Field label="Departamento">
            {(id) => <Select id={id} placeholder="Nenhum" options={departamentos} value={form.departamentoId ?? ''} onChange={(e) => setForm({ ...form, departamentoId: e.target.value ? Number(e.target.value) : null })} />}
          </Field>
          <Field label="Status" hint={editandoASiMesmo ? 'Você não pode alterar o próprio status.' : undefined}>
            {(id) => <Select id={id} options={STATUS_OPTIONS} value={form.status} disabled={editandoASiMesmo} onChange={(e) => setForm({ ...form, status: e.target.value as StatusUsuario })} />}
          </Field>
          <Field
            label="Perfil de acesso"
            required
            hint={editandoASiMesmo ? 'Você não pode alterar o próprio perfil.' : 'Hierárquico: Administrador > Gestor > Técnico > Criador.'}
            className="sm:col-span-2"
          >
            {(id) => <Select id={id} options={PAPEIS} value={form.papeis[0]} disabled={editandoASiMesmo} onChange={(e) => setForm({ ...form, papeis: [e.target.value as Papel] })} />}
          </Field>
          {editing !== 'new' && editing?.origem === 'AD' ? (
            <p className="text-xs text-brand-muted sm:col-span-2">Entra com a conta da rede{editing.loginAd ? ` (${editing.loginAd})` : ''}: a senha é a do Windows e não é definida aqui.</p>
          ) : (
          <Field
            label={novo ? 'Senha inicial' : 'Nova senha'}
            required={novo}
            error={mostrar('senha')}
            hint={novo ? 'Mínimo de 8 caracteres.' : 'Deixe em branco para manter a senha atual.'}
            className="sm:col-span-2"
          >
            {(id) => <Input id={id} type="password" autoComplete="new-password" value={form.senha} onChange={(e) => setForm({ ...form, senha: e.target.value })} />}
          </Field>
          )}
        </form>
      </Modal>
    </>
  );
}
