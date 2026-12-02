/**
 * Popula uma organização SEPARADA, "Demonstração", com dados fictícios para apresentar o sistema.
 * Os dados reais (a organização principal) não são tocados: cada organização é isolada das outras.
 *
 * No servidor, use o atalho:   bash deploy/popular-demo.sh            (cria)
 *                              bash deploy/popular-demo.sh --novo     (desativa a anterior e cria outra)
 *                              bash deploy/popular-demo.sh --desativar
 *                              bash deploy/popular-demo.sh --reativar
 *
 * Roda dentro do contêiner da API (usa as bibliotecas `pg` e `bcrypt` dela). Variáveis:
 *   BASE_URL (padrão http://127.0.0.1:3000/api), DIRECT_URL ou DATABASE_URL, DEMO_SENHA (opcional).
 *
 * Quase tudo é criado pela própria API, para passar pelas mesmas regras do sistema. O banco é usado só para
 * criar a organização com o primeiro administrador e para distribuir as datas no passado, porque a API sempre
 * registra "agora" e uma apresentação com tudo no mesmo minuto não mostra gráficos nem prazos.
 */
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import pg from 'pg';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000/api';
const BANCO = process.env.DIRECT_URL || process.env.DATABASE_URL;
const OPCOES = new Set(process.argv.filter((a) => a.startsWith('--')));

const MARCA = 'Demonstração GLPI (dados fictícios)';
const PREFIXO_CNPJ = '99.999.999/';
const DOMINIO = 'demo.glpi.local';
const SENHA = process.env.DEMO_SENHA || `Demo@${randomBytes(6).toString('hex')}7`;

const MIN = 60_000;
const HORA = 60 * MIN;
const DIA = 24 * HORA;
const AGORA = Date.now();

// Sorteio repetível: duas execuções geram a mesma distribuição de dados.
let semente = 20261201;
function sorteio() {
  semente = (semente + 0x6d2b79f5) | 0;
  let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const entre = (a, b) => a + sorteio() * (b - a);
const um = (lista) => lista[Math.floor(sorteio() * lista.length)];

/* ------------------------------------------------------------------ API */
async function api(token, metodo, caminho, corpo) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + caminho, { method: metodo, headers, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const texto = await r.text();
  let dados = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = texto;
  }
  if (!r.ok) throw new Error(`${metodo} ${caminho} -> ${r.status}: ${JSON.stringify(dados)?.slice(0, 300)}`);
  return dados;
}

const passo = (texto) => console.log(`  • ${texto}`);

/* ------------------------------------------------------------------ dados */
const DEPARTAMENTOS = [
  // [sigla, nome, sigla do pai, e-mail do responsável]
  ['GAB', 'Gabinete do Secretário', null, 'priscila.lacerda'],
  ['SAAS', 'Superintendência Administrativa', null, 'rafael.nogueira'],
  ['CTI', 'Coordenadoria de Tecnologia da Informação', 'SAAS', 'marina.albuquerque'],
  ['CGP', 'Coordenadoria de Gestão de Pessoas', 'SAAS', 'joao.sales'],
  ['CFC', 'Coordenadoria Financeira e Contábil', 'SAAS', 'karina.telles'],
  ['SULIC', 'Superintendência de Licenciamento Ambiental', null, 'otavio.rangel'],
  ['SUFIS', 'Superintendência de Fiscalização', null, 'heitor.campos'],
  ['SURH', 'Superintendência de Recursos Hídricos', null, 'lucas.peixoto'],
  ['ASCOM', 'Assessoria de Comunicação', 'GAB', 'isabela.moura'],
  ['PROT', 'Protocolo e Atendimento ao Cidadão', 'SAAS', 'natalia.brandao'],
];

const USUARIOS = [
  // [usuário do e-mail, nome, cargo, perfil, departamento]
  ['marina.albuquerque', 'Marina Albuquerque', 'Coordenadora de TI', 'GESTOR', 'CTI'],
  ['rafael.nogueira', 'Rafael Nogueira', 'Gerente de Infraestrutura', 'GESTOR', 'CTI'],
  ['bruno.carvalho', 'Bruno Carvalho', 'Analista de Suporte', 'TECNICO', 'CTI'],
  ['camila.duarte', 'Camila Duarte', 'Técnica de Suporte N1', 'TECNICO', 'CTI'],
  ['diego.fontes', 'Diego Fontes', 'Analista de Redes', 'TECNICO', 'CTI'],
  ['elisa.prado', 'Elisa Prado', 'Analista de Sistemas', 'TECNICO', 'CTI'],
  ['felipe.arruda', 'Felipe Arruda', 'Analista de Segurança da Informação', 'TECNICO', 'CTI'],
  // Criadores: entram no sistema e abrem chamados em nome de outras pessoas.
  ['julia.amaral', 'Júlia Amaral', 'Atendente da Central de Serviços', 'CRIADOR', 'CTI'],
  ['natalia.brandao', 'Natália Brandão', 'Atendente de Protocolo', 'CRIADOR', 'PROT'],
];

/* Pessoas atendidas: não entram no sistema. [chave, nome, tipo, setor] */
const SOLICITANTES = [
  ['giovana.ribeiro', 'Giovana Ribeiro', 'INTERNO', 'SULIC'],
  ['otavio.rangel', 'Otávio Rangel', 'INTERNO', 'SULIC'],
  ['heitor.campos', 'Heitor Campos', 'INTERNO', 'SUFIS'],
  ['renato.siqueira', 'Renato Siqueira', 'INTERNO', 'SUFIS'],
  ['lucas.peixoto', 'Lucas Peixoto', 'INTERNO', 'SURH'],
  ['isabela.moura', 'Isabela Moura', 'INTERNO', 'ASCOM'],
  ['joao.sales', 'João Vitor Sales', 'INTERNO', 'CGP'],
  ['karina.telles', 'Karina Telles', 'INTERNO', 'CFC'],
  ['priscila.lacerda', 'Priscila Lacerda', 'INTERNO', 'GAB'],
  ['larissa.monteiro', 'Larissa Monteiro', 'INTERNO_SEM_CADASTRO', 'SULIC'],
  ['tiago.barros', 'Tiago Barros', 'INTERNO_SEM_CADASTRO', 'PROT'],
  ['sueli.campos', 'Sueli Campos', 'INTERNO_SEM_CADASTRO', 'CGP'],
  ['marcelo.antunes', 'Marcelo Antunes', 'EXTERNO', null],
  ['fernanda.lobo', 'Fernanda Lobo', 'EXTERNO', null],
  ['andre.vilela', 'André Vilela', 'EXTERNO', null],
];

/* Chamados que também existem no Redmine: título -> número fictício. */
const REDMINE = {
  'Sistema de Licenciamento lento': '12041',
  'Erro ao emitir licença': '12187',
  'Portal de licenciamento indisponível': '12203',
  'Sistema financeiro fechando sozinho': '12196',
  'Erro ao anexar documento no processo': '11988',
};

/** CPF fictício: começa com zeros e tem os dígitos verificadores corretos. */
function cpfFicticio(i) {
  const n = [...String(100 + i).padStart(9, '0')].map(Number);
  for (const tamanho of [9, 10]) {
    const soma = n.reduce((t, d, k) => t + d * (tamanho + 1 - k), 0);
    n.push(((soma * 10) % 11) % 10);
  }
  return n.join('');
}

const GRUPOS = [
  ['Suporte N1 - Atendimento', 'Primeiro atendimento: computadores, impressoras, senhas e dúvidas.', [['camila.duarte', 'Atendimento'], ['bruno.carvalho', 'Suporte presencial']]],
  ['Redes e Infraestrutura', 'Rede, Wi-Fi, VPN, servidores e telefonia.', [['diego.fontes', 'Redes'], ['bruno.carvalho', 'Servidores']]],
  ['Sistemas e Aplicações', 'Sistemas de licenciamento, geoportal, e-mail e sistemas administrativos.', [['elisa.prado', 'Desenvolvimento e sustentação']]],
  ['Segurança da Informação', 'Acessos, incidentes de segurança e políticas.', [['felipe.arruda', 'Segurança']]],
];
const [N1, REDES, SIS, SEG] = [0, 1, 2, 3];

