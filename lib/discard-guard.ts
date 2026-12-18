// Rules of the global "discard changes?" confirmation (dialogs, sheets and edit pages). Pure, so
// they are unit-tested without a DOM; components/ui/discard-guard.tsx reads the element and asks.

/**
 * Words of a button that throws away what was typed (exact match, case/space-insensitive).
 * "Voltar" is left out on purpose: inside a dialog it goes back a wizard step, keeping the input.
 */
const CANCEL_WORDS = new Set(["cancelar", "fechar"])

/** Field hints (placeholder/aria-label/name) that mark a search or filter box, not an edit. */
const SEARCH_HINT = /^(buscar|pesquisar|filtrar|procurar|search)\b/i

/** ARIA roles of custom controls (MUI Checkbox, Switch, Select options…) whose click edits a value. */
const EDIT_ROLES = new Set(["checkbox", "switch", "radio", "option", "menuitemcheckbox", "menuitemradio", "slider"])

function clean(value: string | null | undefined) {
  return (value ?? "").replace(/\s+/g, " ").trim().toLowerCase()
}

export type ButtonInfo = { text?: string | null; ariaLabel?: string | null; type?: string | null; explicit?: boolean }

/**
 * A click that closes a form without saving: a button whose whole label is "Cancelar" or "Fechar"
 * (also as aria-label, for icon buttons), or one marked `data-discard`.
 */
export function isDiscardButton({ text, ariaLabel, type, explicit }: ButtonInfo) {
  if (explicit) return true
  if (type === "submit") return false
  return CANCEL_WORDS.has(clean(text)) || CANCEL_WORDS.has(clean(ariaLabel))
}

export type FieldInfo = {
  type?: string | null
  placeholder?: string | null
  ariaLabel?: string | null
  name?: string | null
  role?: string | null
}

/** Search and filter boxes change nothing to save: typing in them does not make a dialog dirty. */
export function isSearchField({ type, placeholder, ariaLabel, name, role }: FieldInfo) {
  if (type === "search" || role === "searchbox") return true
  return [placeholder, ariaLabel, name].some((hint) => SEARCH_HINT.test((hint ?? "").trim()))
}

/** Whether a click on an element with this ARIA role changes a value (checkbox, switch, option…). */
export function isEditRole(role: string | null | undefined) {
  return !!role && EDIT_ROLES.has(role)
}
