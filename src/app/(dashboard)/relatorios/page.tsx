import type { Metadata } from 'next';
import { RelatorioView } from '@/features/relatorios/components/relatorio-view';

export const metadata: Metadata = { title: 'Relatórios' };

export default function RelatoriosPage() {
  return <RelatorioView />;
}
