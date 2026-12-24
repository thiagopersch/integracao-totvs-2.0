/** Values that replace a data subject's personal fields. The id keeps records distinct (User.email is unique). */
export function anonymousIdentity(id: string) {
  return { name: `Titular removido ${id.slice(0, 8)}`, email: `removido-${id}@anonimizado.invalid` }
}
