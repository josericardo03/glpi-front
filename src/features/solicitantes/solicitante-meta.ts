import type { BadgeTone } from '@/components/ui';
import { isEmail } from '@/lib/validation';
import type { SolicitanteInput, TipoSolicitante } from '@/types';

export const TIPO_SOLICITANTE: Record<TipoSolicitante, { label: string; tone: BadgeTone; descricao: string }> = {
  EXTERNO: { label: 'Usuário externo', tone: 'pendente', descricao: 'Pessoa de fora da organização.' },
  INTERNO: { label: 'Usuário interno', tone: 'primary', descricao: 'Pessoa da organização, trazida do AD. Não é cadastrada aqui.' },
  INTERNO_SEM_CADASTRO: { label: 'Interno sem cadastro', tone: 'neutral', descricao: 'Pessoa da organização que não está no AD.' },
};

export const TIPOS_SOLICITANTE = Object.keys(TIPO_SOLICITANTE) as TipoSolicitante[];
/** O usuário interno vem do AD; à mão só se cadastram estes. */
export const TIPOS_CADASTRAVEIS: TipoSolicitante[] = ['EXTERNO', 'INTERNO_SEM_CADASTRO'];

const digitos = (v: string) => v.replace(/\D/g, '');

/** `12345678909` → `123.456.789-09`; aceita valor parcial, para usar como máscara. */
export function formatCpf(valor: string | null | undefined) {
  const d = digitos(valor ?? '').slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/\.(\d{3})(\d)/, '.$1-$2');
}

/** Mesma conta dos dígitos verificadores feita pela API. */
export function cpfValido(valor: string) {
  const cpf = digitos(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  return [9, 10].every((tamanho) => {
    let soma = 0;
    for (let i = 0; i < tamanho; i += 1) soma += Number(cpf[i]) * (tamanho + 1 - i);
    return ((soma * 10) % 11) % 10 === Number(cpf[tamanho]);
  });
}

/** Externo e interno sem cadastro exigem CPF e e-mail; o segundo exige também o setor. */
export function validarSolicitante(form: SolicitanteInput) {
  const obrigatorio = form.tipo !== 'INTERNO';
  const cpf = form.cpf.trim();
  const email = form.email.trim();
  return {
    nome: form.nome.trim().length < 3 ? 'Informe o nome completo.' : undefined,
    cpf: !cpf ? (obrigatorio ? 'Informe o CPF.' : undefined) : cpfValido(cpf) ? undefined : 'CPF inválido.',
    email: !email ? (obrigatorio ? 'Informe o e-mail.' : undefined) : isEmail(email) ? undefined : 'Informe um e-mail válido.',
    departamentoId: form.tipo === 'INTERNO_SEM_CADASTRO' && !form.departamentoId ? 'Informe o setor.' : undefined,
  };
}
