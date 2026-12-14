// Client-safe contract of /api/rubeus-integrator. Log contents hold personal data: the page keeps
// them in memory only and destroys them when the user leaves.

export interface IntegratorLogRow {
  id: number
  /** TOTVS sentence code, e.g. "RB.INT.CAP.003". */
  sentence: string
  uri: string
  request: string | null
  response: string | null
  /** "yyyy-MM-dd HH:mm:ss", as Rubeus sends it. */
  created_at: string
}

export interface IntegratorOption {
  value: string
  label: string
}

export interface IntegratorOptions {
  /** One per sentence code; `value` holds every id Rubeus has for it, comma separated. */
  sentences: IntegratorOption[]
  methods: IntegratorOption[]
}

export interface IntegratorFilter {
  sentenceIds: number[]
  methods: string[]
  /** "yyyy-MM-dd"; both or neither. */
  from?: string
  to?: string
  success: boolean[]
}
