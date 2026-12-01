'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Unlink } from 'lucide-react';
import { Button, Field, Input } from '@/components/ui';
import type { ChamadoDetalhe } from '@/types';
import { useVincularRedmine } from '../hooks/use-chamados';

/** Vínculo opcional com um chamado do Redmine. Só a equipe técnica altera. */
export function RedmineTab({ chamado, podeEditar }: { chamado: ChamadoDetalhe; podeEditar: boolean }) {
  const { redmine } = chamado;
  const atual = redmine ? (redmine.url ?? String(redmine.numero)) : '';
  const [referencia, setReferencia] = useState(atual);
  const vincular = useVincularRedmine(chamado.id);
  useEffect(() => setReferencia(atual), [atual]);

  const texto = referencia.trim();
  const valida = /^#?\d+$/.test(texto) || /^https?:\/\/\S+\/issues\/\d+/i.test(texto);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (valida) vincular.mutate(texto);
  }

  return (
    <div className="space-y-5">
      {redmine ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-brand-border bg-slate-50 p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-muted">Chamado no Redmine</p>
            <p className="text-lg font-bold text-brand-darker">#{redmine.numero}</p>
          </div>
          {redmine.link ? (
            <a href={redmine.link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-primary hover:underline">
              <ExternalLink className="h-4 w-4" aria-hidden /> Abrir no Redmine
            </a>
          ) : (
            <p className="max-w-xs text-xs text-brand-muted">Para abrir direto daqui, vincule colando o link completo do chamado.</p>
          )}
        </div>
      ) : (
        <p className="text-sm text-brand-muted">Este chamado não está vinculado ao Redmine.</p>
      )}

      {podeEditar && (
        <form onSubmit={onSubmit} noValidate className="space-y-3">
          <Field
            label={redmine ? 'Alterar vínculo' : 'Vincular chamado do Redmine'}
            hint="Cole o link do chamado (…/issues/1234) ou digite só o número."
            error={texto && !valida ? 'Informe o número ou o link do chamado.' : undefined}
          >
            {(id) => <Input id={id} maxLength={500} autoComplete="off" value={referencia} onChange={(e) => setReferencia(e.target.value)} />}
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={!valida || texto === atual} loading={vincular.isPending}>Salvar vínculo</Button>
            {redmine && (
              <Button variant="ghost" icon={<Unlink className="h-4 w-4" />} disabled={vincular.isPending} onClick={() => vincular.mutate(null)}>
                Remover vínculo
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
