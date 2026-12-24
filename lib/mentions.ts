const plain = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()

/** People written as "@Full Name", or "@First" when only one person has that first name. */
export function findMentions(text: string, people: { id: string; name: string }[]): string[] {
  const content = plain(text)
  const mentioned = (name: string) => {
    for (let at = content.indexOf(`@${name}`); at >= 0; at = content.indexOf(`@${name}`, at + 1)) {
      const next = content[at + name.length + 1]
      if (!next || !/[a-z0-9]/.test(next)) return true
    }
    return false
  }
  const first = (name: string) => plain(name).split(/\s+/)[0]!
  return people
    .filter((person) => mentioned(plain(person.name)) || (people.filter((p) => first(p.name) === first(person.name)).length === 1 && mentioned(first(person.name))))
    .map((person) => person.id)
}
