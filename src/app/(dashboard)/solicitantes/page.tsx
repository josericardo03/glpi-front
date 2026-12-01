import type { Metadata } from 'next';
import { SolicitantesView } from '@/features/solicitantes/components/solicitantes-view';

export const metadata: Metadata = { title: 'Solicitantes' };

export default function SolicitantesPage() {
  return <SolicitantesView />;
}
