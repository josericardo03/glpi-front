'use client';

import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui';
import { formatDateTime } from '@/lib/format';
import { useSincronizarAd, useSituacaoAd } from '../use-solicitantes';

/** Botão do administrador e o resumo da última sincronização com o AD. */
export function SincronizarAd() {
  const { data: situacao } = useSituacaoAd();
  const sincronizar = useSincronizarAd();
  if (!situacao) return null;
  if (!situacao.configurado) {
    return <p className="text-xs text-brand-muted">Integração com o AD não configurada no servidor.</p>;
  }
  const ultima = situacao.ultima;
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" icon={<RefreshCw className="h-4 w-4" />} loading={sincronizar.isPending || situacao.sincronizando} onClick={() => sincronizar.mutate()}>
        Sincronizar com o AD
      </Button>
      <p className="text-right text-xs text-brand-muted">
        {ultima
          ? `Última: ${formatDateTime(ultima.concluidoEm)} · ${ultima.criados} novos, ${ultima.atualizados} atualizados, ${ultima.inativados} inativados`
          : `Automática todo dia a partir das ${String(situacao.horaAutomatica).padStart(2, '0')}h.`}
      </p>
      {situacao.ultimoErro && <p role="alert" className="max-w-sm text-right text-xs text-status-critica">Última falha: {situacao.ultimoErro}</p>}
    </div>
  );
}
