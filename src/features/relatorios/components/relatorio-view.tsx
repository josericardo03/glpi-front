'use client';

import { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Download, FileDown, RotateCcw, X } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  Checkbox,
  DataTable,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Pagination,
  SearchInput,
  Select,
  StackedBarChart,
  StatCard,
  type Column,
} from '@/components/ui';
import { getErrorMessage } from '@/lib/api';
import { exportCsv } from '@/lib/csv';
import { formatDate, formatDateTime, formatMinutes, formatNumber } from '@/lib/format';
import { useDebounce } from '@/hooks/use-filters';
import { useAuth } from '@/features/auth/auth-provider';
import { useCategoriaOptions, useDepartamentoOptions, useGrupoOptions, useTecnicoOptions } from '@/features/cadastros/use-cadastros';
import { PRIORIDADE_OPTIONS, PriorityBadge, STATUS_META, StatusBadge } from '@/features/chamados/components/chamado-badges';
import { useTenant } from '@/features/dashboard/use-dashboard';
import { useSolicitantes } from '@/features/solicitantes/use-solicitantes';
import type { Prioridade, TipoChamado } from '@/types';
import { relatorioService, type ChamadoRelatorio, type FiltrosRelatorio, type LinhaRelatorio } from '../relatorio.service';

// ---------- período ----------
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Atalho = 'mes' | 'mes-anterior' | '30d' | '90d' | 'ano' | 'livre';
const ATALHOS: { value: Atalho; label: string }[] = [
  { value: 'mes', label: 'Este mês' },
  { value: 'mes-anterior', label: 'Mês passado' },
  { value: '30d', label: 'Últimos 30 dias' },
  { value: '90d', label: 'Últimos 90 dias' },
  { value: 'ano', label: 'Este ano' },
  { value: 'livre', label: 'Escolher datas' },
];

function intervalo(a: Exclude<Atalho, 'livre'>): { de: string; ate: string } {
  const hoje = new Date();
  const y = hoje.getFullYear();
  const m = hoje.getMonth();
  switch (a) {
    case 'mes':
      return { de: iso(new Date(y, m, 1)), ate: iso(hoje) };
    case 'mes-anterior':
      return { de: iso(new Date(y, m - 1, 1)), ate: iso(new Date(y, m, 0)) };
    case '30d':
      return { de: iso(new Date(y, m, hoje.getDate() - 29)), ate: iso(hoje) };
    case '90d':
      return { de: iso(new Date(y, m, hoje.getDate() - 89)), ate: iso(hoje) };
    case 'ano':
      return { de: iso(new Date(y, 0, 1)), ate: iso(hoje) };
  }
}

const INICIAL: FiltrosRelatorio = {
  ...intervalo('mes'),
  status: '',
  prioridade: '',
  tipo: '',
  tecnico: '',
  solicitante: null,
  setor: '',
  grupo: '',
  categoria: '',
};

const STATUS_FILTRO = [
  { value: 'NOVO,EM_ATENDIMENTO,PENDENTE', label: 'Ainda em aberto' },
  { value: 'RESOLVIDO,CONCLUIDO', label: 'Resolvidos ou concluídos' },
  ...(Object.keys(STATUS_META) as (keyof typeof STATUS_META)[]).map((s) => ({ value: s, label: STATUS_META[s].label })),
];
const TIPO_OPTIONS = [
  { value: 'INCIDENTE', label: 'Incidente' },
  { value: 'REQUISICAO', label: 'Requisição' },
];

// ---------- seções ----------
type Secao = 'tecnico' | 'solicitante' | 'setor' | 'assunto' | 'grupo' | 'lista';
const SECOES: { value: Secao; label: string }[] = [
  { value: 'tecnico', label: 'Por técnico' },
  { value: 'solicitante', label: 'Por solicitante' },
  { value: 'setor', label: 'Por setor' },
  { value: 'assunto', label: 'Por assunto' },
  { value: 'grupo', label: 'Por grupo' },
  { value: 'lista', label: 'Lista de chamados' },
];

