'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState, type FormEvent } from 'react';
import { Send, Tag } from 'lucide-react';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  Field,
  FileDropzone,
  Input,
  PageHeader,
  Select,
  Textarea,
  ToggleGroup,
  useToast,
} from '@/components/ui';
import { formatMinutes } from '@/lib/format';
import { useAuth } from '@/features/auth/auth-provider';
import { usePoliticasSla } from '@/features/admin/use-admin';
import { useAtivos } from '@/features/ativos/use-ativos';
import { useCategoriaOptions, useCategorias } from '@/features/cadastros/use-cadastros';
import { SolicitantePicker } from '@/features/solicitantes/components/solicitante-picker';
import type { ChamadoInput, Nivel, Origem, Solicitante, TipoChamado } from '@/types';
import { useCreateChamado, useDestinos } from '../hooks/use-chamados';
import { ANEXO_EXTENSOES, ANEXO_MAX_MB } from '../utils/anexos';
import { calcularPrioridade, categoriaAceitaTipo, politicaAplicavel } from '../utils/prioridade';
import { PRIORIDADE_META } from './chamado-badges';
import { SugestoesKb } from './sugestoes-kb';

const ORIGENS: { value: Origem; label: string }[] = [
  { value: 'TELEFONE', label: 'Telefone' },
  { value: 'PORTAL', label: 'Portal' },
  { value: 'EMAIL', label: 'E-mail' },
  { value: 'CHAT', label: 'Chat' },
];
const IMPACTOS = [
  { value: 'BAIXO', label: 'Baixo (Usuário único)' },
  { value: 'MEDIO', label: 'Médio (Departamento)' },
  { value: 'ALTO', label: 'Alto (Empresa toda)' },
];
const URGENCIAS = [
  { value: 'BAIXO', label: 'Baixa' },
  { value: 'MEDIO', label: 'Média' },
  { value: 'ALTO', label: 'Alta' },
];

const DESCRICAO_MAX = 10000;

type Errors = Partial<Record<'titulo' | 'descricao' | 'categoriaId' | 'solicitante' | 'redmine', string>>;

/** Mesmo formato aceito pela API: "1234", "#1234" ou o link .../issues/1234. */
const redmineValido = (v: string) => /^#?\d+$/.test(v) || /^https?:\/\/\S+\/issues\/\d+/i.test(v);