const CATEGORIAS = [
  // [nome, tipo, [subcategorias]]
  ['Hardware', 'AMBOS', ['Computadores e notebooks', 'Impressoras e scanners', 'Periféricos']],
  ['Rede e Internet', 'AMBOS', ['Wi-Fi', 'Rede cabeada', 'VPN e acesso remoto']],
  ['Sistemas', 'AMBOS', ['Sistema de Licenciamento', 'E-mail corporativo', 'Sistemas administrativos', 'Geoportal']],
  ['Acessos e Contas', 'REQUISICAO', ['Criação de usuário', 'Redefinição de senha', 'Permissões em pastas']],
  ['Software', 'REQUISICAO', ['Instalação de programas', 'Licenças']],
  ['Segurança da Informação', 'INCIDENTE', ['Phishing e e-mail suspeito', 'Vírus e comportamento estranho']],
  ['Telefonia', 'AMBOS', ['Ramais']],
];

const POLITICAS = {
  // prioridade: [resposta (min), solução (min), calendário]
  CRITICA: [30, 240, '24x7'],
  ALTA: [60, 480, 'expediente'],
  MEDIA: [240, 1440, 'expediente'],
  BAIXA: [480, 2880, 'expediente'],
};

const FERIADOS = [
  ['Confraternização Universal', 1, 1], ['Tiradentes', 21, 4], ['Dia do Trabalho', 1, 5], ['Independência do Brasil', 7, 9],
  ['Nossa Senhora Aparecida', 12, 10], ['Finados', 2, 11], ['Proclamação da República', 15, 11], ['Consciência Negra', 20, 11], ['Natal', 25, 12],
];

