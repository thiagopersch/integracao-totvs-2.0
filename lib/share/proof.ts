import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";

/**
 * Proof that a TOTVS primary key was handed to the visitor by the server. The checklist's "records"
 * and "related" calls name a ReadRecord key; without the proof a visitor could read any record of a
 * whitelisted Data Server just by guessing keys. The proof is bound to the link, the checklist, the
 * processo and the Data Server, so it is no use anywhere else.
 */
export type PrimaryKeyScope = { linkId: string; checklistId: string; processoId: string; dataserverCode: string };

let cachedKey: Buffer | null = null;

function proofKey(): Buffer {
  if (cachedKey) return cachedKey;
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 16) throw new Error("AUTH_SECRET ausente");
  cachedKey = Buffer.from(hkdfSync("sha256", secret, "integracao-totvs:share-link", "checklist-proof-v1", 32));
  return cachedKey;
}

function mac(scope: PrimaryKeyScope, primaryKey: string): Buffer {
  const message = JSON.stringify([scope.linkId, scope.checklistId, scope.processoId, scope.dataserverCode, primaryKey]);
  return createHmac("sha256", proofKey()).update(message).digest().subarray(0, 18);
}

export function signPrimaryKey(scope: PrimaryKeyScope, primaryKey: string): string {
  return mac(scope, primaryKey).toString("base64url");
}

export function verifyPrimaryKey(scope: PrimaryKeyScope, primaryKey: string, proof: string): boolean {
  if (typeof proof !== "string" || proof.length !== 24) return false;
  const expected = mac(scope, primaryKey);
  const given = Buffer.from(proof, "base64url");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
