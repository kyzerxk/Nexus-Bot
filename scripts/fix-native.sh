#!/bin/sh
# fix-native.sh — S'assure que better-sqlite3 a un binaire natif Linux valide
# avant de démarrer le bot, peu importe ce que le Volume Railway a pu écraser
# ou l'état des permissions après un transfert de fichiers.
#
# Étape 1 : redonne les droits d'exécution aux scripts de node_modules/.bin
#           (perdus lors d'un zip/transfert depuis un système qui ne gère
#           pas les permissions Unix, ex: Windows). C'est ce qui causait
#           l'erreur "prebuild-install: Permission denied".
# Étape 2 : tente prebuild-install (télécharge un binaire Linux déjà compilé,
#           rapide, ne nécessite ni Python ni compilateur).
# Étape 3 : si ça échoue quand même, tente d'installer Python + outils de
#           compilation puis compile le module depuis les sources.

set -e

echo "[fix-native] Réparation des permissions node_modules/.bin ..."
chmod +x node_modules/.bin/* 2>/dev/null || true
chmod +x node_modules/better-sqlite3/build/Release/*.node 2>/dev/null || true

echo "[fix-native] Tentative de récupération du binaire précompilé (prebuild-install) ..."
cd node_modules/better-sqlite3
if node ../prebuild-install/bin.js --runtime=node 2>/dev/null; then
  echo "[fix-native] OK via prebuild-install."
  cd ../..
else
  cd ../..
  echo "[fix-native] prebuild-install indisponible, tentative de compilation depuis les sources ..."
  if command -v python3 >/dev/null 2>&1; then
    echo "[fix-native] Python3 déjà présent."
  else
    echo "[fix-native] Python3 absent, installation ..."
    (apt-get update -y && apt-get install -y python3 make g++) || \
      echo "[fix-native] Impossible d'installer Python3 automatiquement (pas de droits apt ?)."
  fi
  npm rebuild better-sqlite3 --build-from-source
fi

echo "[fix-native] Vérification finale ..."
node -e "require('better-sqlite3'); console.log('[fix-native] better-sqlite3 OK.')"
