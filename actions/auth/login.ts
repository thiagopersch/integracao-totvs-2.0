"use server"

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn, signOut, auth } from "@/auth";
import { authService } from "@/services/auth.service";
import { loginSchema, resetPasswordSchema } from "@/schemas/auth.schema";
import { passwordSchema } from "@/lib/validators";
import { getClientIp } from "@/lib/client-ip";
import { headers } from "next/headers";
import { securitySettingsService } from "@/services/security-settings.service";
import { rateLimit } from "@/lib/rate-limiter";
import { logger } from "@/lib/logger";
import { PasswordChangeRequiredError } from "@/lib/tenant";
import { parseTwoFactorErrorCode, TWO_FACTOR_MESSAGES } from "@/lib/two-factor";

export async function loginAction(formData: FormData) {
  const data = {
    email: formData.get("email") as string,
    password: formData.get("password") as string,
  };

  // Keyed per source IP + account: one attacker can't lock everybody out (the old fixed
  // "login:internal" key was shared by all users), and authorize() caps attempts per account.
  const ip = getClientIp(await headers());
  const { loginPerIpMaxAttempts, loginPerIpWindowMinutes } = await securitySettingsService.getForEmail(String(data.email ?? ""));
  const rateCheck = await rateLimit(
    `login:${ip}:${String(data.email ?? "").toLowerCase()}`,
    loginPerIpWindowMinutes * 60 * 1000,
    loginPerIpMaxAttempts
  );

  if (!rateCheck.allowed) {
    return { success: false, error: "Muitas tentativas. Tente novamente mais tarde." };
  }

  const parsed = loginSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  try {
    const code = String(formData.get("code") ?? "").trim();
    await signIn("credentials", {
      ...parsed.data,
      ...(code && { code }),
      ...(formData.get("codeByEmail") === "true" && { codeByEmail: "true" }),
      redirect: false,
    });
  } catch (error) {
    const second = error instanceof CredentialsSignin ? parseTwoFactorErrorCode(error.code) : null;
    if (second) {
      return { success: false, error: TWO_FACTOR_MESSAGES[second.problem], twoFactor: second };
    }
    if (error instanceof CredentialsSignin && error.code.startsWith("rate_limited:")) {
      const minutes = Number(error.code.split(":")[1]);
      return { success: false, error: `Muitas tentativas. Tente novamente em ${minutes} minuto(s).` };
    }
    if (error instanceof AuthError) {
      return { success: false, error: "Credenciais inválidas" };
    }
    throw error;
  }

  logger.info("User logged in", { email: data.email });

  return { success: true };
}

export async function logoutAction() {
  await signOut({ redirect: false });
  return { success: true };
}

export async function completeForcedPasswordReset(formData: FormData) {
  const session = await auth();
  if (!session?.user) {
    return { success: false, error: "Sessão inválida" };
  }

  const data = {
    newPassword: formData.get("newPassword") as string,
    confirmPassword: formData.get("confirmPassword") as string,
  };

  const parsed = resetPasswordSchema.safeParse(data);
  if (!parsed.success) {
    return { success: false, error: "Dados inválidos", errors: parsed.error.flatten().fieldErrors };
  }

  const result = await authService.completeForcedReset(session.user.id, parsed.data.newPassword);
  if (!result.success) return result;

  // The session cookie still says `changePassword` (it's only re-read from the DB once a minute),
  // so the proxy would send the user straight back here: issue a new session now.
  try {
    await signIn("credentials", { email: result.email, password: parsed.data.newPassword, redirect: false });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
    // E.g. the per-account rate limit: drop the stale session so /login is reachable.
    await signOut({ redirect: false });
    return { success: true as const, redirectTo: "/login" };
  }

  // The proxy forwards to the first page the user can open when they have no dashboard access.
  return { success: true as const, redirectTo: "/" };
}

export async function changePasswordAction(formData: FormData) {
  // The user is always the session's — never an id sent by the client (that allowed guessing and
  // changing any user's password).
  const session = await auth();
  if (!session?.user) {
    return { success: false, error: "Sessão inválida" };
  }
  if (session.user.changePassword) {
    return { success: false, error: new PasswordChangeRequiredError().message };
  }
  const userId = session.user.id;

  const currentPassword = formData.get("currentPassword") as string;
  const newPassword = formData.get("newPassword") as string;
  if (!currentPassword || !newPassword) {
    return { success: false, error: "Dados incompletos" };
  }

  const parsed = passwordSchema(true).safeParse(newPassword);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Senha inválida" };
  }

  const { changePasswordMaxAttempts, changePasswordWindowMinutes } = await securitySettingsService.getForUser(userId);
  const changeWindow = changePasswordWindowMinutes * 60 * 1000;
  if (!(await rateLimit(`change-password:${userId}`, changeWindow, changePasswordMaxAttempts)).allowed) {
    return { success: false, error: "Muitas tentativas. Tente novamente mais tarde." };
  }

  return authService.changePassword(userId, currentPassword, parsed.data);
}