export function NovoChamadoForm() {
  const router = useRouter();
  const toast = useToast();
  const { user, hasRole } = useAuth();
  const create = useCreateChamado();

  const [titulo, setTitulo] = useState('');
  const [descricao, setDescricao] = useState('');
  const [tipo, setTipo] = useState<TipoChamado>('INCIDENTE');
  const categorias = useCategoriaOptions(tipo);
  const { data: todasCategorias } = useCategorias();
  const [origem, setOrigem] = useState<Origem>('PORTAL');
  const [categoriaId, setCategoriaId] = useState('');
  const [impacto, setImpacto] = useState<Nivel>('BAIXO');
  const [urgencia, setUrgencia] = useState<Nivel>('BAIXO');
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [ativoId, setAtivoId] = useState('');
  const [solicitante, setSolicitante] = useState<Solicitante | null>(null);
  const [grupoId, setGrupoId] = useState('');
  const [redmine, setRedmine] = useState('');
  const [tecnicoId, setTecnicoId] = useState('');
  const { data: destinos } = useDestinos();
  const grupoOptions = useMemo(() => (destinos?.grupos ?? []).map((g) => ({ value: String(g.id), label: g.nome })), [destinos]);
  // Com grupo, só quem é dele; sem grupo, qualquer técnico.
  const tecnicoOptions = useMemo(() => {
    const lista = grupoId ? destinos?.grupos.find((g) => g.id === Number(grupoId))?.membros : destinos?.tecnicos;
    return (lista ?? []).map((t) => ({ value: String(t.id), label: t.nome }));
  }, [destinos, grupoId]);

  function trocarGrupo(novo: string) {
    setGrupoId(novo);
    const membros = destinos?.grupos.find((g) => g.id === Number(novo))?.membros;
    if (novo && tecnicoId && !membros?.some((m) => m.id === Number(tecnicoId))) setTecnicoId('');
  }
  const [errors, setErrors] = useState<Errors>({});

  const { data: ativos } = useAtivos();
  const ativoOptions = useMemo(
    () =>
      (ativos ?? [])
        .filter((a) => hasRole('TECNICO') || a.responsavelId === user?.id)
        .map((a) => ({ value: String(a.id), label: `${a.codigo} · ${a.nome}` })),
    [ativos, hasRole, user?.id],
  );

  const prioridade = calcularPrioridade(impacto, urgencia);
  const { data: politicas } = usePoliticasSla();
  const politica = politicas && politicaAplicavel(politicas, prioridade, tipo);
  const semPolitica = !!politicas && !politicas.some((p) => p.ativa);

  function trocarTipo(novo: TipoChamado) {
    setTipo(novo);
    const atual = todasCategorias?.find((c) => c.id === Number(categoriaId));
    if (atual && !categoriaAceitaTipo(atual.aplicacao, novo)) setCategoriaId('');
  }

  function validate(): Errors {
    const e: Errors = {};
    if (titulo.trim().length < 5) e.titulo = 'Informe um título com pelo menos 5 caracteres.';
    if (descricao.trim().length < 10) e.descricao = 'Descreva o problema com mais detalhes.';
    if (!categoriaId) e.categoriaId = 'Selecione uma categoria.';
    if (!solicitante) e.solicitante = 'Escolha ou cadastre o solicitante.';
    if (redmine.trim() && !redmineValido(redmine.trim())) e.redmine = 'Informe o número ou o link do chamado no Redmine.';
    return e;
  }

  function onSubmit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length || !solicitante) {
      toast.error('Campos obrigatórios marcados com * precisam ser preenchidos.');
      return;
    }
    if (semPolitica) {
      toast.error('Não há política de SLA ativa neste cliente. Acione o administrador.');
      return;
    }
    const input: ChamadoInput = {
      titulo: titulo.trim(),
      descricao: descricao.trim(),
      tipo,
      origem,
      impacto,
      urgencia,
      categoriaId: Number(categoriaId),
      solicitanteId: solicitante.id,
      grupoId: grupoId ? Number(grupoId) : null,
      tecnicoId: tecnicoId ? Number(tecnicoId) : null,
      ativoAfetadoId: ativoId ? Number(ativoId) : null,
      redmine: redmine.trim() || undefined,
    };
    create.mutate({ input, arquivos }, { onSuccess: (c) => router.push(`/chamados/${c.id}`) });
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <PageHeader title="Novo Ticket" description="Registre um incidente ou requisição de serviço." breadcrumbs={[{ label: 'Chamados', href: '/chamados' }, { label: 'Novo' }]} />

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardBody className="space-y-5">
              <Field label="Título do Chamado" required error={errors.titulo}>
                {(id) => <Input id={id} placeholder="Resumo curto e objetivo do problema ou solicitação" value={titulo} onChange={(e) => setTitulo(e.target.value)} invalid={!!errors.titulo} maxLength={255} />}
              </Field>
              <SugestoesKb titulo={titulo} />
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-muted">Tipo</p>
                  <ToggleGroup
                    aria-label="Tipo do chamado"
                    value={tipo}
                    onChange={trocarTipo}
                    className="w-full"
                    options={[
                      { value: 'INCIDENTE', label: 'Incidente' },
                      { value: 'REQUISICAO', label: 'Requisição' },
                    ]}
                  />
                </div>
                <Field label="Origem">
                  {(id) => <Select id={id} options={ORIGENS} value={origem} onChange={(e) => setOrigem(e.target.value as Origem)} />}
                </Field>
              </div>
              <Field label="Descrição Detalhada" required error={errors.descricao}>
                {(id) => (
                  <Textarea
                    id={id}
                    className="min-h-[180px]"
                    placeholder="Descreva os detalhes técnicos, passos para reproduzir ou justificativa da solicitação..."
                    value={descricao}
                    maxLength={DESCRICAO_MAX}
                    onChange={(e) => setDescricao(e.target.value)}
                    invalid={!!errors.descricao}
                  />
                )}
              </Field>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Anexos" />
            <CardBody>
              <FileDropzone files={arquivos} onChange={setArquivos} accept={ANEXO_EXTENSOES} maxSizeMb={ANEXO_MAX_MB} onError={toast.error} />
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Classificação" icon={<Tag className="h-4 w-4" />} />
            <CardBody className="space-y-4">
              <SolicitantePicker value={solicitante} onChange={setSolicitante} error={solicitante ? undefined : errors.solicitante} />
              <Field label="Categoria" required error={errors.categoriaId} hint={`Somente categorias válidas para ${tipo === 'INCIDENTE' ? 'incidentes' : 'requisições'}.`}>
                {(id) => <Select id={id} placeholder="Selecione uma categoria..." options={categorias} value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} invalid={!!errors.categoriaId} />}
              </Field>
              <Field label="Encaminhar para o grupo" hint="Opcional. Sem grupo, o chamado vai para a Triagem.">
                {(id) => <Select id={id} placeholder="Nenhum (Triagem)" options={grupoOptions} value={grupoId} onChange={(e) => trocarGrupo(e.target.value)} />}
              </Field>
              <Field label="Técnico" hint={grupoId ? 'Opcional. Só aparecem integrantes do grupo escolhido.' : 'Opcional. Para alguém em específico.'}>
                {(id) => <Select id={id} placeholder="Ninguém em específico" options={tecnicoOptions} value={tecnicoId} onChange={(e) => setTecnicoId(e.target.value)} disabled={!tecnicoOptions.length} />}
              </Field>
              <Field label="Chamado no Redmine" error={errors.redmine} hint="Opcional. Número ou link do chamado (…/issues/1234).">
                {(id) => <Input id={id} maxLength={500} autoComplete="off" placeholder="Ex.: 1234" value={redmine} onChange={(e) => setRedmine(e.target.value)} invalid={!!errors.redmine} />}
              </Field>
              {!!ativoOptions.length && (
                <Field label="Ativo afetado" hint={hasRole('TECNICO') ? 'Opcional: equipamento relacionado ao chamado.' : 'Opcional: um dos equipamentos sob sua responsabilidade.'}>
                  {(id) => <Select id={id} placeholder="Nenhum" options={ativoOptions} value={ativoId} onChange={(e) => setAtivoId(e.target.value)} />}
                </Field>
              )}
              <Field label="Impacto">
                {(id) => <Select id={id} options={IMPACTOS} value={impacto} onChange={(e) => setImpacto(e.target.value as Nivel)} />}
              </Field>
              <Field label="Urgência">
                {(id) => <Select id={id} options={URGENCIAS} value={urgencia} onChange={(e) => setUrgencia(e.target.value as Nivel)} />}
              </Field>
              <div className="rounded-md bg-brand-darker p-4 text-white">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-bold uppercase tracking-widest text-slate-300">Prioridade calculada</p>
                  <span className="rounded bg-brand-primary px-2 py-0.5 text-sm font-bold uppercase">{PRIORIDADE_META[prioridade].label}</span>
                </div>
                <p className="mt-2 text-xs text-slate-400">
                  Definida automaticamente pela matriz Impacto × Urgência.
                  {politica && (
                    <>
                      {' '}
                      Primeira resposta em <strong className="text-slate-200">{formatMinutes(politica.tempoRespostaMin)}</strong> e solução em{' '}
                      <strong className="text-slate-200">{formatMinutes(politica.tempoSolucaoMin)}</strong>.
                    </>
                  )}
                </p>
                {semPolitica && (
                  <p role="alert" className="mt-2 rounded bg-red-500/15 px-2 py-1.5 text-xs font-medium text-red-200">
                    Não há política de SLA ativa neste cliente; a abertura será recusada.
                  </p>
                )}
              </div>
            </CardBody>
          </Card>

          <div className="space-y-2">
            <Button type="submit" size="lg" className="w-full" loading={create.isPending} icon={<Send className="h-4 w-4" />}>
              Abrir Chamado
            </Button>
            <Button variant="outline" size="lg" className="w-full" onClick={() => router.back()}>
              Descartar
            </Button>
            <p className="text-center text-xs text-brand-muted">Campos obrigatórios marcados com *</p>
          </div>
        </div>
      </div>
    </form>
  );
}
