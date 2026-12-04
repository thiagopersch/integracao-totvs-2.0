/** What a client or requester record lacks to be contacted, or null when it is complete. */
export function missingContact(record: { email?: string | null; phone?: string | null }): string | null {
  const email = !record.email?.trim()
  const phone = !record.phone?.trim()
  if (email && phone) return "Sem e-mail e telefone"
  if (email) return "Sem e-mail"
  if (phone) return "Sem telefone"
  return null
}
