import { cache } from "react";
import { auth } from "@/auth";

export type RequestContext = {
  userId: string;
  email: string;
  role: string;
  organizationId: string;
  permissions: string[];
  allowedClientIds: string[];
};

export class PasswordChangeRequiredError extends Error {
  constructor() {
    super("Redefina sua senha para continuar");
    this.name = "PasswordChangeRequiredError";
  }
}

/**
 * Memoized per request (React `cache`): a page and the 5–10 lookup actions it awaits used to each
 * decode the session (and possibly hit the DB) separately.
 */
export const getRequestContext = cache(async function getRequestContext(): Promise<RequestContext> {
  const session = await auth();
  if (!session?.user) {
    throw new Error("Contexto de autenticação ausente");
  }
  // The proxy only redirects pages: Server Actions posted to /reset-password itself would still run.
  if (session.user.changePassword) throw new PasswordChangeRequiredError();

  return {
    userId: session.user.id,
    email: session.user.email || "",
    role: session.user.role,
    organizationId: session.user.organizationId,
    permissions: session.user.permissions || [],
    allowedClientIds: session.user.allowedClientIds || [],
  };
});

export async function getCurrentOrganizationId(): Promise<string> {
  const { organizationId } = await getRequestContext();
  return organizationId;
}
