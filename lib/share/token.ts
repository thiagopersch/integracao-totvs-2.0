import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";

/** 32 random bytes → 43 base64url chars (256 bits of entropy). */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
/** 12 random bytes → 16 base64url chars. Not a secret: it only names the page URL and the cookie. */
const PUBLIC_ID_PATTERN = /^[A-Za-z0-9_-]{16}$/;

export const SHARE_PIN_MIN_LENGTH = 6;
export const SHARE_PIN_MAX_LENGTH = 32;

export function generateShareToken(): string {
  return randomBytes(32).toString("base64url");
}

export function generatePublicId(): string {
  return randomBytes(12).toString("base64url");
}

/** Only this hash is stored; a high-entropy token needs no slow hash. */
export function hashShareToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedShareToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function isWellFormedPublicId(value: unknown): value is string {
  return typeof value === "string" && PUBLIC_ID_PATTERN.test(value);
}

export function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, 10);
}

export function verifyPin(pin: string, hash: string): Promise<boolean> {
  return bcrypt.compare(pin, hash);
}

/** Salted hash of an IP for the access log — enough to tell visitors apart, useless as an address. */
export function hashIp(ip: string, salt: string): string {
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
