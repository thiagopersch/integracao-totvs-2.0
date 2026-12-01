import type { UserRoleLevel } from "@/generated/prisma/client";

declare module "@auth/core/types" {
  interface Session {
    user: {
      id: string;
      role: UserRoleLevel;
      organizationId: string;
      permissions: string[];
      allowedClientIds: string[];
      changePassword: boolean;
      themeColor: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    role: UserRoleLevel;
    organizationId: string;
    permissions: string[];
    allowedClientIds: string[];
    changePassword: boolean;
    themeColor?: string | null;
    /** Sign-in time (ms) — sessions older than the user's last password change are rejected. */
    authAt?: number;
    /** Last time role/permissions were re-read from the DB (ms). */
    refreshedAt?: number;
    /** `users.updated_at` (ms) the token was built from — a different value in the DB forces a refresh. */
    accessStamp?: number;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: UserRoleLevel;
    organizationId: string;
    permissions: string[];
    allowedClientIds: string[];
    changePassword: boolean;
    themeColor?: string | null;
    /** Sign-in time (ms) — sessions older than the user's last password change are rejected. */
    authAt?: number;
    /** Last time role/permissions were re-read from the DB (ms). */
    refreshedAt?: number;
    /** `users.updated_at` (ms) the token was built from — a different value in the DB forces a refresh. */
    accessStamp?: number;
  }
}
