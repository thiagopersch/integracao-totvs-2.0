/** Words that change data or structure: none of them belongs in a query we hand to someone. */
const FORBIDDEN = /\b(insert|update|delete|merge|drop|alter|create|truncate|exec|execute|grant|revoke|deny|into|backup|restore|shutdown|openrowset|opendatasource|xp_\w+|sp_\w+)\b/i

/** Comments, quoted texts and bracketed names say nothing about what the statement does. */
const NOISE = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"]*"|\[[^\]]*\]/g

/** A single SELECT (or WITH … SELECT). Errs on the side of refusing. */
export function isReadOnlySql(sql: string): boolean {
  const bare = sql.replace(NOISE, " ").trim().replace(/;\s*$/, "")
  return /^(select|with)\b/i.test(bare) && !bare.includes(";") && !FORBIDDEN.test(bare)
}
