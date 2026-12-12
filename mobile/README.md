# Integração TOTVS — app (Android e iOS)

App de celular do sistema Integração TOTVS. Usa a mesma conta, as mesmas permissões e os mesmos dados do sistema web, através da API `/api/mobile/v1` do back-end.

Ele foi feito com **Expo (SDK 58) + React Native**. Um único código gera o app de Android e o de iOS.

## O que o app faz

| Tela | O que tem |
| --- | --- |
| **Entrar** | E-mail e senha da conta do sistema. O endereço do servidor pode ser trocado no mesmo lugar. Se o sistema pedir troca de senha, o app abre essa tela antes de tudo. |
| **Início** | Saudação e atalhos. Quem tem acesso ao dashboard vê também, por mês: horas, demandas, uso do contrato por cliente, e distribuição por status, prioridade, tipo e analista. |
| **Demandas** | Busca, período (mês a mês ou todos), filtros, ordenação e total de horas. Rolagem infinita e "puxar para atualizar". |
| **Demanda** | Todos os campos da demanda, com editar, duplicar e excluir. Numa demanda repetida, o app pergunta se a ação vale para "somente esta" ou "esta e as seguintes". |
| **Nova / editar demanda** | Mesmas regras do formulário web, listadas abaixo da tabela. |
| **Notificações** | Todas ou só as não lidas, "marcar todas como lidas" e contador na aba. A notificação de um projeto abre o projeto. |
| **Projetos** | Busca, status, "meus projetos", progresso, saúde e seus motivos, horas contra o orçamento, datas, equipe e fases. |
| **Despesas** | Lista do mês com o total. Criar, editar (toque) e excluir (toque longo). |
| **Mais / Perfil** | Nome, alterar senha, tema (sistema, claro ou escuro), versão e servidor, e Sair. |

O formulário de demanda segue estas regras do web:
- Os campos vêm em cascata: Cliente, depois Setores, depois Solicitantes. Quando só existe uma opção, ela é escolhida sozinha.
- Projeto e tarefa são opcionais.
- O horário pode terminar no dia seguinte, e a duração aparece enquanto você digita.
- Uma demanda que passa da virada do mês é salva como duas, e o app avisa antes.
- A demanda pode ser repetida (todo dia, dias úteis, dias da semana escolhidos etc.).
- O app avisa quando as horas passam do contrato do cliente.
- Se você tentar sair com alterações não salvas, o app pede confirmação.

Cada botão e cada aba aparecem só para quem tem a permissão correspondente no sistema, a mesma do web. O servidor confere essas permissões de novo em cada chamada.

Estes módulos continuam só no sistema web: administração, TBC/SOAP, Rubeus, mapeador, documentação, agenda e relatórios.

## Segurança

- **A senha nunca é guardada.** O app guarda apenas um token de acesso, no cofre do aparelho (Keychain no iOS, Keystore no Android).
- **O token dura 30 dias** e é renovado quando o app volta para a tela, se tiver passado mais de 6 horas.
- **O acesso é conferido a cada chamada.** Se o usuário for desativado ou perder a permissão, o app volta para a tela de entrada.
- **Sair apaga o token do aparelho.**

---

## 1. Testar rápido, sem compilar nada (Expo Go)

É o jeito mais rápido de ver o app no celular.

1. Instale o app **Expo Go** no celular (App Store ou Play Store).
2. No Mac, dentro desta pasta:

   ```bash
   cd mobile
   npm install
   npm start
   ```

3. Abra o app no celular:
   - **iPhone:** aponte a câmera para o QR code do terminal.
   - **Android:** use a opção "Scan QR code" do Expo Go.

O celular e o Mac precisam estar na mesma rede Wi-Fi. Se não estiverem, use `npm run start:tunnel`.

## 2. Preparar o Mac para compilar (uma vez)

Rode `npm run doctor`. Ele confere tudo e mostra o comando para resolver cada item que faltar. O resumo é este:

```bash
# Comum
brew install node watchman

# iOS
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept
xcodebuild -downloadPlatform iOS        # simulador do iOS (ou Xcode → Settings → Components)
brew install cocoapods

# Android
brew install --cask zulu@17 android-studio
```

Depois de instalar o Android Studio:
1. Abra o Android Studio uma vez e conclua o assistente. É ele que baixa o SDK.
2. Crie um emulador em **Device Manager**.
3. Adicione estas linhas ao `~/.zshrc`:

   ```bash
   export ANDROID_HOME=$HOME/Library/Android/sdk
   export PATH=$PATH:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools
   ```

## 3. Compilar e rodar