const pct = (v: number | null) => (v === null ? '—' : `${formatNumber(v)}%`);
const tempo = (v: number | null) => (v === null ? '—' : formatMinutes(v));
const SERIES = [
  { key: 'abertos', label: 'Abertos', className: 'bg-brand-darker' },
  { key: 'resolvidos', label: 'Resolvidos', className: 'bg-slate-300' },
];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** "2026-03" vira "mar/26"; "2026-03-05" vira "05/03". */
const rotulo = (p: string) => (p.length === 7 ? `${MESES[Number(p.slice(5, 7)) - 1]}/${p.slice(2, 4)}` : `${p.slice(8, 10)}/${p.slice(5, 7)}`);
const POR_PAGINA = 25;
const LINHAS_RESUMIDAS = 10;

function metricasColumns(primeira: string, comDetalhe?: string): Column<LinhaRelatorio>[] {
  return [
    {
      key: 'nome',
      header: primeira,
      cell: (r) => (
        <div className="min-w-0">
          <p className={r.id === null ? 'italic text-brand-muted' : 'font-semibold text-brand-darker'}>{r.nome}</p>
          {comDetalhe && r.detalhe && <p className="truncate text-xs text-brand-muted">{r.detalhe}</p>}
        </div>
      ),
    },
    { key: 'total', header: 'Chamados', align: 'right', cell: (r) => <strong>{formatNumber(r.total)}</strong> },
    { key: 'resolvidos', header: 'Resolvidos', align: 'right', cell: (r) => formatNumber(r.resolvidos) },
    { key: 'aberto', header: 'Em aberto', align: 'right', cell: (r) => formatNumber(r.emAberto) },
    { key: 'tma', header: 'Tempo médio', align: 'right', cell: (r) => tempo(r.tmaMin) },
    { key: 'sla', header: 'No prazo', align: 'right', cell: (r) => pct(r.slaPct) },
    { key: 'vencidos', header: 'Prazo vencido', align: 'right', cell: (r) => formatNumber(r.slaVencidos) },
    { key: 'reabertos', header: 'Reabertos', align: 'right', cell: (r) => formatNumber(r.reabertos) },
  ];
}

