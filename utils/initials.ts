/** First letter of the first name and of the last surname: "Tiago de Souza Persch" → "TP". */
export function initials(name: string) {
  const parts = name.split(/\s+/).filter(Boolean)
  const picked = parts.length > 1 ? [parts[0], parts[parts.length - 1]] : parts
  return picked.map((part) => part[0].toUpperCase()).join("")
}
