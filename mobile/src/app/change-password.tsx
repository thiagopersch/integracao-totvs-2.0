/** Profile → Alterar senha. Other devices and the web are signed out; this one gets a new token. */
import { router } from "expo-router";

import { PasswordForm } from "@/components/password-form";
import { Banner, Screen } from "@/components/ui";

export default function ChangePasswordScreen() {
  return (
    <Screen keyboard>
      <Banner tone="info" message="Ao alterar a senha, as outras sessões (web e outros aparelhos) serão encerradas." />
      <PasswordForm mode="change" onDone={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
    </Screen>
  );
}
