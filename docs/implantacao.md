# Implantação no servidor (Rocky Linux)

Sobe tudo junto: Postgres, API, front, Nginx e backup diário. O banco é criado vazio e a API aplica as
migrações e cria o administrador inicial sozinha.

## Antes de começar

- VM Rocky Linux com as portas 80 e 443 de entrada e saída para `github.com`, `ghcr.io`,
  `registry-1.docker.io` e `download.docker.com`.
- Usuário com `sudo`. Troque a senha inicial e use chave SSH.

## Primeira vez

```bash
sudo dnf -y install git
git clone https://github.com/josericardo03/glpi-front.git
cd glpi-front
bash deploy/subir-tudo.sh --url http://teste-glpi.sema.mt.gov.br
```

O `subir-tudo.sh` clona a API ao lado (`../glpi-back`), instala o Docker e libera o firewall, cria o `.env`
com segredos aleatórios, constrói as imagens, sobe os cinco serviços e liga a atualização automática.
Mostra o login do administrador **uma única vez**. Depois abra o endereço no navegador.

Cada etapa também roda separada: `preparar-servidor.sh`, `iniciar.sh` e `atualizacao-automatica.sh`.
Com `--imagens` ele usa as imagens prontas do `ghcr.io` em vez de construir no servidor.

> **Guarde o `.env`.** A senha do Postgres fica gravada no volume do banco. Se o arquivo se perder, a API
> não entra mais no banco. Faça uma cópia fora do servidor.

## Depois de subir

1. Entre como administrador e **troque a senha**.
2. Administração → Integrações: configure o SMTP e faça um envio de teste.
3. Administração → Identidade Visual: envie o logotipo e publique.

## Atualizar

```bash
cd glpi-back  && git pull
cd ../glpi-front && git pull
bash deploy/iniciar.sh
```

Os dados ficam nos volumes `pgdata` e `anexos`, então reconstruir não apaga nada. Para baixar imagens
prontas do `ghcr.io` em vez de construir no servidor, use `bash deploy/iniciar.sh --imagens`.

## HTTPS

1. Peça à SEMA o certificado do domínio e coloque em `certs/`: `fullchain.pem` (certificado + cadeia) e
   `privkey.pem`.
2. `cp nginx/https.conf.example nginx/default.conf`
3. `docker compose up -d --force-recreate nginx`
4. Em `.env`, troque `APP_URL` para `https://...` e rode `docker compose up -d`.

## Redmine (opcional)

Para o vínculo feito só com o número do chamado virar link, acrescente no `.env`
`REDMINE_URL=https://endereco-do-redmine` e rode `docker compose up -d`. Quem colar o link completo não precisa disso.

## AD (usuários internos)

Acrescente no `.env` e rode `docker compose up -d`:

```bash
LDAP_URL=ldap://matrinxa1.sema.mt.gov.br
LDAP_BASE_DN=OU=1 - USUARIOS,OU=SEMA-MT,DC=sema,DC=mt,DC=gov,DC=br
LDAP_USUARIO=CN=...,OU=Conta de Servicos,...   # conta de serviço só de leitura
LDAP_SENHA=...
```

A sincronização roda todo dia a partir das 2h (`LDAP_HORA`) e pelo botão **Sincronizar com o AD** na aba
Solicitantes (administrador). Ignora contas desativadas, logins terminados em `admin` e a pasta "Conta de Servicos".
Com `LDAP_URL` e `LDAP_BASE_DN` preenchidos, a tela de login ganha a aba **Conta da rede**: a pessoa entra com o
login e a senha do Windows; no primeiro acesso pede acesso, e um administrador autoriza em **Usuários**
(escolhendo o perfil). Para desligar só essa aba: `LDAP_LOGIN=false`. Se o AD não aceitar `login@sema.mt.gov.br`,
defina `LDAP_FORMATO_LOGIN='SEMA\{login}'`.

Teste antes se a VM alcança o AD: `timeout 5 bash -c "</dev/tcp/matrinxa1.sema.mt.gov.br/389" && echo ok`.

## Backup

Roda sozinho a cada 24 h e guarda 14 dias no volume `backups`. Esse volume fica **no mesmo servidor**:
copie periodicamente para outro lugar. Detalhes e restauração em `glpi-back/docs/operacao.md`.

```bash
docker compose exec backup sh /backup/backup.sh   # backup agora
```

## CI/CD

- **CI:** a cada push, o GitHub roda lint, testes e build nos dois repositórios.
- **Imagens:** a cada push na `main`, o GitHub publica as imagens no `ghcr.io`.
- **CD:** o servidor busca as imagens novas sozinho, a cada 5 minutos (`deploy/atualizacao-automatica.sh`,
  agendado no cron; registro em `~/glpi-atualizar.log`). Rode `bash deploy/atualizar.sh` para forçar agora,
  e `bash deploy/atualizacao-automatica.sh --desligar` para parar.

Para o servidor baixar as imagens, os pacotes `glpi-back` e `glpi-front` do GitHub precisam ser públicos
ou o servidor precisa de `docker login ghcr.io` com um token `read:packages`.

O deploy por SSH dos workflows (`atualizar` em `docker.yml`) **não serve para este servidor**: ele tem IP
interno e os servidores do GitHub não o alcançam. Ele só roda se a variável `DEPLOY_HOST` existir, então
fica desligado. Se um dia você usar um servidor com IP público e ligá-lo, o workflow **sobrescreve o `.env`**
com os segredos do GitHub: copie para lá os mesmos valores do `.env` atual (principalmente
`POSTGRES_PASSWORD`, `JWT_SECRET` e `INTEGRACOES_SECRET`).

## Problemas comuns

| Sintoma | O que olhar |
|---|---|
| `permission denied` no Nginx ou no backup | SELinux: `sudo ausearch -m avc -ts recent`. Os volumes já usam `:z`. Não desligue o SELinux. |
| `docker compose pull` ou o build não baixa nada | Saída para `ghcr.io` e `registry-1.docker.io` bloqueada; confira o proxy/firewall da rede. |
| Contêineres sem internet depois de mexer no firewall | `sudo systemctl restart docker` (o firewalld descarta as regras do Docker). |
| Anexos não gravam | `docker compose logs api`. A pasta `/dados/anexos` precisa pertencer ao usuário `nestjs` (a imagem já faz isso). |
| API não sobe | `docker compose logs api`; a migração que falhou aparece pelo nome. |
| Esqueci a senha do admin | Está no `.env` (`SEED_ADMIN_PASSWORD`), mas só vale se ela ainda não foi trocada no sistema. |

Comandos úteis: `docker compose ps`, `docker compose logs -f api`, `docker compose restart api`.
