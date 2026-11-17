#!/usr/bin/env bash
# deploy-grandchef.sh — Déploie le WEB sur le compte Vercel du Grand Chef (projet assograndchef-web, plan Hobby).
#
# POURQUOI : Vercel Hobby bloque tout déploiement (même lancé en CLI) dont le DERNIER COMMIT n'est pas signé par le
#   propriétaire du compte (« commit author did not have contributing access »). Tes commits sont signés Lcdcommunity
#   (compte du client) : on crée donc un commit TECHNIQUE VIDE signé Grand Chef, on déploie, puis on le RETIRE
#   (`git reset --soft`) pour qu'il ne parte jamais sur le dépôt du client (où une signature donikodigital serait bloquée).
#
# USAGE (Git Bash, depuis n'importe où dans le dépôt) :
#   1) git add . && git commit -m "..." && git deploy      # d'abord le client / les dépôts, comme d'habitude
#   2) bash deploy-grandchef.sh                              # puis le Grand Chef
#
# PRÉREQUIS (une seule fois) : npm i -g vercel · vercel login (doniko.digital@gmail.com) · vercel link
#   (scope DonikoDigital → projet assograndchef-web).
# Ne fait AUCUN push. Variables facultatives : GC_NAME, GC_EMAIL pour changer l'identité Grand Chef.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

GC_NAME="${GC_NAME:-donikodigital}"
GC_EMAIL="${GC_EMAIL:-doniko.digital@gmail.com}"
MSG="redeploy vercel"

if ! command -v vercel >/dev/null 2>&1; then
  echo "❌ La CLI Vercel est absente : npm i -g vercel"; exit 1
fi
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "❌ Des modifications ne sont pas commitées. Commite d'abord (étape 1), puis relance ce script."; exit 1
fi

HEAD_BEFORE="$(git rev-parse HEAD)"
echo "▶ Dernier commit réel : $(git log -1 --format='%h %s')"

git -c user.name="$GC_NAME" -c user.email="$GC_EMAIL" commit --allow-empty -q -m "$MSG"

# Retire le commit technique quoi qu'il arrive (succès, échec ou Ctrl+C), sans toucher aux fichiers.
cleanup() {
  if [ "$(git log -1 --format=%s)" = "$MSG" ] && [ "$(git log -1 --format=%ae)" = "$GC_EMAIL" ]; then
    git reset --soft "$HEAD_BEFORE" -q
    echo "✔ Commit technique retiré — dépôt revenu à $(git log -1 --format=%h)."
  fi
}
trap cleanup EXIT

vercel --prod