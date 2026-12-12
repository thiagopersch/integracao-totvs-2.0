#!/usr/bin/env bash
# Gera um APK de release instalável (dist/integracao-totvs.apk) para copiar para o celular.
# Uso: npm run android:apk
#
# O APK sai assinado com a chave de depuração do projeto Android gerado: serve para instalar em
# aparelhos da equipe. Para publicar na Play Store, use npm run build:cloud:android (EAS) ou
# configure uma chave de upload própria.
set -euo pipefail

cd "$(dirname "$0")/.."

if ! /usr/libexec/java_home -v 17 >/dev/null 2>&1 && ! command -v java >/dev/null 2>&1; then
  echo "Java 17 não encontrado. Rode: npm run doctor" >&2
  exit 1
fi
if /usr/libexec/java_home -v 17 >/dev/null 2>&1; then
  export JAVA_HOME="$(/usr/libexec/java_home -v 17)"
fi
export ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [ ! -d "$ANDROID_HOME/platform-tools" ]; then
  echo "Android SDK não encontrado em $ANDROID_HOME. Rode: npm run doctor" >&2
  exit 1
fi

[ -d node_modules/expo ] || npm install

echo "→ Gerando o projeto Android (expo prebuild)…"
npx expo prebuild --platform android --no-install

echo "→ Compilando o APK de release (pode levar alguns minutos na primeira vez)…"
(cd android && ./gradlew assembleRelease --console=plain)

apk="android/app/build/outputs/apk/release/app-release.apk"
if [ ! -f "$apk" ]; then
  echo "APK não encontrado em $apk" >&2
  exit 1
fi
mkdir -p dist
version=$(node -p 'require("./app.json").expo.version')
out="dist/integracao-totvs-$version.apk"
cp "$apk" "$out"

echo ""
echo "✔ APK pronto: mobile/$out"
echo "  Instale no celular conectado por USB: adb install -r $out"
echo "  Ou envie o arquivo para o celular e abra (permita \"instalar apps desconhecidos\")."
