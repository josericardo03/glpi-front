#!/usr/bin/env bash
# Cria a organização "Demonstração" com dados fictícios, para apresentar o sistema.
# Os dados reais não são tocados. Rode no servidor, com o sistema no ar:
#
#   bash deploy/popular-demo.sh              # cria (recusa se já houver uma ativa)
#   bash deploy/popular-demo.sh --novo       # desativa a anterior e cria outra
#   bash deploy/popular-demo.sh --desativar  # esconde a demonstração (ninguém entra)
#   bash deploy/popular-demo.sh --reativar
#
# Para escolher a senha das contas de demonstração:  DEMO_SENHA='...' bash deploy/popular-demo.sh
set -euo pipefail
cd "$(dirname "$0")/.."

docker compose ps --status running --services | grep -x api >/dev/null || { echo "A API não está no ar. Rode antes: bash deploy/iniciar.sh" >&2; exit 1; }

# O script entra pela entrada padrão e roda dentro do contêiner da API (que já tem Node, pg e bcrypt).
docker compose exec -T -e DEMO_SENHA="${DEMO_SENHA:-}" api node --input-type=module - "$@" < deploy/demo/popular-demo.mjs