| Comando | O que faz |
| --- | --- |
| `npm run ios` | Compila e abre no simulador do iPhone. |
| `npm run android` | Compila e abre no emulador, ou num celular Android ligado por USB com "Depuração USB" ativa. |
| `npm run android:apk` | Gera o arquivo **`dist/integracao-totvs-1.0.0.apk`** para instalar em qualquer Android. |
| `npm run ios:release` | Versão otimizada (Release) no simulador ou no iPhone. |

As pastas `ios/` e `android/` são geradas automaticamente a partir do `app.json`. Não edite essas pastas à mão e não as envie para o Git.

## 4. Instalar nos aparelhos

### Android

Rode `npm run android:apk` e escolha um destes jeitos:
- Ligue o celular por USB e rode `adb install -r dist/integracao-totvs-1.0.0.apk`.
- Ou envie o `.apk` para o celular (WhatsApp, Drive, e-mail), abra o arquivo e permita "instalar apps desconhecidos".

O APK local sai assinado com a chave de depuração. Ele serve para os aparelhos da equipe, mas não para a Play Store. Para a Play Store, use o build na nuvem (perfil `production`).

### iPhone ligado ao Mac

1. Conecte o iPhone por cabo.
2. Ative o **Modo de Desenvolvedor**: Ajustes → Privacidade e Segurança.
3. Rode:

   ```bash
   npx expo run:ios --device --configuration Release
   ```

4. Na primeira vez, o Xcode pede um time de assinatura:
   - Abra o arquivo `.xcworkspace` da pasta `ios/` no Xcode.
   - Vá em **Signing & Capabilities** e escolha seu Apple ID em **Team**.
   - Rode o comando do passo 3 de novo.

Com um Apple ID gratuito, o app instalado vale por 7 dias. Com a conta do Apple Developer Program, vale por 1 ano.

### Compilar na nuvem, sem Xcode nem Android Studio

Você precisa de uma conta gratuita em expo.dev.

```bash
npm run build:cloud:android   # gera um APK e um link para baixar no celular
npm run build:cloud:ios       # gera um build de iOS para distribuição interna (precisa do Apple Developer Program)
```

No iOS, para mandar à equipe pelo **TestFlight**, rode:

```bash
npx eas-cli@latest build -p ios --profile production
npx eas-cli@latest submit -p ios
```

## 5. Servidor

O app vem apontado para **https://perschtech.vercel.app**. Para usar outro servidor:
1. Na tela de entrada, toque em **Alterar**, ao lado do servidor.
2. Informe o endereço.

Para testar com o sistema rodando no Mac (`npm run dev` na raiz do projeto), use o IP do Mac na rede. Exemplo: `http://192.168.0.10:3000`.
- `http://` só é aceito em endereços de rede local.
- Na internet o app exige `https://`.

O servidor precisa ter a API do app publicada, que fica em `app/api/mobile/v1` neste repositório. Se não tiver, o app mostra: "Este servidor não tem a API do aplicativo."

O padrão do servidor fica em `app.json` → `expo.extra.defaultServerUrl`.

## 6. Verificações

```bash
npm run typecheck   # TypeScript
npm run lint        # ESLint (regras do Expo e do React Compiler)
npm test            # testes das regras de horário, recorrência, cascata, formatação e senha
npm run doctor      # ambiente de compilação
npx expo-doctor     # configuração e versões do Expo
```

## Estrutura

```
mobile/
  app.json                 nome, ícones, id do pacote, servidor padrão
  eas.json                 perfis de build na nuvem
  scripts/                 doctor.sh e build-android-apk.sh
  src/app/                 telas (cada arquivo é uma rota do Expo Router)
    (tabs)/                Início, Demandas, Notificações, Mais
    demand/                detalhe e formulário de demanda
    projects/  expenses/   projetos e despesas
  src/api/                 cliente HTTP, tipos e hooks (React Query)
  src/auth/                sessão (token no cofre do aparelho)
  src/components/          componentes visuais (botões, listas, seletores, datas)
  src/lib/                 regras puras e testadas (horário, recorrência, cascata, formatação)
  src/theme/               cores claro/escuro e espaçamentos
```

## Problemas comuns

| Sintoma | O que fazer |
| --- | --- |
| "Sem conexão com o servidor" | Confira a internet e o endereço do servidor. No Expo Go, o Mac e o celular precisam estar na mesma rede, ou use `npm run start:tunnel`. |
| "Este servidor não tem a API do aplicativo" | O back-end desse endereço ainda não tem as rotas `/api/mobile/v1`. Publique a versão nova do sistema. |
| `xcode-select: error` ou `CommandLineTools` | Rode `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`. |
| Erro de CocoaPods | Rode `brew install cocoapods` e depois `npx expo prebuild -p ios --clean`. |
| `SDK location not found` (Android) | Defina `ANDROID_HOME` (veja o passo 2) e abra o Android Studio uma vez. |
| Mudei o `app.json` (ícone, nome, id) | Rode `npx expo prebuild --clean` antes de compilar de novo. |
