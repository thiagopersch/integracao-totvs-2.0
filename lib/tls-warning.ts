/** Why the password of a TPI/TPC test would not be protected on the way, or null. */
export function tlsWarning(portalLink: string, validateCertificate: boolean): string | null {
  if (/^\s*http:\/\//i.test(portalLink)) return "Link sem HTTPS: a senha trafega sem criptografia."
  if (!validateCertificate) return "Certificado não será validado: use só em portais de teste, pois a senha pode ser interceptada."
  return null
}
