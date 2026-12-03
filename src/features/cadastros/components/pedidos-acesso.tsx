'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, UserPlus, X } from 'lucide-react';
import { Button, Card, CardBody, CardHeader, Field, Input, Modal, Select, Textarea } from '@/components/ui';
import { useApiMutation } from '@/hooks/use-api-mutation';
import { PAPEL_LABEL } from '@/lib/backend/usuario.mapper';
import { formatDateTime } from '@/lib/format';
import type { Papel } from '@/types';
import { acessoRedeService, type PedidoAcesso } from '@/features/auth/services/acesso-rede.service';
import { cadastrosKeys } from '../use-cadastros';

const PERFIS: Papel[] = ['CRIADOR', 'TECNICO', 'GESTOR', 'ADMIN'];
const CHAVE = ['acessos-pendentes'] as const;

/** Pessoas que entraram com a conta da rede e aguardam autorização. Só aparece quando há pedidos. */
export function PedidosAcesso() {
  const { data: pedidos } = useQuery({ queryKey: CHAVE, queryFn: acessoRedeService.pedidos, refetchInterval: 60_000 });
  const [alvo, setAlvo] = useState<{ pedido: PedidoAcesso; decisao: 'APROVAR' | 'RECUSAR' } | null>(null);
  const [perfil, setPerfil] = useState<Papel>('CRIADOR');
  const [motivo, setMotivo] = useState('');
  const [cargo, setCargo] = useState('');
  const decidir = useApiMutation({
    mutationFn: () =>
      acessoRedeService.decidir(alvo!.pedido.id, alvo!.decisao === 'APROVAR' ? { decisao: 'APROVAR', perfil, ...(cargo.trim() && { cargo: cargo.trim() }) } : { decisao: 'RECUSAR', motivo: motivo.trim() }),
    invalidate: [CHAVE, cadastrosKeys.usuarios],
    successMessage: () => (alvo?.decisao === 'APROVAR' ? `Acesso de ${alvo.pedido.nome} autorizado.` : `Pedido de ${alvo?.pedido.nome} recusado.`),
    onSuccess: () => setAlvo(null),
  });

  if (!pedidos?.length) return null;

  const abrir = (pedido: PedidoAcesso, decisao: 'APROVAR' | 'RECUSAR') => {
    setPerfil('CRIADOR');
    setMotivo('');
    setCargo(pedido.cargo);
    setAlvo({ pedido, decisao });
  };
  const aprovando = alvo?.decisao === 'APROVAR';

  return (
    <>
      <Card className="mb-6 border-amber-200">
        <CardHeader
          title={`Pedidos de acesso (${pedidos.length})`}
          description="Pessoas que entraram com a conta da rede e aguardam autorização."
          icon={<UserPlus className="h-4 w-4 text-amber-600" />}
        />
        <CardBody className="divide-y divide-brand-border p-0">
          {pedidos.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-brand-darker">{p.nome}</p>
                <p className="truncate text-xs text-brand-muted">{[p.login, p.cargo, p.email, p.setor].filter(Boolean).join(' · ')}</p>
                {p.motivo && <p className="mt-1 text-xs italic text-brand-muted">“{p.motivo}”</p>}
                <p className="mt-0.5 text-[11px] text-brand-muted">Pedido em {formatDateTime(p.pedidoEm)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" icon={<Check className="h-4 w-4" />} onClick={() => abrir(p, 'APROVAR')}>Autorizar</Button>
                <Button size="sm" variant="outline" icon={<X className="h-4 w-4" />} onClick={() => abrir(p, 'RECUSAR')}>Recusar</Button>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>

      <Modal
        open={alvo !== null}
        onClose={() => setAlvo(null)}
        title={aprovando ? 'Autorizar acesso' : 'Recusar acesso'}
        description={alvo ? `${alvo.pedido.nome}${alvo.pedido.login ? ` (${alvo.pedido.login})` : ''}` : undefined}
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setAlvo(null)}>Cancelar</Button>
            <Button
              variant={aprovando ? 'primary' : 'danger'}
              loading={decidir.isPending}
              disabled={aprovando ? cargo.trim().length < 2 : motivo.trim().length < 3}
              onClick={() => decidir.mutate()}
            >
              {aprovando ? 'Autorizar' : 'Recusar'}
            </Button>
          </>
        }
      >
        {aprovando ? (
          <div className="space-y-4">
          <Field label="Cargo" required hint="Informado pela pessoa. Corrija se precisar.">
            {(id) => <Input id={id} maxLength={100} placeholder="Ex.: Analista Ambiental" value={cargo} onChange={(e) => setCargo(e.target.value)} autoFocus />}
          </Field>
          <Field label="Perfil de acesso" required hint="Criador abre chamados em nome dos solicitantes. Técnico atende. Gestor acompanha e aprova.">
            {(id) => <Select id={id} options={PERFIS.map((p) => ({ value: p, label: PAPEL_LABEL[p] }))} value={perfil} onChange={(e) => setPerfil(e.target.value as Papel)} />}
          </Field>
          </div>
        ) : (
          <Field label="Motivo" required hint="A pessoa verá este motivo ao tentar entrar.">
            {(id) => <Textarea id={id} maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
          </Field>
        )}
      </Modal>
    </>
  );
}