const ATIVOS = [
  // [patrimônio, nome, tipo, responsável, status, especificações]
  ['NB-0101', 'Notebook Dell Latitude 5440', 'NOTEBOOK', 'giovana.ribeiro', 'ATIVO', { Processador: 'Intel Core i5 13ª geração', Memória: '16 GB', Armazenamento: 'SSD 512 GB', Sistema: 'Windows 11 Pro' }],
  ['NB-0102', 'Notebook Dell Latitude 5440', 'NOTEBOOK', 'otavio.rangel', 'ATIVO', { Memória: '16 GB', Sistema: 'Windows 11 Pro' }],
  ['NB-0103', 'Notebook Lenovo ThinkPad E14', 'NOTEBOOK', 'heitor.campos', 'ATIVO', { Memória: '8 GB', Sistema: 'Windows 11 Pro' }],
  ['NB-0104', 'Notebook Lenovo ThinkPad E14', 'NOTEBOOK', 'renato.siqueira', 'EM_MANUTENCAO', { Memória: '8 GB' }],
  ['NB-0105', 'Notebook HP ProBook 440', 'NOTEBOOK', 'lucas.peixoto', 'ATIVO', { Memória: '16 GB' }],
  ['NB-0106', 'MacBook Air M2', 'NOTEBOOK', 'isabela.moura', 'ATIVO', { Memória: '16 GB', Sistema: 'macOS' }],
  ['NB-0107', 'Notebook Dell Latitude 3440', 'NOTEBOOK', 'karina.telles', 'ATIVO', {}],
  ['NB-0108', 'Notebook Dell Latitude 3440', 'NOTEBOOK', 'joao.sales', 'ATIVO', {}],
  ['NB-0109', 'Notebook reserva Lenovo', 'NOTEBOOK', null, 'EM_ESTOQUE', {}],
  ['NB-0110', 'Notebook antigo Positivo', 'NOTEBOOK', null, 'DESATIVADO', {}],
  ['IMP-0201', 'Impressora HP LaserJet - Protocolo', 'OUTRO', 'natalia.brandao', 'ATIVO', { Local: 'Térreo, Protocolo', IP: '10.20.1.41' }],
  ['IMP-0202', 'Impressora Brother - Licenciamento', 'OUTRO', 'giovana.ribeiro', 'ATIVO', { Local: '2º andar' }],
  ['PLT-0203', 'Plotter HP DesignJet - Geoprocessamento', 'OUTRO', null, 'ATIVO', { Local: 'Sala de Geoprocessamento' }],
  ['SRV-0301', 'Servidor de Aplicação do Licenciamento', 'SERVIDOR', 'elisa.prado', 'ATIVO', { Memória: '64 GB', vCPUs: '16', Sistema: 'Rocky Linux 9' }],
  ['SRV-0302', 'Servidor de Banco de Dados', 'SERVIDOR', 'elisa.prado', 'ATIVO', { Memória: '128 GB', Armazenamento: '2 TB SSD', Sistema: 'Rocky Linux 9' }],
  ['SRV-0303', 'Servidor de Arquivos', 'SERVIDOR', 'bruno.carvalho', 'ATIVO', { Armazenamento: '12 TB', Sistema: 'Windows Server 2022' }],
  ['SRV-0304', 'Servidor Geoespacial', 'SERVIDOR', 'elisa.prado', 'ATIVO', { Memória: '96 GB' }],
  ['RT-0401', 'Roteador de borda', 'RUST_ROUTER', 'diego.fontes', 'ATIVO', { Local: 'Datacenter' }],
  ['SW-0501', 'Switch core 48 portas', 'SWITCH', 'diego.fontes', 'ATIVO', { Local: 'Datacenter' }],
  ['SW-0502', 'Switch de acesso - 2º andar', 'SWITCH', 'diego.fontes', 'ATIVO', { Local: 'Rack 2º andar' }],
  ['SW-0503', 'Switch de acesso - Térreo', 'SWITCH', 'diego.fontes', 'EM_MANUTENCAO', { Local: 'Rack térreo' }],
  // softwares usados no Mapa de software
  ['LIC-1001', 'Portal de Licenciamento Ambiental', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1002', 'API de Licenciamento', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1003', 'Banco de Dados do Licenciamento', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1004', 'Serviço de Autenticação (diretório)', 'LICENCA_SOFTWARE', 'felipe.arruda', 'ATIVO', {}],
  ['LIC-1005', 'Geoportal', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1006', 'Banco Geoespacial', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1007', 'Serviço de Mapas (WMS)', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1008', 'E-mail corporativo', 'LICENCA_SOFTWARE', 'felipe.arruda', 'ATIVO', {}],
  ['LIC-1009', 'Sistema de Protocolo', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1010', 'Sistema de Gestão de Pessoas', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1011', 'Sistema Financeiro', 'LICENCA_SOFTWARE', 'elisa.prado', 'ATIVO', {}],
  ['LIC-1012', 'Assinatura Digital', 'LICENCA_SOFTWARE', 'felipe.arruda', 'ATIVO', {}],
  ['LIC-1013', 'Armazenamento de Documentos', 'LICENCA_SOFTWARE', 'bruno.carvalho', 'ATIVO', {}],
  ['LIC-1014', 'Antivírus corporativo', 'LICENCA_SOFTWARE', 'felipe.arruda', 'ATIVO', {}],
];

const MAPAS = [
  // [nome, descrição, [[origem (quem usa), destino (o que sustenta)]]]
  ['Licenciamento Ambiental', 'Do portal do cidadão até o banco de dados.', [
    ['LIC-1001', 'LIC-1002'], ['LIC-1001', 'LIC-1004'], ['LIC-1002', 'LIC-1003'], ['LIC-1002', 'LIC-1012'],
    ['LIC-1002', 'LIC-1013'], ['LIC-1012', 'LIC-1004'], ['LIC-1002', 'LIC-1007'],
  ]],
  ['Geoprocessamento', 'Geoportal e serviços de mapas.', [
    ['LIC-1005', 'LIC-1007'], ['LIC-1007', 'LIC-1006'], ['LIC-1005', 'LIC-1004'],
  ]],
  ['Serviços Administrativos', 'Protocolo, pessoas e financeiro.', [
    ['LIC-1009', 'LIC-1013'], ['LIC-1009', 'LIC-1004'], ['LIC-1010', 'LIC-1004'], ['LIC-1011', 'LIC-1004'],
    ['LIC-1011', 'LIC-1012'], ['LIC-1008', 'LIC-1004'], ['LIC-1010', 'LIC-1008'],
  ]],
];

const ARTIGOS = [
  // [categoria, título, status, conteúdo]
  ['Acessos e Senhas', 'Como trocar a sua senha', 'PUBLICADO', `## Quando usar
No primeiro acesso e sempre que suspeitar que alguém conhece a sua senha.

## Passo a passo
1. Clique no seu nome e abra **Minha Conta**.
2. Entre na aba **Segurança**.
3. Informe a senha atual e a nova senha duas vezes.
4. Salve.

## Regra da senha
Use pelo menos 8 caracteres, com letras e números. Não repita senhas de outros serviços.`],
  ['Acessos e Senhas', 'Pedido de acesso a pastas da rede', 'PUBLICADO', `## Como pedir
Abra uma **Requisição** na categoria **Permissões em pastas** informando:

- o caminho completo da pasta;
- quem precisa do acesso;
- se é somente leitura ou edição;
- o gestor que autoriza.

O acesso é liberado depois da aprovação do gestor.`],
  ['Rede e VPN', 'Como conectar à VPN', 'PUBLICADO', `## Antes de começar
Você precisa de acesso à internet e do cliente de VPN instalado.

## Passo a passo
1. Abra o cliente de VPN.
2. Informe o seu usuário e a sua senha.
3. Aguarde o ícone ficar verde.

## Se não conectar
Verifique a internet, reinicie o cliente e tente de novo. Persistindo, abra um chamado com a mensagem de erro.`],
  ['Rede e VPN', 'Wi-Fi corporativo: como se conectar', 'PUBLICADO', `## Redes disponíveis
- **Corporativa**: para equipamentos da instituição.
- **Visitantes**: somente internet.

## Conectando
1. Escolha a rede corporativa.
2. Entre com o seu usuário e senha.
3. Aceite o certificado quando solicitado.`],
  ['Impressoras', 'Impressora não imprime: o que verificar', 'PUBLICADO', `## Verificações rápidas
1. A impressora está ligada e sem luz de erro?
2. Há papel e toner?
3. Existem documentos presos na fila de impressão?

## Limpando a fila
Abra a fila de impressão, cancele os documentos parados e envie novamente.

> Se o erro continuar, abra um chamado informando o patrimônio da impressora.`],
  ['E-mail', 'Configurar o e-mail no celular', 'PUBLICADO', `## Passo a passo
1. Instale o aplicativo de e-mail indicado pela TI.
2. Adicione uma conta corporativa.
3. Entre com o seu e-mail e senha.
4. Ative o bloqueio de tela do aparelho.`],
  ['E-mail', 'Caixa de e-mail cheia', 'PUBLICADO', `## Liberando espaço
- Esvazie a lixeira e o spam.
- Ordene por tamanho e remova anexos grandes.
- Salve documentos importantes no Armazenamento de Documentos.`],
  ['Segurança', 'Como reconhecer um e-mail de phishing', 'PUBLICADO', `## Sinais de alerta
- Pressa e ameaça: "sua conta será bloqueada hoje".
- Remetente parecido, mas diferente do oficial.
- Links que levam a endereços estranhos.
- Anexos inesperados.

## O que fazer
**Não clique** e não responda. Abra um chamado em **Phishing e e-mail suspeito**.`],
  ['Segurança', 'Boas práticas com equipamentos', 'PUBLICADO', `## No dia a dia
- Bloqueie a tela ao sair da mesa.
- Não instale programas sem autorização.
- Não conecte pendrives desconhecidos.
- Comunique perda ou furto imediatamente.`],
  ['Rede e VPN', 'Procedimento de manutenção da rede', 'REVISAO', `## Rascunho em revisão
Descreve a janela de manutenção, a comunicação aos setores e o plano de retorno.`],
  ['Acessos e Senhas', 'Desligamento de colaborador', 'RASCUNHO', `## Em elaboração
Lista de acessos a revogar quando um colaborador deixa a instituição.`],
];

/* [título, descrição, categoria, tipo, prioridade, grupo, solução, patrimônio] - a ordem define o status */
const CHAMADOS = [
  // ---- concluídos (26)
  ['Notebook não liga', 'Ao apertar o botão, nenhuma luz acende, mesmo com o carregador.', 'Computadores e notebooks', 'INCIDENTE', 'ALTA', N1, 'Substituída a fonte de alimentação e testado o equipamento.', 'NB-0103'],
  ['Impressora do Protocolo atolando papel', 'A impressora atola a cada poucas folhas e o atendimento está parado.', 'Impressoras e scanners', 'INCIDENTE', 'ALTA', N1, 'Limpos os roletes e trocado o kit de tração do papel.', 'IMP-0201'],
  ['Esqueci a senha do e-mail', 'Voltei de férias e não consigo entrar no e-mail.', 'Redefinição de senha', 'REQUISICAO', 'MEDIA', N1, 'Senha redefinida e usuário orientado a trocar no primeiro acesso.'],
  ['Sem internet no 2º andar', 'Toda a equipe do 2º andar está sem acesso à rede.', 'Rede cabeada', 'INCIDENTE', 'CRITICA', REDES, 'Reiniciado o switch de acesso e corrigida a porta de uplink com falha.', 'SW-0502'],
  ['Instalar programa de geoprocessamento', 'Preciso do software de mapas para analisar um processo de licenciamento.', 'Instalação de programas', 'REQUISICAO', 'MEDIA', N1, 'Programa instalado e testado com um projeto de exemplo.', 'NB-0101'],
  ['Sistema de Licenciamento lento', 'As consultas de processos demoram mais de um minuto.', 'Sistema de Licenciamento', 'INCIDENTE', 'ALTA', SIS, 'Criado índice no banco e ajustada a consulta mais pesada.', 'SRV-0301'],
  ['Criar usuário para nova servidora', 'Nova analista começa na segunda e precisa de acesso aos sistemas.', 'Criação de usuário', 'REQUISICAO', 'MEDIA', SEG, 'Conta criada com os acessos do setor e senha inicial entregue ao gestor.'],
  ['Wi-Fi cai na sala de reuniões', 'A conexão cai várias vezes durante videoconferências.', 'Wi-Fi', 'INCIDENTE', 'MEDIA', REDES, 'Ajustado o canal do ponto de acesso e atualizado o firmware.'],
  ['E-mail suspeito pedindo senha', 'Recebi um e-mail pedindo para confirmar a senha em um link.', 'Phishing e e-mail suspeito', 'INCIDENTE', 'ALTA', SEG, 'Remetente bloqueado e comunicado enviado aos usuários. Nenhuma credencial foi exposta.'],
  ['Acesso à pasta de Contabilidade', 'Preciso de leitura na pasta de prestação de contas.', 'Permissões em pastas', 'REQUISICAO', 'BAIXA', SEG, 'Permissão de leitura concedida após autorização do coordenador.', 'SRV-0303'],
  ['Mouse sem fio parou', 'O mouse não responde mesmo trocando as pilhas.', 'Periféricos', 'INCIDENTE', 'BAIXA', N1, 'Entregue um mouse novo do estoque.'],
  ['VPN não conecta de casa', 'Aparece erro de autenticação ao conectar.', 'VPN e acesso remoto', 'INCIDENTE', 'ALTA', REDES, 'Conta desbloqueada e cliente de VPN reconfigurado.'],
  ['Ramal mudo no Protocolo', 'O telefone não dá linha desde cedo.', 'Ramais', 'INCIDENTE', 'MEDIA', REDES, 'Refeito o cabeamento do ramal e aparelho testado.'],
  ['Assinatura digital não funciona', 'O certificado não é reconhecido ao assinar um parecer.', 'Sistemas administrativos', 'INCIDENTE', 'ALTA', SIS, 'Atualizado o componente de assinatura e reinstalada a cadeia de certificados.'],
  ['Licença de editor de PDF', 'Preciso editar documentos para publicação.', 'Licenças', 'REQUISICAO', 'BAIXA', N1, 'Licença atribuída e programa ativado.'],
  ['Geoportal fora do ar', 'O mapa não carrega para o público externo.', 'Geoportal', 'INCIDENTE', 'CRITICA', SIS, 'Serviço de mapas reiniciado e ajustado o limite de memória.', 'SRV-0304'],
  ['Caixa de e-mail cheia', 'Não estou recebendo mensagens novas.', 'E-mail corporativo', 'INCIDENTE', 'MEDIA', SIS, 'Ampliada a cota e orientado o arquivamento de anexos.'],
  ['Trocar monitor com tela piscando', 'A tela pisca o dia todo.', 'Periféricos', 'INCIDENTE', 'MEDIA', N1, 'Monitor substituído por um do estoque.'],
  ['Plotter imprimindo com falhas', 'As cartas saem com faixas brancas.', 'Impressoras e scanners', 'INCIDENTE', 'MEDIA', N1, 'Realizada limpeza dos cabeçotes e calibração.', 'PLT-0203'],
  ['Redefinir senha do sistema financeiro', 'A conta foi bloqueada após várias tentativas.', 'Redefinição de senha', 'REQUISICAO', 'ALTA', SEG, 'Conta desbloqueada e senha redefinida.'],
  ['Antivírus alertando arquivo', 'O antivírus colocou um anexo em quarentena.', 'Vírus e comportamento estranho', 'INCIDENTE', 'ALTA', SEG, 'Arquivo confirmado como malicioso e removido. Varredura completa sem outras ocorrências.', 'NB-0107'],
  ['Notebook para trabalho de campo', 'Equipe de fiscalização precisa de notebook para vistoria na próxima semana.', 'Computadores e notebooks', 'REQUISICAO', 'MEDIA', N1, 'Notebook reserva preparado e entregue com termo de responsabilidade.', 'NB-0109'],
  ['Erro ao anexar documento no processo', 'O sistema recusa o PDF do estudo ambiental.', 'Sistema de Licenciamento', 'INCIDENTE', 'MEDIA', SIS, 'Aumentado o limite de upload e validado o envio.'],
  ['Scanner não envia para a pasta', 'As digitalizações não aparecem na rede.', 'Impressoras e scanners', 'INCIDENTE', 'MEDIA', N1, 'Atualizada a credencial de gravação do scanner.', 'IMP-0202'],
  ['Relatório de ponto não abre', 'A página fica em branco ao gerar o relatório.', 'Sistemas administrativos', 'INCIDENTE', 'BAIXA', SIS, 'Corrigido o filtro de período que quebrava o relatório.'],
  ['Novo ramal para a Comunicação', 'Preciso de um ramal na nova mesa.', 'Ramais', 'REQUISICAO', 'BAIXA', REDES, 'Ramal criado e aparelho instalado.'],
  // ---- resolvidos aguardando confirmação (6)
  ['Videoconferência sem áudio', 'Os participantes não me ouvem nas reuniões.', 'Computadores e notebooks', 'INCIDENTE', 'MEDIA', N1, 'Atualizado o driver de áudio e ajustado o microfone padrão.', 'NB-0106'],
  ['Pasta compartilhada sumiu', 'A unidade de rede do setor não aparece mais.', 'Permissões em pastas', 'REQUISICAO', 'ALTA', SEG, 'Unidade remapeada pela política de grupo.', 'SRV-0303'],
  ['Acesso remoto para plantão', 'Preciso de VPN para o plantão do fim de semana.', 'VPN e acesso remoto', 'REQUISICAO', 'MEDIA', REDES, 'Perfil de VPN criado e testado.'],
  ['E-mails indo para o spam', 'Mensagens de órgãos parceiros caem no spam.', 'E-mail corporativo', 'INCIDENTE', 'MEDIA', SIS, 'Domínios parceiros incluídos na lista de confiança.'],
  ['Instalar leitor de arquivos CAD', 'Preciso abrir a planta enviada pelo empreendedor.', 'Instalação de programas', 'REQUISICAO', 'BAIXA', N1, 'Visualizador instalado.'],
  ['Teclado com teclas travando', 'Várias teclas não respondem.', 'Periféricos', 'INCIDENTE', 'BAIXA', N1, 'Teclado substituído.'],
  // ---- em atendimento (9)
  ['Lentidão geral na rede do térreo', 'Desde ontem o acesso aos sistemas está muito lento no térreo.', 'Rede cabeada', 'INCIDENTE', 'ALTA', REDES, null, 'SW-0503'],
  ['Notebook superaquecendo', 'O equipamento desliga sozinho depois de uma hora de uso.', 'Computadores e notebooks', 'INCIDENTE', 'MEDIA', N1, null, 'NB-0104'],
  ['Erro ao emitir licença', 'Ao finalizar o processo aparece "erro interno".', 'Sistema de Licenciamento', 'INCIDENTE', 'CRITICA', SIS, null, 'SRV-0301'],
  ['Liberar acesso ao Geoportal interno', 'Preciso das camadas restritas para análise.', 'Geoportal', 'REQUISICAO', 'MEDIA', SIS, null],
  ['Conta com tentativas de acesso estranhas', 'Recebi aviso de várias tentativas de login na minha conta.', 'Phishing e e-mail suspeito', 'INCIDENTE', 'ALTA', SEG, null],
  ['Trocar toner da impressora', 'Impressões saindo muito claras.', 'Impressoras e scanners', 'REQUISICAO', 'BAIXA', N1, null, 'IMP-0202'],
  ['Criar lista de distribuição', 'Preciso de uma lista de e-mail para a força-tarefa.', 'E-mail corporativo', 'REQUISICAO', 'BAIXA', SIS, null],
  ['Configurar ponto de acesso no auditório', 'Haverá evento e precisamos de Wi-Fi reforçado.', 'Wi-Fi', 'REQUISICAO', 'MEDIA', REDES, null],
  ['Sistema financeiro fechando sozinho', 'O programa fecha ao exportar o balancete.', 'Sistemas administrativos', 'INCIDENTE', 'ALTA', SIS, null],
  // ---- pendentes (4)
  ['Troca de placa de notebook', 'Diagnóstico indicou defeito na placa-mãe.', 'Computadores e notebooks', 'INCIDENTE', 'MEDIA', N1, null, 'NB-0104'],
  ['Link de internet instável', 'Quedas curtas ao longo do dia.', 'Rede cabeada', 'INCIDENTE', 'ALTA', REDES, null, 'RT-0401'],
  ['Licença adicional de software de mapas', 'Mais dois analistas precisam usar o programa.', 'Licenças', 'REQUISICAO', 'MEDIA', N1, null],
  ['Criar acesso para consultor externo', 'Consultor contratado precisa de acesso temporário.', 'Criação de usuário', 'REQUISICAO', 'MEDIA', SEG, null],
  // ---- novos (6)
  ['Computador reiniciando sozinho', 'Aconteceu três vezes hoje de manhã.', 'Computadores e notebooks', 'INCIDENTE', 'MEDIA', N1, null, 'NB-0108'],
  ['Não consigo imprimir do notebook', 'A impressora não aparece na lista.', 'Impressoras e scanners', 'INCIDENTE', 'BAIXA', N1, null],
  ['Portal de licenciamento indisponível', 'Cidadãos relatam que o portal não abre.', 'Sistema de Licenciamento', 'INCIDENTE', 'CRITICA', SIS, null, 'SRV-0301'],
  ['Solicito segundo monitor', 'Para comparar mapas e pareceres lado a lado.', 'Periféricos', 'REQUISICAO', 'BAIXA', N1, null],
  ['Redefinir senha da VPN', 'A senha expirou.', 'Redefinição de senha', 'REQUISICAO', 'MEDIA', SEG, null],
  ['Mensagem estranha ao ligar o computador', 'Aparece uma janela pedindo pagamento para liberar arquivos.', 'Vírus e comportamento estranho', 'INCIDENTE', 'CRITICA', SEG, null, 'NB-0105'],
];

const STATUS_POR_POSICAO = (i) => (i < 26 ? 'CONCLUIDO' : i < 32 ? 'RESOLVIDO' : i < 41 ? 'EM_ATENDIMENTO' : i < 45 ? 'PENDENTE' : 'NOVO');
const MOTIVOS = ['FORNECEDOR_EXTERNO', 'AGUARDANDO_TERCEIRO', 'AGUARDANDO_SOLICITANTE', 'AGUARDANDO_SOLICITANTE'];
const ELOGIOS = ['Atendimento rápido e atencioso.', 'Resolveu o meu problema, obrigado!', 'Muito bom, explicaram com paciência.', 'Resolvido no mesmo dia.', null, null];

/* ------------------------------------------------------------------ banco */
async function listarDemos(db) {
  const r = await db.query('SELECT id, status, cnpj FROM clientes WHERE razao_social = $1 AND cnpj LIKE $2 ORDER BY id', [MARCA, `${PREFIXO_CNPJ}%`]);
  return r.rows;
}

async function criarOrganizacao(db, numero) {
  const hash = await bcrypt.hash(SENHA, 12);
  await db.query('BEGIN');
  try {
    const cnpj = `${PREFIXO_CNPJ}${String(numero).padStart(4, '0')}-99`;
    const c = await db.query(
      `INSERT INTO clientes (razao_social, nome_fantasia, cnpj, status) VALUES ($1, 'Demonstração', $2, 'ATIVO') RETURNING id`,
      [MARCA, cnpj],
    );
    const idCliente = c.rows[0].id;
    await db.query(
      `INSERT INTO usuarios (id_cliente, nome, email, senha_hash, cargo, perfil, status)
       VALUES ($1, 'Administrador Demonstração', $2, $3, 'Administrador do sistema', 'ADMIN', 'ATIVO')`,
      [idCliente, `admin@${DOMINIO}`, hash],
    );
    await db.query('COMMIT');
    return idCliente;
  } catch (erro) {
    await db.query('ROLLBACK');
    throw erro;
  }
}

/** Distribui as datas no passado, mantendo a ordem dos acontecimentos de cada chamado. */
async function retroagir(db, idCliente, plano) {
  await db.query('BEGIN');
  try {
    for (const c of plano.chamados) {
      const [resposta, solucao] = POLITICAS[c.prioridade];
      const abertura = c.abertura;
      const prevResposta = abertura + resposta * MIN;
      const prevSolucao = abertura + solucao * MIN;
      const resolucao = c.duracao ? Math.min(abertura + c.duracao * MIN, AGORA - 2 * MIN) : null;
      const fechamento = c.status === 'CONCLUIDO' ? Math.min(resolucao + entre(0.5, 20) * HORA, AGORA - MIN) : null;
      const vencido = resolucao ? resolucao > prevSolucao : AGORA > prevSolucao;
      const fim = resolucao ?? AGORA - MIN;
      const d = (ms) => (ms === null ? null : new Date(ms));
      await db.query(
        `UPDATE chamados SET data_abertura=$3, data_previsao_resposta=$4, data_previsao_resolucao=$5,
           data_resolucao=$6, data_fechamento=$7, sla_vencido=$8 WHERE id_cliente=$1 AND id=$2`,
        [idCliente, c.id, d(abertura), d(prevResposta), d(prevSolucao), d(resolucao), d(fechamento), vencido],
      );

      const espalhar = async (tabela, colunas) => {
        const r = await db.query(`SELECT id FROM ${tabela} WHERE id_cliente=$1 AND id_chamado=$2 ORDER BY id`, [idCliente, c.id]);
        for (const [k, linha] of r.rows.entries()) {
          const quando = d(abertura + ((fim - abertura) * (k + 1)) / (r.rows.length + 1));
          await db.query(`UPDATE ${tabela} SET ${colunas.map((col) => `${col}=$3`).join(', ')} WHERE id_cliente=$1 AND id=$2`, [idCliente, linha.id, quando]);
        }
      };
      await espalhar('comentarios_chamados', ['data_criacao']);
      await espalhar('worklogs', ['data_execucao', 'data_registro']);

      const historico = await db.query(
        'SELECT id, status_novo FROM historico_status_chamados WHERE id_cliente=$1 AND id_chamado=$2 ORDER BY id',
        [idCliente, c.id],
      );
      let anterior = abertura;
      for (const h of historico.rows) {
        let quando;
        if (h.status_novo === 'RESOLVIDO') quando = resolucao;
        else if (h.status_novo === 'CONCLUIDO') quando = fechamento;
        else if (h.status_novo === 'PENDENTE') quando = abertura + (fim - abertura) * 0.5;
        else quando = abertura + Math.min(resposta * MIN * 0.6, (fim - abertura) * 0.2);
        await db.query('UPDATE historico_status_chamados SET data_alteracao=$3, tempo_no_status_seg=$4 WHERE id_cliente=$1 AND id=$2', [
          idCliente, h.id, d(quando), Math.max(0, Math.round((quando - anterior) / 1000)),
        ]);
        await db.query('UPDATE pausas_sla SET data_pausa=$3 WHERE id_cliente=$1 AND id_historico_origem=$2', [idCliente, h.id, d(quando)]);
        anterior = quando;
      }
      if (fechamento) {
        await db.query('UPDATE pesquisas_csat SET data_resposta=$3 WHERE id_cliente=$1 AND id_chamado=$2', [
          idCliente, c.id, d(Math.min(fechamento + 30 * MIN, AGORA - MIN)),
        ]);
      }
    }
    for (const v of plano.vinculos) {
      await db.query(
        'INSERT INTO chamados_problemas (id_cliente, id_chamado, id_problema) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [idCliente, v.chamado, v.problema],
      );
    }
    for (const p of plano.problemas) {
      await db.query(
        `UPDATE problemas SET data_identificacao=$3,
           data_resolucao = CASE WHEN data_resolucao IS NULL THEN NULL ELSE $4::timestamptz END WHERE id_cliente=$1 AND id=$2`,
        [idCliente, p.id, new Date(AGORA - p.dias * DIA), new Date(AGORA - 3 * DIA)],
      );
    }
    for (const m of plano.mudancas) {
      await db.query('UPDATE mudancas SET data_criacao=$3 WHERE id_cliente=$1 AND id=$2', [idCliente, m.id, new Date(AGORA - m.dias * DIA)]);
    }
    // Cada pessoa fica com poucas notificações por ler, em horários diferentes.
    await db.query(
      `UPDATE notificacoes n SET lida = (r.pos > 4), data_criacao = now() - (r.pos * interval '53 minutes')
         FROM (SELECT id, row_number() OVER (PARTITION BY id_usuario ORDER BY id DESC) AS pos
                 FROM notificacoes WHERE id_cliente = $1) r
        WHERE n.id_cliente = $1 AND n.id = r.id`,
      [idCliente],
    );
    await db.query('COMMIT');
  } catch (erro) {
    await db.query('ROLLBACK');
    throw erro;
  }
}

/** Abertura no passado, em dia útil e horário de expediente (Cuiabá, UTC-4). */
function aberturaPassada(diasAtras) {
  const data = new Date(AGORA - diasAtras * DIA);
  while (data.getUTCDay() === 0 || data.getUTCDay() === 6) data.setTime(data.getTime() - DIA);
  data.setUTCHours(12 + Math.floor(sorteio() * 8), Math.floor(sorteio() * 60), 0, 0);
  return Math.min(data.getTime(), AGORA - 3 * HORA);
}

function planejarTempos(indice, status, prioridade) {
  const [resposta, solucao] = POLITICAS[prioridade];
  if (status === 'CONCLUIDO') {
    // Espalhados em ~45 dias; alguns estouram o prazo para o indicador de SLA não ficar artificial.
    const estoura = indice % 9 === 4;
    const duracao = Math.round(solucao * (estoura ? entre(1.15, 1.6) : entre(0.15, 0.85)));
    const dias = Math.max(1 + (indice * 43) / 26, duracao / 1440 + 1);
    return { abertura: aberturaPassada(dias), duracao };
  }
  if (status === 'RESOLVIDO') {
    const duracao = Math.round(solucao * entre(0.2, 0.8));
    // Um em cada três foi resolvido há pouco, para o painel ter "resolvidos hoje".
    if (indice % 3 === 2) return { abertura: AGORA - (duracao + 20) * MIN, duracao };
    return { abertura: aberturaPassada(duracao / 1440 + 1 + (indice % 3)), duracao };
  }
  if (status === 'NOVO') return { abertura: Math.round(AGORA - resposta * MIN * entre(0.15, 0.9)), duracao: null };
  const atrasado = indice % 7 === 3;
  return { abertura: Math.round(AGORA - solucao * MIN * (atrasado ? 1.3 : entre(0.15, 0.7))), duracao: null };
}

/* ------------------------------------------------------------------ criação */
async function popular(db, idCliente) {
  const email = (u) => `${u}@${DOMINIO}`;
  const entrar = async (u) => (await api(null, 'POST', '/auth/login', { email: email(u), password: SENHA })).access_token;
  const A = await entrar('admin');

  passo('identidade visual');
  await api(A, 'PUT', '/branding', { nome_portal: 'Central de Serviços (Demonstração)' });

  passo('departamentos');
  const deptos = {};
  for (const [sigla, nome, pai] of DEPARTAMENTOS) {
    const r = await api(A, 'POST', '/admin/departamentos', { codigo_sigla: sigla, nome, ...(pai ? { id_departamento_pai: deptos[pai] } : {}) });
    deptos[sigla] = r.id;
  }

  passo('usuários');
  const ids = { admin: (await api(A, 'GET', '/auth/me')).id };
  for (const [u, nome, cargo, perfil, depto] of USUARIOS) {
    const r = await api(A, 'POST', '/admin/usuarios', { nome, email: email(u), senha_hash: SENHA, cargo, perfil, id_departamento: deptos[depto] });
    ids[u] = r.id;
  }
  for (const [sigla, , , responsavel] of DEPARTAMENTOS) {
    if (!ids[responsavel]) continue;
    await api(A, 'PATCH', `/departamentos/${deptos[sigla]}`, { id_responsavel: ids[responsavel] });
  }
  const token = { admin: A };
  for (const [u] of USUARIOS) token[u] = await entrar(u);
  const G = token['marina.albuquerque'];

  passo('solicitantes (pessoas sem acesso ao sistema)');
  const pessoas = {};
  for (const [i, [chave, nome, tipo, setor]] of SOLICITANTES.entries()) {
    const externo = tipo === 'EXTERNO';
    const dados = { email: externo ? `${chave}@example.com` : email(chave), cpf: cpfFicticio(i) };
    if (tipo === 'INTERNO') {
      // Internos não se cadastram pela tela: no sistema real virão do AD. Aqui são gravados como se tivessem vindo.
      const r = await db.query(
        `INSERT INTO solicitantes (id_cliente, tipo, nome, cpf, email, id_departamento, origem, id_externo)
         VALUES ($1, 'INTERNO', $2, $3, $4, $5, 'AD', $6) RETURNING id`,
        [idCliente, nome, dados.cpf, dados.email, deptos[setor] ?? null, `demo-${chave}`],
      );
      pessoas[chave] = r.rows[0].id;
      continue;
    }
    const r = await api(token['julia.amaral'], 'POST', '/solicitantes', { tipo, nome, ...dados, ...(setor ? { id_departamento: deptos[setor] } : {}) });
    pessoas[chave] = r.id;
  }

  passo('calendários, feriados e políticas de SLA');
  const calendario = {};
  for (const [chave, nome, dias, intervalos] of [
    ['expediente', 'Expediente administrativo (seg a sex)', [1, 2, 3, 4, 5], [['08:00', '12:00'], ['14:00', '18:00']]],
    ['24x7', 'Plantão 24 horas', [0, 1, 2, 3, 4, 5, 6], [['00:00', '23:59']]],
  ]) {
    const h = await api(A, 'POST', '/admin/horarios-comerciais', { nome, fuso_horario: 'America/Cuiaba' });
    calendario[chave] = h.id;
    for (const dia of dias) {
      for (const [inicio, fim] of intervalos) {
        await api(A, 'POST', `/admin/horarios-comerciais/${h.id}/intervalos`, { dia_semana: dia, hora_inicio: inicio, hora_fim: fim });
      }
    }
  }
  for (const [nome, dia, mes] of FERIADOS) await api(A, 'POST', '/admin/feriados', { nome, dia, mes });
  const rotulo = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Média', BAIXA: 'Baixa' };
  for (const [prioridade, [resposta, solucao, cal]] of Object.entries(POLITICAS)) {
    await api(A, 'POST', '/admin/politicas-sla', {
      nome: `SLA ${rotulo[prioridade]}`, prioridade_alvo: prioridade, tipo_chamado_alvo: 'AMBOS',
      tempo_resposta_min: resposta, tempo_resolucao_min: solucao, id_horario_comercial: calendario[cal],
    });
  }

  passo('equipes de suporte');
  const grupos = [];
  for (const [nome, descricao, membros] of GRUPOS) {
    const g = await api(A, 'POST', '/grupos-suporte', { nome, descricao });
    for (const [u, especialidade] of membros) {
      await api(A, 'POST', `/grupos-suporte/${g.id}/membros`, { id_usuario: ids[u], cargo_especialidade: especialidade });
    }
    grupos.push({ id: g.id, membros: membros.map(([u]) => u) });
  }

  passo('categorias');
  const categorias = {};
  for (const [nome, tipo, filhas] of CATEGORIAS) {
    const pai = await api(A, 'POST', '/categorias', { nome, tipo_aplicacao: tipo });
    categorias[nome] = pai.id;
    for (const filha of filhas) {
      categorias[filha] = (await api(A, 'POST', '/categorias', { nome: filha, tipo_aplicacao: tipo, id_categoria_pai: pai.id })).id;
    }
  }

  passo('ativos, especificações e manutenções');
  const ativos = {};
  for (const [codigo, nome, tipo, responsavel, status, specs] of ATIVOS) {
    const r = await api(A, 'POST', '/ativos', {
      codigo_patrimonio: codigo, nome, tipo_ativo: tipo, status,
      data_aquisicao: new Date(AGORA - Math.round(entre(90, 1400)) * DIA).toISOString(),
      ...(ids[responsavel] ? { id_usuario_atribuido: ids[responsavel] } : {}),
    });
    ativos[codigo] = r.id;
    const usadoPor = SOLICITANTES.find(([chave]) => chave === responsavel)?.[1];
    for (const [chave, valor] of Object.entries(usadoPor ? { ...specs, 'Usado por': usadoPor } : specs)) await api(A, 'POST', `/ativos/${r.id}/especificacoes`, { chave, valor });
  }
  for (const [codigo, tecnico, descricao, custo, inicio, fim] of [
    ['NB-0104', 'bruno.carvalho', 'Diagnóstico de superaquecimento e envio à assistência', 0, 6, null],
    ['SW-0503', 'diego.fontes', 'Substituição da fonte do switch', 480, 4, null],
    ['IMP-0201', 'camila.duarte', 'Troca do kit de tração do papel', 320.5, 40, 39],
    ['SRV-0302', 'elisa.prado', 'Expansão de memória do servidor de banco', 2890, 75, 74],
    ['PLT-0203', 'bruno.carvalho', 'Limpeza de cabeçotes e calibração', 150, 20, 20],
  ]) {
    await api(token[tecnico], 'POST', `/ativos/${ativos[codigo]}/manutencoes`, {
      descricao_servico: descricao, custo_manutencao: custo, data_inicio: new Date(AGORA - inicio * DIA).toISOString(),
      ...(fim ? { data_fim: new Date(AGORA - fim * DIA + 3 * HORA).toISOString() } : {}),
    });
  }

  passo('mapas de software');
  for (const [nome, descricao, ligacoes] of MAPAS) {
    const mapa = await api(A, 'POST', '/mapas-software', { nome, descricao });
    for (const [origem, destino] of ligacoes) {
      await api(A, 'POST', '/ativos/relacionamentos', {
        id_ativo_origem: ativos[origem], id_ativo_destino: ativos[destino], tipo_relacionamento: 'DEPENDE_DE', id_mapa: mapa.id,
      });
    }
  }

  passo('base de conhecimento');
  const categoriasKb = {};
  const usuarios = USUARIOS.map(([u]) => u);
  for (const [i, [categoria, titulo, status, conteudo]] of ARTIGOS.entries()) {
    categoriasKb[categoria] ??= (await api(A, 'POST', '/categorias-kb', { nome: categoria, descricao: `Artigos sobre ${categoria.toLowerCase()}.` })).id;
    const autor = ['camila.duarte', 'diego.fontes', 'elisa.prado', 'felipe.arruda'][i % 4];
    const artigo = await api(token[autor], 'POST', '/artigos-kb', { id_categoria: categoriasKb[categoria], titulo, conteudo, status });
    if (status !== 'PUBLICADO') continue;
    const leitores = usuarios.slice(0, 3 + ((i * 3) % (usuarios.length - 3)));
    for (const [k, u] of leitores.entries()) {
      await api(token[u], 'POST', `/artigos-kb/${artigo.id}/visualizar`);
      if (k % 2 === 0) await api(token[u], 'POST', `/artigos-kb/${artigo.id}/feedback`, { util: (k + i) % 7 !== 6 });
    }
  }

  passo(`chamados (${CHAMADOS.length}), com conversas, tempos e avaliações`);
  const plano = { chamados: [], problemas: [], mudancas: [], vinculos: [] };
  const chamados = [];
  for (const [i, [titulo, descricao, categoria, tipo, prioridade, g, solucao, patrimonio]] of CHAMADOS.entries()) {
    const status = STATUS_POR_POSICAO(i);
    const dono = patrimonio && ATIVOS.find((a) => a[0] === patrimonio)?.[3];
    const solicitante = pessoas[dono] ? dono : SOLICITANTES[i % SOLICITANTES.length][0];
    const criador = i % 3 === 2 ? 'natalia.brandao' : 'julia.amaral';
    const S = token[criador];
    const grupo = grupos[g];
    const tecnico = grupo.membros[i % grupo.membros.length];
    const T = token[tecnico];

    const c = await api(S, 'POST', '/chamados', {
      titulo, descricao, tipo, prioridade, id_categoria: categorias[categoria], id_solicitante: pessoas[solicitante],
      origem: um(['TELEFONE', 'TELEFONE', 'EMAIL', 'EMAIL', 'CHAT', 'PORTAL']),
      ...(patrimonio ? { id_ativo_afetado: ativos[patrimonio] } : {}),
    });
    chamados.push({ id: c.id, titulo, criador });
    plano.chamados.push({ id: c.id, prioridade, status, ...planejarTempos(i, status, prioridade) });

    if (REDMINE[titulo]) await api(T, 'PATCH', `/chamados/${c.id}/redmine`, { referencia: REDMINE[titulo] });

    if (status === 'NOVO') {
      // Metade fica sem ninguém, para a tela de Triagem ter o que mostrar.
      if (i % 2 === 0) await api(T, 'PATCH', `/chamados/${c.id}`, { id_grupo_responsavel: grupo.id });
      continue;
    }
    await api(T, 'PATCH', `/chamados/${c.id}`, { id_grupo_responsavel: grupo.id, id_tecnico_atribuido: ids[tecnico] });
    await api(T, 'PATCH', `/chamados/${c.id}/status`, { status_novo: 'EM_ATENDIMENTO' });
    await api(T, 'POST', `/chamados/${c.id}/comentarios`, { mensagem: um(['Chamado recebido, já estou verificando.', 'Olá! Vou analisar e retorno em breve.', 'Assumi o atendimento. Pode me confirmar desde quando ocorre?']) });
    if (i % 2 === 0) await api(S, 'POST', `/chamados/${c.id}/comentarios`, { mensagem: um(['Falei com o solicitante: começou hoje pela manhã.', 'O solicitante pode receber o técnico à tarde.', 'O solicitante informa que continua acontecendo.']) });
    if (i % 3 === 0) await api(T, 'POST', `/chamados/${c.id}/comentarios`, { mensagem: 'Nota interna: verificado o histórico do equipamento antes do atendimento.', tipo_visibilidade: 'INTERNO' });
    await api(T, 'POST', `/chamados/${c.id}/worklogs`, { descricao_atividade: 'Análise inicial e diagnóstico', tempo_trabalhado_min: Math.round(entre(10, 50)), data_execucao: new Date().toISOString() });

    if (status === 'PENDENTE') {
      await api(T, 'PATCH', `/chamados/${c.id}/status`, { status_novo: 'PENDENTE', motivo_pausa: MOTIVOS[i % MOTIVOS.length] });
      await api(T, 'POST', `/chamados/${c.id}/comentarios`, { mensagem: 'Atendimento em espera até recebermos o retorno necessário.' });
    }
    if (status === 'RESOLVIDO' || status === 'CONCLUIDO') {
      await api(T, 'POST', `/chamados/${c.id}/worklogs`, { descricao_atividade: 'Aplicação da solução e testes', tempo_trabalhado_min: Math.round(entre(15, 120)), data_execucao: new Date().toISOString() });
      await api(T, 'PATCH', `/chamados/${c.id}/status`, { status_novo: 'RESOLVIDO', resolucao: solucao });
    }
    if (status === 'CONCLUIDO') {
      await api(S, 'PATCH', `/chamados/${c.id}/status`, { status_novo: 'CONCLUIDO' });
      if (i % 5 !== 4) {
        const nota = um([5, 5, 5, 5, 4, 4, 4, 3]);
        const comentario = nota >= 4 ? um(ELOGIOS) : 'Demorou um pouco mais do que eu esperava.';
        await api(S, 'POST', '/pesquisas-csat', { id_chamado: c.id, nota_satisfacao: nota, ...(comentario ? { comentarios: comentario } : {}) });
      }
    }
  }
  const porTitulo = (t) => chamados.find((c) => c.titulo === t);

  passo('problemas');
  for (const [titulo, prioridade, descricao, status, causa, contorno, ligados, dias] of [
    ['Quedas recorrentes na rede do térreo', 'ALTA', 'Vários incidentes de lentidão e queda no térreo em poucas semanas.', 'SOB_INVESTIGACAO', null, null, ['Lentidão geral na rede do térreo', 'Link de internet instável'], 9],
    ['Lentidão no Sistema de Licenciamento', 'CRITICA', 'Consultas lentas e erros ao emitir licença em horários de pico.', 'ERRO_CONHECIDO', 'Consultas sem índice e pool de conexões pequeno no servidor de aplicação.', 'Reiniciar o serviço de aplicação nos horários de pico.', ['Sistema de Licenciamento lento', 'Erro ao emitir licença', 'Portal de licenciamento indisponível'], 21],
    ['Atolamentos frequentes nas impressoras', 'MEDIA', 'Chamados repetidos de papel preso nas impressoras antigas.', 'RESOLVIDO', 'Roletes desgastados e papel armazenado em local úmido.', 'Usar a bandeja manual.', ['Impressora do Protocolo atolando papel', 'Scanner não envia para a pasta'], 38],
    ['Aumento de e-mails de phishing', 'ALTA', 'Usuários relatam mensagens fraudulentas pedindo senha.', 'ERRO_CONHECIDO', 'Filtro de e-mail com regras desatualizadas.', 'Orientar os usuários e bloquear remetentes reportados.', ['E-mail suspeito pedindo senha', 'Conta com tentativas de acesso estranhas'], 14],
  ]) {
    const [primeiro, ...demais] = ligados.map((t) => porTitulo(t).id);
    const p = await api(G, 'POST', '/problemas', { titulo, descricao, prioridade, id_chamado: primeiro, ...(causa ? { causa_raiz: causa } : {}), ...(contorno ? { solucao_contorno: contorno } : {}) });
    if (status !== 'SOB_INVESTIGACAO') await api(G, 'PATCH', `/problemas/${p.id}`, { status });
    plano.problemas.push({ id: p.id, dias });
    for (const chamado of demais) plano.vinculos.push({ chamado, problema: p.id });
  }

  passo('mudanças');
  const mudancas = {};
  for (const [chave, titulo, tipo, status, inicio, horas, descricao, dias] of [
    ['switch', 'Substituir o switch de acesso do térreo', 'NORMAL', 'APROVACAO', 4, 3, 'Troca do equipamento com falhas por um novo.', 5],
    ['banco', 'Atualizar o banco de dados do Licenciamento', 'NORMAL', 'APROVACAO', 6, 4, 'Atualização de versão com ganho de desempenho.', 8],
    ['patch', 'Aplicar correções de segurança nos servidores', 'PADRAO', 'AGENDADA', 2, 2, 'Pacote mensal de correções.', 3],
    ['wifi', 'Ampliar a cobertura Wi-Fi do auditório', 'NORMAL', 'EM_IMPLEMENTACAO', -1, 48, 'Instalação de dois pontos de acesso.', 12],
    ['backup', 'Nova rotina de backup do servidor de arquivos', 'PADRAO', 'CONCLUIDA', -20, 3, 'Backup diário com cópia em outro local.', 30],
    ['firewall', 'Regra emergencial no firewall contra ataque', 'EMERGENCIAL', 'CONCLUIDA', -9, 1, 'Bloqueio de origem maliciosa.', 9],
    ['email', 'Migrar o filtro de e-mail', 'NORMAL', 'RASCUNHO', 15, 6, 'Troca da solução de filtragem de e-mail.', 2],
  ]) {
    const janela = new Date(AGORA + inicio * DIA);
    janela.setUTCHours(23, 0, 0, 0);
    const m = await api(G, 'POST', '/mudancas', {
      titulo, descricao, tipo_mudanca: tipo,
      justificativa: 'Reduzir falhas recorrentes e riscos para o serviço.',
      plano_impacto: 'Indisponibilidade curta fora do expediente. Setores avisados com antecedência.',
      plano_testes: 'Validar o acesso aos sistemas principais logo após a execução.',
      plano_retorno: 'Restaurar a configuração anterior a partir do backup.',
      janela_inicio: janela.toISOString(), janela_fim: new Date(janela.getTime() + horas * HORA).toISOString(),
    });
    if (status !== 'RASCUNHO') await api(G, 'PATCH', `/mudancas/${m.id}`, { status });
    mudancas[chave] = m.id;
    plano.mudancas.push({ id: m.id, dias });
  }

  passo('aprovações');
  const aprovacao = async (quem, aprovador, alvo, descricao, decisao, justificativa) => {
    const a = await api(token[quem], 'POST', '/aprovacoes', { ...alvo, id_aprovador: ids[aprovador], descricao });
    if (decisao) await api(token[aprovador], 'POST', `/aprovacoes/${a.id}/decisao`, { status: decisao, ...(justificativa ? { justificativa_aprovador: justificativa } : {}) });
  };
  await aprovacao('diego.fontes', 'marina.albuquerque', { id_mudanca: mudancas.switch }, 'Aprovar a troca do switch do térreo na janela proposta.');
  await aprovacao('elisa.prado', 'admin', { id_mudanca: mudancas.banco }, 'Aprovar a atualização do banco de dados do Licenciamento.');
  const mapas = porTitulo('Licença adicional de software de mapas');
  await aprovacao(mapas.criador, 'admin', { id_chamado: mapas.id }, 'Autorizar a compra de duas licenças adicionais do software de mapas.');
  const externo = porTitulo('Criar acesso para consultor externo');
  await aprovacao(externo.criador, 'rafael.nogueira', { id_chamado: externo.id }, 'Autorizar acesso temporário de 60 dias para o consultor.', 'APROVADO', 'Aprovado pelo prazo do contrato.');
  const monitor = porTitulo('Solicito segundo monitor');
  await aprovacao(monitor.criador, 'marina.albuquerque', { id_chamado: monitor.id }, 'Autorizar a entrega de um segundo monitor.', 'REJEITADO', 'Sem estoque no momento. Reavaliar no próximo trimestre.');

  passo('distribuindo as datas no passado');
  await retroagir(db, idCliente, plano);
}

/* ------------------------------------------------------------------ principal */
async function principal() {
  if (!BANCO) throw new Error('Defina DIRECT_URL ou DATABASE_URL.');
  if (SENHA.length < 8 || !/[A-Za-z]/.test(SENHA) || !/\d/.test(SENHA)) throw new Error('DEMO_SENHA precisa de 8+ caracteres, com letra e número.');
  const db = new pg.Client({ connectionString: BANCO.replace(/([?&])schema=[^&]*&?/, '$1').replace(/[?&]$/, '') });
  await db.connect();
  try {
    const demos = await listarDemos(db);
    const ativas = demos.filter((d) => d.status === 'ATIVO');

    if (OPCOES.has('--desativar')) {
      for (const d of ativas) await db.query(`UPDATE clientes SET status = 'INATIVO' WHERE id = $1`, [d.id]);
      console.log(ativas.length ? `Demonstração desativada (${ativas.length}). Ninguém mais entra nela.` : 'Não há demonstração ativa.');
      return;
    }
    if (OPCOES.has('--reativar')) {
      const ultima = demos.at(-1);
      if (!ultima) return console.log('Nenhuma demonstração foi criada ainda.');
      if (!ativas.length) await db.query(`UPDATE clientes SET status = 'ATIVO' WHERE id = $1`, [ultima.id]);
      return console.log('Demonstração ativa. Use a senha mostrada quando ela foi criada.');
    }
    if (ativas.length && !OPCOES.has('--novo')) {
      console.log('Já existe uma demonstração ativa. Nada foi alterado.');
      console.log('  --novo       desativa a atual e cria outra, com senha nova');
      console.log('  --desativar  apenas desativa');
      process.exitCode = 1;
      return;
    }

    // Confere a API antes de mexer no banco.
    await api(null, 'GET', '/health');
    for (const d of ativas) await db.query(`UPDATE clientes SET status = 'INATIVO' WHERE id = $1`, [d.id]);

    console.log('Criando a organização de demonstração...');
    const idCliente = await criarOrganizacao(db, demos.length + 1);
    try {
      await popular(db, idCliente);
    } catch (erro) {
      await db.query(`UPDATE clientes SET status = 'INATIVO' WHERE id = $1`, [idCliente]);
      console.error('\nFalhou no meio. A demonstração incompleta foi desativada; corrija e rode de novo.');
      throw erro;
    }

    console.log('\nPronto! Entre no sistema com uma destas contas (todas usam a mesma senha):\n');
    console.log(`  Administrador  admin@${DOMINIO}`);
    console.log(`  Gestora        marina.albuquerque@${DOMINIO}`);
    console.log(`  Técnico        bruno.carvalho@${DOMINIO}`);
    console.log(`  Técnica        elisa.prado@${DOMINIO}`);
    console.log(`  Criadora       julia.amaral@${DOMINIO}`);
    console.log(`\n  Senha: ${SENHA}`);
    console.log('\nAnote a senha: ela não será mostrada de novo.');
  } finally {
    await db.end();
  }
}

principal().catch((erro) => {
  console.error(erro.message ?? erro);
  process.exitCode = 1;
});
