'use client';

import { useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Clock, Lock, LogIn, Send, User, XCircle } from 'lucide-react';
import { Button, Callout, Field, Input, Select, Textarea } from '@/components/ui';
import { getErrorMessage } from '@/lib/api';
import { isEmail } from '@/lib/validation';
import { safeRedirect, useAuth } from '../auth-provider';
import { acessoRedeService, type ResultadoLoginRede } from '../services/acesso-rede.service';

type Cadastro = Extract<ResultadoLoginRede, { situacao: 'CADASTRO' }>;
type Etapa = { tipo: 'login' } | { tipo: 'cadastro'; dados: Cadastro } | { tipo: 'aguardando'; nome: string } | { tipo: 'recusado'; nome: string; motivo: string | null };

/** Entrar com o login e a senha da rede. No primeiro acesso, a pessoa pede acesso e espera a aprovação. */
export function LoginRedeForm() {
  const { entrarComToken } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [etapa, setEtapa] = useState<Etapa>({ tipo: 'login' });
  const [login, setLogin] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [email, setEmail] = useState('');
  const [cargo, setCargo] = useState('');
  const [setor, setSetor] = useState('');
  const [motivo, setMotivo] = useState('');

  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (!login.trim() || !senha) return setErro('Informe o login e a senha da rede.');
    setErro(null);
    setCarregando(true);
    try {
      const r = await acessoRedeService.entrar(login, senha);
      if (r.situacao === 'ATIVO') {
        await entrarComToken(r.accessToken);
        router.replace(safeRedirect(params.get('next')));
        return;
      }
      setSenha('');
      if (r.situacao === 'CADASTRO') {
        setEmail(r.dados.email ?? '');
        setEtapa({ tipo: 'cadastro', dados: r });
      } else if (r.situacao === 'AGUARDANDO') setEtapa({ tipo: 'aguardando', nome: r.nome });
      else setEtapa({ tipo: 'recusado', nome: r.nome, motivo: r.motivo });
    } catch (err) {
      setErro(getErrorMessage(err));
    }
    setCarregando(false);
  }

  async function pedir(e: FormEvent) {
    e.preventDefault();
    if (etapa.tipo !== 'cadastro') return;
    if (!isEmail(email)) return setErro('Informe um e-mail válido.');
    if (cargo.trim().length < 2) return setErro('Informe o seu cargo.');
    setErro(null);
    setCarregando(true);
    try {
      const r = await acessoRedeService.pedir({ token: etapa.dados.token, email, cargo, departamentoId: setor ? Number(setor) : null, motivo });
      setEtapa({ tipo: 'aguardando', nome: r.nome || etapa.dados.dados.nome });
    } catch (err) {
      setErro(getErrorMessage(err));
    }
    setCarregando(false);
  }

  const voltar = () => {
    setEtapa({ tipo: 'login' });
    setErro(null);
  };

  if (etapa.tipo === 'aguardando' || etapa.tipo === 'recusado') {
    const aguardando = etapa.tipo === 'aguardando';
    return (
      <div className="space-y-5 text-center" role="status">
        <span className={`mx-auto flex h-14 w-14 items-center justify-center rounded-full ${aguardando ? 'bg-amber-100 text-amber-600' : 'bg-red-100 text-red-600'}`}>
          {aguardando ? <Clock className="h-7 w-7" /> : <XCircle className="h-7 w-7" />}
        </span>
        <div>
          <p className="text-lg font-semibold text-brand-darker">{aguardando ? 'Aguardando autorização' : 'Acesso não autorizado'}</p>
          <p className="mt-2 text-sm text-brand-muted">
            {aguardando
              ? `${etapa.nome}, seu pedido de acesso foi enviado aos administradores. Quando for autorizado, entre de novo com a sua conta da rede.`
              : `${etapa.nome}, seu pedido de acesso foi recusado.`}
          </p>
          {!aguardando && etapa.motivo && <p className="mt-3 rounded-md bg-slate-50 px-3 py-2 text-sm text-brand-darker">Motivo: {etapa.motivo}</p>}
        </div>
        <Button variant="outline" className="w-full" onClick={voltar}>Voltar</Button>
      </div>
    );
  }

  if (etapa.tipo === 'cadastro') {
    const { dados, departamentos } = etapa.dados;
    return (
      <form onSubmit={pedir} className="space-y-4" noValidate>
        <Callout tone="info">Primeiro acesso: confirme seus dados para pedir acesso. Um administrador vai autorizar.</Callout>
        {erro && <Callout tone="danger" role="alert">{erro}</Callout>}
        <Field label="Nome" hint={`Login da rede: ${dados.login}`}>
          {(id) => <Input id={id} value={dados.nome} disabled />}
        </Field>
        <Field label="E-mail" required>
          {(id) => <Input id={id} type="email" maxLength={150} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />}
        </Field>
        <Field label="Cargo" required>
          {(id) => <Input id={id} maxLength={100} placeholder="Ex.: Analista Ambiental" value={cargo} onChange={(e) => setCargo(e.target.value)} />}
        </Field>
        <Field label="Setor" hint={dados.setorAd ? `No AD: ${dados.setorAd}` : undefined}>
          {(id) => <Select id={id} placeholder="Selecione..." options={departamentos.map((d) => ({ value: String(d.id), label: `${d.sigla} · ${d.nome}` }))} value={setor} onChange={(e) => setSetor(e.target.value)} />}
        </Field>
        <Field label="Por que precisa de acesso? (opcional)">
          {(id) => <Textarea id={id} maxLength={500} className="min-h-[72px]" value={motivo} onChange={(e) => setMotivo(e.target.value)} />}
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={carregando} icon={!carregando && <Send className="h-4 w-4" />}>
          Pedir acesso
        </Button>
        <Button variant="ghost" className="w-full" onClick={voltar}>Cancelar</Button>
      </form>
    );
  }

  return (
    <form onSubmit={entrar} className="space-y-5" noValidate>
      {erro && <Callout tone="danger" role="alert">{erro}</Callout>}
      <Field label="Login da rede" required hint="O mesmo usuário do Windows, por exemplo: mariasouza.">
        {(id) => <Input id={id} autoComplete="username" placeholder="seu.login" leftIcon={<User className="h-4 w-4" />} value={login} onChange={(e) => setLogin(e.target.value)} autoFocus />}
      </Field>
      <Field label="Senha da rede" required>
        {(id) => <Input id={id} type="password" autoComplete="current-password" placeholder="••••••••" leftIcon={<Lock className="h-4 w-4" />} value={senha} onChange={(e) => setSenha(e.target.value)} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" loading={carregando} icon={!carregando && <LogIn className="h-4 w-4" />}>
        Entrar com a conta da rede
      </Button>
      <p className="text-center text-xs text-brand-muted">Esqueceu a senha? Ela é a mesma do Windows: fale com o suporte da rede.</p>
    </form>
  );
}