const chamadoColumns: Column<ChamadoRelatorio>[] = [
  { key: 'id', header: '#', cell: (c) => <span className="font-mono text-xs">#{c.id}</span> },
  {
    key: 'titulo',
    header: 'Chamado',
    cell: (c) => (
      <div className="min-w-0 max-w-[320px]">
        <p className="truncate font-semibold text-brand-darker print:whitespace-normal">{c.titulo}</p>
        <p className="truncate text-xs text-brand-muted print:whitespace-normal">{c.assunto}</p>
      </div>
    ),
  },
  { key: 'solicitante', header: 'Solicitante', cell: (c) => <div className="text-sm">{c.solicitante ?? '—'}{c.setor && <p className="text-xs text-brand-muted">{c.setor}</p>}</div> },
  { key: 'tecnico', header: 'Técnico', cell: (c) => c.tecnico ?? <span className="italic text-brand-muted">Sem técnico</span> },
  { key: 'prioridade', header: 'Prioridade', cell: (c) => <PriorityBadge prioridade={c.prioridade} variant="inline" /> },
  {
    key: 'status',
    header: 'Status',
    cell: (c) => (
      <div className="flex flex-wrap items-center gap-1">
        <StatusBadge status={c.status} />
        {c.reaberto && <Badge tone="warning">Reaberto</Badge>}
        {c.slaVencido && <Badge tone="danger">Prazo vencido</Badge>}
      </div>
    ),
  },
  { key: 'aberto', header: 'Aberto em', cell: (c) => <span className="whitespace-nowrap text-xs">{formatDateTime(c.abertoEm)}</span> },
  { key: 'tempo', header: 'Tempo até resolver', align: 'right', cell: (c) => tempo(c.minutos) },
];

/** Relatório de chamados com filtros por pessoa, setor e assunto, pronto para imprimir ou salvar em PDF. */
export function RelatorioView() {
  const { user } = useAuth();
  const tenant = useTenant();
  const [atalho, setAtalho] = useState<Atalho>('mes');
  const [f, setF] = useState<FiltrosRelatorio>(INICIAL);
  const [secoes, setSecoes] = useState<Set<Secao>>(() => new Set(SECOES.map((s) => s.value)));
  const [pagina, setPagina] = useState(1);
  const [imprimindo, setImprimindo] = useState(false);

  const tecnicos = useTecnicoOptions();
  const setores = useDepartamentoOptions();
  const grupos = useGrupoOptions();
  const assuntos = useCategoriaOptions();

  const periodoValido = Boolean(f.de && f.ate && f.de <= f.ate);
  const rel = useQuery({
    queryKey: ['relatorios', 'chamados', f],
    queryFn: () => relatorioService.chamados(f),
    enabled: periodoValido,
    placeholderData: keepPreviousData,
  });
  const r = rel.data;

  useEffect(() => setPagina(1), [f]);

  // Na impressão a lista sai inteira; na tela, em páginas.
  useEffect(() => {
    if (!imprimindo) return;
    const fim = () => setImprimindo(false);
    window.addEventListener('afterprint', fim);
    const t = setTimeout(() => window.print(), 50);
    return () => {
      clearTimeout(t);
      window.removeEventListener('afterprint', fim);
    };
  }, [imprimindo]);

  const set = <K extends keyof FiltrosRelatorio>(k: K, v: FiltrosRelatorio[K]) => setF((atual) => ({ ...atual, [k]: v }));
  const escolherAtalho = (a: Atalho) => {
    setAtalho(a);
    if (a !== 'livre') setF((atual) => ({ ...atual, ...intervalo(a) }));
  };
  const limpar = () => {
    setAtalho('mes');
    setF({ ...INICIAL, ...intervalo('mes') });
  };
  const alternar = (s: Secao) =>
    setSecoes((atual) => {
      const novo = new Set(atual);
      if (novo.has(s)) novo.delete(s);
      else novo.add(s);
      return novo;
    });

  /** Texto dos filtros em uso, para o cabeçalho impresso e para o resumo na tela. */
  const filtrosTexto = useMemo(() => {
    const nome = (ops: { value: string | number; label: string }[], v: string) => ops.find((o) => String(o.value) === v)?.label ?? v;
    const partes: string[] = [];
    if (f.tecnico) partes.push(`Técnico: ${f.tecnico === 'sem' ? 'sem técnico atribuído' : nome(tecnicos, f.tecnico)}`);
    if (f.solicitante) partes.push(`Solicitante: ${f.solicitante.nome}`);
    if (f.setor) partes.push(`Setor: ${nome(setores, f.setor)}`);
    if (f.categoria) partes.push(`Assunto: ${nome(assuntos, f.categoria)}`);
    if (f.grupo) partes.push(`Grupo: ${nome(grupos, f.grupo)}`);
    if (f.tipo) partes.push(`Tipo: ${nome(TIPO_OPTIONS, f.tipo)}`);
    if (f.prioridade) partes.push(`Prioridade: ${nome(PRIORIDADE_OPTIONS, f.prioridade)}`);
    if (f.status) partes.push(`Status: ${nome(STATUS_FILTRO, f.status)}`);
    return partes;
  }, [f, tecnicos, setores, assuntos, grupos]);

  const exportarLista = () =>
    r &&
    exportCsv(`relatorio-chamados-${f.de}-a-${f.ate}`, r.chamados, [
      { header: 'Número', value: (c) => c.id },
      { header: 'Título', value: (c) => c.titulo },
      { header: 'Tipo', value: (c) => (c.tipo === 'INCIDENTE' ? 'Incidente' : 'Requisição') },
      { header: 'Assunto', value: (c) => c.assunto },
      { header: 'Solicitante', value: (c) => c.solicitante },
      { header: 'Setor', value: (c) => c.setor },
      { header: 'Técnico', value: (c) => c.tecnico },
      { header: 'Grupo', value: (c) => c.grupo },
      { header: 'Prioridade', value: (c) => c.prioridade },
      { header: 'Status', value: (c) => STATUS_META[c.status].label },
      { header: 'Aberto em', value: (c) => formatDateTime(c.abertoEm) },
      { header: 'Resolvido em', value: (c) => (c.resolvidoEm ? formatDateTime(c.resolvidoEm) : '') },
      { header: 'Tempo até resolver (min)', value: (c) => c.minutos },
      { header: 'Prazo vencido', value: (c) => (c.slaVencido ? 'Sim' : 'Não') },
      { header: 'Reaberto', value: (c) => (c.reaberto ? 'Sim' : 'Não') },
    ]);

  const listaPagina = r ? (imprimindo ? r.chamados : r.chamados.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA)) : undefined;

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          title="Relatórios"
          description="Chamados abertos no período. Filtre por pessoa, setor ou assunto e imprima ou salve em PDF."
          breadcrumbs={[{ label: 'Relatórios' }]}
          actions={
            <>
              <Button variant="outline" icon={<Download className="h-4 w-4" />} disabled={!r?.chamados.length} onClick={exportarLista}>
                CSV
              </Button>
              <Button icon={<FileDown className="h-4 w-4" />} disabled={!r || rel.isFetching} onClick={() => setImprimindo(true)}>
                Imprimir / PDF
              </Button>
            </>
          }
        />
      </div>

      {/* Cabeçalho que só aparece no papel. */}
      <header className="mb-5 hidden border-b-2 border-brand-darker pb-3 print:block">
        <p className="text-xs uppercase tracking-wide text-brand-muted">{tenant.data?.nome}</p>
        <h1 className="text-xl font-bold text-brand-darker">Relatório de chamados</h1>
        <p className="mt-1 text-sm">
          Chamados abertos de <strong>{formatDate(`${f.de}T12:00:00`)}</strong> a <strong>{formatDate(`${f.ate}T12:00:00`)}</strong>
        </p>
        <p className="text-sm">{filtrosTexto.length ? filtrosTexto.join(' · ') : 'Sem filtros: todos os chamados do período.'}</p>
        <p className="mt-1 text-xs text-brand-muted">
          Emitido em {formatDateTime(new Date().toISOString())}
          {user ? ` por ${user.nome}` : ''}
        </p>
      </header>

      <Card className="mb-6 print:hidden">
        <CardBody className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <Field label="Período">
              {(id) => <Select id={id} options={ATALHOS} value={atalho} onChange={(e) => escolherAtalho(e.target.value as Atalho)} />}
            </Field>
            <Field label="De" error={!periodoValido && f.de && f.ate ? 'Depois da data final.' : undefined}>
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={f.de}
                  max={f.ate || undefined}
                  onChange={(e) => {
                    setAtalho('livre');
                    set('de', e.target.value);
                  }}
                />
              )}
            </Field>
            <Field label="Até">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={f.ate}
                  min={f.de || undefined}
                  onChange={(e) => {
                    setAtalho('livre');
                    set('ate', e.target.value);
                  }}
                />
              )}
            </Field>
            <Field label="Técnico">
              {(id) => (
                <Select
                  id={id}
                  placeholder="Todos"
                  options={[{ value: 'sem', label: 'Sem técnico atribuído' }, ...tecnicos]}
                  value={f.tecnico}
                  onChange={(e) => set('tecnico', e.target.value)}
                />
              )}
            </Field>
            <FiltroSolicitante value={f.solicitante} onChange={(s) => set('solicitante', s)} />
            <Field label="Setor do solicitante" hint="Inclui os setores abaixo dele.">
              {(id) => <Select id={id} placeholder="Todos" options={setores} value={f.setor} onChange={(e) => set('setor', e.target.value)} />}
            </Field>
            <Field label="Assunto (categoria)" hint="Inclui as subcategorias.">
              {(id) => <Select id={id} placeholder="Todos" options={assuntos} value={f.categoria} onChange={(e) => set('categoria', e.target.value)} />}
            </Field>
            <Field label="Grupo de suporte">
              {(id) => <Select id={id} placeholder="Todos" options={grupos} value={f.grupo} onChange={(e) => set('grupo', e.target.value)} />}
            </Field>
            <Field label="Tipo">
              {(id) => <Select id={id} placeholder="Todos" options={TIPO_OPTIONS} value={f.tipo} onChange={(e) => set('tipo', e.target.value as TipoChamado | '')} />}
            </Field>
            <Field label="Prioridade">
              {(id) => <Select id={id} placeholder="Todas" options={PRIORIDADE_OPTIONS} value={f.prioridade} onChange={(e) => set('prioridade', e.target.value as Prioridade | '')} />}
            </Field>
            <Field label="Status">
              {(id) => <Select id={id} placeholder="Todos" options={STATUS_FILTRO} value={f.status} onChange={(e) => set('status', e.target.value)} />}
            </Field>
            <div className="flex items-end">
              <Button variant="ghost" icon={<RotateCcw className="h-4 w-4" />} onClick={limpar}>
                Limpar filtros
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-brand-border pt-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-brand-muted">Mostrar e imprimir</span>
            {SECOES.map((s) => (
              <Checkbox key={s.value} label={s.label} checked={secoes.has(s.value)} onChange={() => alternar(s.value)} />
            ))}
          </div>
        </CardBody>
      </Card>

      {rel.isError ? (
        <ErrorState message={getErrorMessage(rel.error)} onRetry={rel.refetch} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6 print:grid-cols-6 print:gap-2">
            <StatCard label="Chamados no período" value={r && formatNumber(r.totais.total)} loading={rel.isLoading} />
            <StatCard label="Resolvidos" value={r && formatNumber(r.totais.resolvidos)} loading={rel.isLoading} />
            <StatCard label="Ainda em aberto" value={r && formatNumber(r.totais.emAberto)} loading={rel.isLoading} />
            <StatCard label="Tempo médio até resolver" value={r && tempo(r.totais.tmaMin)} loading={rel.isLoading} />
            <StatCard label="Resolvidos no prazo" value={r && pct(r.totais.slaPct)} loading={rel.isLoading} />
            <StatCard label="Reabertos" value={r && formatNumber(r.totais.reabertos)} loading={rel.isLoading} />
          </div>

          <Card className="mt-6 break-inside-avoid">
            <CardHeader
              title={r?.agrupamento === 'MES' ? 'Movimento mês a mês' : 'Movimento dia a dia'}
              description="Chamados do período abertos e resolvidos em cada data"
            />
            <CardBody>
              {r && (r.volume.length ? <StackedBarChart data={r.volume.map((v) => ({ ...v, periodo: rotulo(v.periodo) }))} labelKey="periodo" series={SERIES} height={200} /> : <Vazio />)}
            </CardBody>
          </Card>

          {secoes.has('tecnico') && (
            <Tabela titulo="Por técnico" descricao="Quem atendeu os chamados do período" linhas={r?.porTecnico} carregando={rel.isLoading} colunas={metricasColumns('Técnico')} imprimindo={imprimindo}
              onEscolher={(l) => set('tecnico', l.id === null ? 'sem' : String(l.id))} />
          )}
          {secoes.has('solicitante') && (
            <Tabela titulo="Por solicitante" descricao="Quem mais abriu chamados (até 200 pessoas)" linhas={r?.porSolicitante} carregando={rel.isLoading} colunas={metricasColumns('Solicitante', 'setor')} imprimindo={imprimindo}
              onEscolher={(l) => l.id !== null && set('solicitante', { id: l.id, nome: l.nome })} />
          )}
          {secoes.has('setor') && (
            <Tabela titulo="Por setor" descricao="Setor do solicitante" linhas={r?.porSetor} carregando={rel.isLoading} colunas={metricasColumns('Setor', 'sigla')} imprimindo={imprimindo}
              onEscolher={(l) => l.id !== null && set('setor', String(l.id))} />
          )}
          {secoes.has('assunto') && (
            <Tabela titulo="Por assunto" descricao="Categoria e subcategoria do chamado: mostra onde os problemas se repetem" linhas={r?.porAssunto} carregando={rel.isLoading} colunas={metricasColumns('Assunto')} imprimindo={imprimindo}
              onEscolher={(l) => l.id !== null && set('categoria', String(l.id))} />
          )}
          {secoes.has('grupo') && (
            <Tabela titulo="Por grupo de suporte" linhas={r?.porGrupo} carregando={rel.isLoading} colunas={metricasColumns('Grupo')} imprimindo={imprimindo}
              onEscolher={(l) => l.id !== null && set('grupo', String(l.id))} />
          )}

          {secoes.has('lista') && (
            <section className="mt-6 print:break-before-page">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-brand-darker">Lista de chamados</h2>
                {r && <Badge tone="dark">{formatNumber(r.chamados.length)} {r.chamados.length === 1 ? 'chamado' : 'chamados'}</Badge>}
                {r?.listaCortada && <span className="text-xs text-amber-700">Mostrando os {formatNumber(r.chamados.length)} mais recentes. Os totais acima contam todos.</span>}
              </div>
              <DataTable
                columns={chamadoColumns}
                data={listaPagina}
                loading={rel.isLoading}
                rowKey={(c) => c.id}
                emptyMessage="Nenhum chamado com estes filtros."
                footer={
                  r && r.chamados.length > POR_PAGINA && !imprimindo ? (
                    <div className="print:hidden">
                      <Pagination page={pagina} pageSize={POR_PAGINA} total={r.chamados.length} onPageChange={setPagina} label="chamados" />
                    </div>
                  ) : undefined
                }
              />
            </section>
          )}
        </>
      )}
    </>
  );
}

