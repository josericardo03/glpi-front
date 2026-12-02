'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, Field, Input, Modal, Select } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-provider';
import { useDepartamentoOptions } from '@/features/cadastros/use-cadastros';
import { semErros } from '@/lib/validation';
import type { Solicitante, SolicitanteInput, TipoSolicitante } from '@/types';
import { formatCpf, TIPO_SOLICITANTE, TIPOS_CADASTRAVEIS, validarSolicitante } from '../solicitante-meta';
import { useSalvarSolicitante } from '../use-solicitantes';

const OPCOES_TIPO = TIPOS_CADASTRAVEIS.map((value) => ({ value, label: TIPO_SOLICITANTE[value].label }));
const OPCAO_INTERNO = [{ value: 'INTERNO', label: TIPO_SOLICITANTE.INTERNO.label }];
const STATUS = [
  { value: 'ATIVO', label: 'Ativo' },
  { value: 'INATIVO', label: 'Inativo' },
];

interface Props {
  open: boolean;
  /** Registro em edição; ausente para um cadastro novo. */
  solicitante?: Solicitante | null;
  /** Valores iniciais de um cadastro novo (ex.: o nome já digitado na busca). */
  inicial?: Partial<SolicitanteInput>;
  onClose: () => void;
  onSaved?: (s: Solicitante) => void;
}

const vazio: SolicitanteInput = { tipo: 'EXTERNO', nome: '', cpf: '', email: '', departamentoId: null };

export function SolicitanteModal({ open, solicitante, inicial, onClose, onSaved }: Props) {
  const { hasRole } = useAuth();
  const departamentos = useDepartamentoOptions();
  const salvar = useSalvarSolicitante();
  const [form, setForm] = useState<SolicitanteInput>(vazio);
  const [tocado, setTocado] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTocado(false);
    setForm(
      solicitante
        ? {
            tipo: solicitante.tipo,
            nome: solicitante.nome,
            cpf: formatCpf(solicitante.cpf),
            email: solicitante.email ?? '',
            departamentoId: solicitante.departamentoId,
            status: solicitante.status,
          }
        : { ...vazio, ...inicial },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- o formulário só é preenchido ao abrir ou trocar de registro
  }, [open, solicitante?.id]);

  const erros = validarSolicitante(form);
  const mostrar = (campo: keyof typeof erros) => (tocado ? erros[campo] : undefined);
  const obrigatorio = form.tipo !== 'INTERNO';
  /** Vindo do AD: dados só para leitura. */
  const interno = solicitante?.tipo === 'INTERNO';

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // O modal pode estar dentro do formulário de abertura de chamado: o envio não pode chegar lá.
    e.stopPropagation();
    setTocado(true);
    if (!semErros(erros)) return;
    salvar.mutate(
      { id: solicitante?.id, input: form },
      {
        onSuccess: (s) => {
          onSaved?.(s);
          onClose();
        },
      },
    );
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={interno ? 'Usuário interno' : solicitante ? 'Editar solicitante' : 'Novo solicitante'}
      description={interno ? `Dados trazidos do AD${solicitante?.login ? ` (login ${solicitante.login})` : ''}. Aqui o gestor só define o setor, quando o AD não informa.` : 'O solicitante é a pessoa atendida. Ele não recebe senha nem acessa o sistema. Usuários internos vêm do AD.'}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          {(!interno || hasRole('GESTOR')) && <Button type="submit" form="form-solicitante" loading={salvar.isPending}>Salvar</Button>}
        </>
      }
    >
      <form id="form-solicitante" onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Tipo de cadastro" required hint={TIPO_SOLICITANTE[form.tipo].descricao} className="sm:col-span-2">
          {(id) => <Select id={id} options={interno ? OPCAO_INTERNO : OPCOES_TIPO} disabled={interno} value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value as TipoSolicitante })} />}
        </Field>
        <Field label="Nome completo" required error={mostrar('nome')} className="sm:col-span-2">
          {(id) => <Input id={id} maxLength={150} autoComplete="off" disabled={interno} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} />}
        </Field>
        <Field label="CPF" required={obrigatorio} error={mostrar('cpf')}>
          {(id) => <Input id={id} inputMode="numeric" autoComplete="off" disabled={interno} placeholder="000.000.000-00" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: formatCpf(e.target.value) })} />}
        </Field>
        <Field label="E-mail" required={obrigatorio} error={mostrar('email')}>
          {(id) => <Input id={id} type="email" maxLength={150} autoComplete="off" disabled={interno} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />}
        </Field>
        {form.tipo !== 'EXTERNO' && (
          <Field label="Setor" required={form.tipo === 'INTERNO_SEM_CADASTRO'} error={mostrar('departamentoId')} hint={interno && solicitante?.setorAd ? `No AD: ${solicitante.setorAd}` : 'Os setores são os departamentos cadastrados.'}>
            {(id) => <Select id={id} placeholder="Selecione..." options={departamentos} disabled={interno && !hasRole('GESTOR')} value={form.departamentoId ?? ''} onChange={(e) => setForm({ ...form, departamentoId: e.target.value ? Number(e.target.value) : null })} />}
          </Field>
        )}
        {solicitante && hasRole('GESTOR') && !interno && (
          <Field label="Status" hint="Inativos não aparecem na abertura de chamados.">
            {(id) => <Select id={id} options={STATUS} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as 'ATIVO' | 'INATIVO' })} />}
          </Field>
        )}
      </form>
    </Modal>
  );
}
