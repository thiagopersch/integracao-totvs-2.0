/** Forced password reset (the admin set a temporary password): the only screen until it is done. */
import { useSession } from "@/auth/session";
import { PasswordForm } from "@/components/password-form";
import { Banner, Button, Screen } from "@/components/ui";

export default function ResetPasswordScreen() {
  const { signOut, user } = useSession();
  return (
    <Screen keyboard>
      <Banner tone="info" message={`Olá, ${user?.name ?? ""}! Por segurança, defina uma nova senha para continuar.`} />
      <PasswordForm mode="reset" />
      <Button title="Sair" variant="ghost" icon="log-out-outline" onPress={() => void signOut()} />
    </Screen>
  );
}