function Vazio() {
  return <p className="text-sm text-brand-muted">Nenhum chamado com estes filtros.</p>;
}

/** Tabela de um agrupamento. Clicar numa linha filtra o relatório por ela (ex.: relatório só daquele técnico). */
function Tabela({
  titulo,
  descricao,
  linhas,
  carregando,
  colunas,
  imprimindo,
  onEscolher,
}: {
  titulo: string;
  descricao?: string;
  linhas: LinhaRelatorio[] | undefined;
  carregando: boolean;
  colunas: Column<LinhaRelatorio>[];
  imprimindo: boolean;
  onEscolher: (l: LinhaRelatorio) => void;
}) {
  const [todas, setTodas] = useState(false);
  const mostrar = imprimindo || todas ? linhas : linhas?.slice(0, LINHAS_RESUMIDAS);
  const sobra = (linhas?.length ?? 0) - LINHAS_RESUMIDAS;
  return (
    <Card className="mt-6 overflow-hidden print:break-inside-avoid-page">
      <CardHeader
        title={titulo}
        description={
          <>
            {descricao && `${descricao}. `}
            <span className="print:hidden">Clique numa linha para ver só ela.</span>
          </>
        }
        actions={
          sobra > 0 ? (
            <Button size="sm" variant="ghost" className="print:hidden" onClick={() => setTodas((v) => !v)}>
              {todas ? 'Mostrar menos' : `Ver todos (${linhas?.length})`}
            </Button>
          ) : undefined
        }
      />
      <DataTable
        columns={colunas}
        data={mostrar}
        loading={carregando}
        rowKey={(l) => String(l.id)}
        onRowClick={onEscolher}
        emptyMessage="Nenhum chamado com estes filtros."
        className="rounded-none border-0 shadow-none"
      />
    </Card>
  );
}

