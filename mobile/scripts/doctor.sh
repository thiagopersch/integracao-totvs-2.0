#!/usr/bin/env bash
# Confere se o Mac tem o necessário para compilar o app (iOS e Android) e diz como resolver o que faltar.
# Uso: npm run doctor
set -u

ok=0
warn=0
pass() { printf "  \033[32m✔\033[0m %s\n" "$1"; }
fail() { printf "  \033[31m✘\033[0m %s\n      → %s\n" "$1" "$2"; ok=1; }
note() { printf "  \033[33m!\033[0m %s\n      → %s\n" "$1" "$2"; warn=1; }

cd "$(dirname "$0")/.."

echo ""
echo "Geral"
if command -v node >/dev/null 2>&1; then
  major=$(node -p 'process.versions.node.split(".")[0]')
  if [ "$major" -ge 20 ]; then pass "Node $(node -v)"; else fail "Node $(node -v) é antigo" "brew install node (precisa da versão 20 ou mais nova)"; fi
else
  fail "Node não encontrado" "brew install node"
fi
if [ -d node_modules/expo ]; then pass "Dependências instaladas"; else fail "Dependências não instaladas" "npm install (dentro da pasta mobile)"; fi
if command -v watchman >/dev/null 2>&1; then pass "Watchman"; else note "Watchman não instalado (opcional, deixa o recarregamento mais rápido)" "brew install watchman"; fi

echo ""
echo "iOS (Xcode)"
if [ "$(uname)" != "Darwin" ]; then
  note "Não é um Mac" "O app de iOS só compila no macOS; use npm run build:cloud:ios"
else
  dev_dir=$(xcode-select -p 2>/dev/null || true)
  if [ -d /Applications/Xcode.app ]; then
    pass "Xcode instalado"
    case "$dev_dir" in
      *Xcode*.app*) pass "Xcode selecionado ($dev_dir)";;
      *) fail "As ferramentas de linha de comando apontam para '$dev_dir', não para o Xcode" "sudo xcode-select -s /Applications/Xcode.app/Contents/Developer && sudo xcodebuild -license accept";;
    esac
    if xcrun simctl list runtimes 2>/dev/null | grep -q "iOS"; then
      pass "Simulador de iOS disponível"
    else
      fail "Nenhum simulador de iOS instalado" "Abra o Xcode → Settings → Components e baixe a plataforma iOS (ou: xcodebuild -downloadPlatform iOS)"
    fi
  else
    fail "Xcode não instalado" "Instale o Xcode pela App Store"
  fi
  if command -v pod >/dev/null 2>&1; then pass "CocoaPods $(pod --version 2>/dev/null)"; else fail "CocoaPods não instalado" "brew install cocoapods"; fi
fi

echo ""
echo "Android"
if /usr/libexec/java_home -v 17 >/dev/null 2>&1 || { command -v java >/dev/null 2>&1 && java -version 2>&1 | grep -qE 'version "(17|21)'; }; then
  pass "Java 17 (JDK)"
else
  fail "Java 17 não encontrado" "brew install --cask zulu@17  (depois feche e abra o terminal)"
fi
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
if [ -d "$sdk/platform-tools" ]; then
  pass "Android SDK ($sdk)"
  if [ -z "${ANDROID_HOME:-}" ]; then
    note "ANDROID_HOME não definido" "Adicione ao ~/.zshrc: export ANDROID_HOME=\$HOME/Library/Android/sdk; export PATH=\$PATH:\$ANDROID_HOME/emulator:\$ANDROID_HOME/platform-tools"
  fi
  if [ -x "$sdk/emulator/emulator" ] && [ -n "$("$sdk/emulator/emulator" -list-avds 2>/dev/null)" ]; then
    pass "Emulador Android criado"
  else
    note "Nenhum emulador Android criado" "Android Studio → Device Manager → Create device (ou conecte um celular com Depuração USB)"
  fi
else
  fail "Android SDK não encontrado" "brew install --cask android-studio, abra o Android Studio uma vez e conclua o assistente (ele baixa o SDK)"
fi

echo ""
if [ $ok -eq 0 ]; then
  echo "Tudo certo para compilar. Próximos passos: npm run ios | npm run android | npm run android:apk"
else
  echo "Resolva os itens marcados com ✘ e rode npm run doctor de novo."
  echo "Sem instalar nada: npm start e abra no app Expo Go (veja o README)."
fi
[ $warn -eq 0 ] || echo "Itens com ! são recomendações e não impedem a compilação."
exit $ok