/** Busca de solicitante para filtrar o relatório pela pessoa atendida. */
function FiltroSolicitante({ value, onChange }: { value: FiltrosRelatorio['solicitante']; onChange: (s: FiltrosRelatorio['solicitante']) => void }) {
  const [busca, setBusca] = useState('');
  const termo = useDebounce(busca.trim());
  const ativo = !value && termo.length >= 2;
  const { data, isFetching } = useSolicitantes({ search: termo, status: '', page: 1, pageSize: 8 }, ativo);
  const resultados = ativo ? (data?.data ?? []) : [];

  if (value) {
    return (
      <Field label="Solicitante">
        {(id) => (
          <div id={id} className="flex h-10 items-center justify-between gap-2 rounded-md border border-brand-border bg-slate-50 px-3">
            <span className="truncate text-sm font-semibold text-brand-darker">{value.nome}</span>
            <button type="button" aria-label="Tirar o filtro de solicitante" className="text-brand-muted hover:text-brand-darker" onClick={() => onChange(null)}>
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </Field>
    );
  }
  return (
    <div className="relative">
      <Field label="Solicitante">
        {(id) => <SearchInput id={id} placeholder="Nome, login ou CPF" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()} />}
      </Field>
      {ativo && (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-md border border-brand-border bg-white py-1 shadow-lg" role="listbox" aria-label="Solicitantes encontrados">
          {resultados.length === 0 && <li className="px-3 py-2 text-sm text-brand-muted">{isFetching ? 'Buscando…' : 'Ninguém encontrado.'}</li>}
          {resultados.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left hover:bg-slate-50"
                onClick={() => {
                  onChange({ id: Number(s.id), nome: s.nome });
                  setBusca('');
                }}
              >
                <p className="text-sm font-semibold text-brand-darker">{s.nome}</p>
                <p className="truncate text-xs text-brand-muted">{[s.login, s.departamentoNome].filter(Boolean).join(' · ')}</p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

