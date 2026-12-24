"use client"

import { createContext, useCallback, useContext, useMemo, useState } from "react"
import { savePreferenceAction } from "@/actions/preferences"
import type { Preferences } from "@/lib/preferences"
import { toast } from "@/lib/toast"

type PreferencesContextValue = { values: Preferences; save: (key: string, value: unknown) => void }

// Outside the dashboard (public pages, tests) there is nothing stored and nothing to save.
const PreferencesContext = createContext<PreferencesContextValue>({ values: {}, save: () => {} })

export function PreferencesProvider({ initial, children }: { initial: Preferences; children: React.ReactNode }) {
  const [values, setValues] = useState(initial)
  const save = useCallback((key: string, value: unknown) => {
    setValues((current) => ({ ...current, [key]: value }))
    void savePreferenceAction(key, value).then((result) => {
      if (!result.success) toast.error(result.error)
    })
  }, [])
  const context = useMemo(() => ({ values, save }), [values, save])
  return <PreferencesContext.Provider value={context}>{children}</PreferencesContext.Provider>
}

export function usePreference<T>(key: string): [T | undefined, (value: T) => void] {
  const { values, save } = useContext(PreferencesContext)
  const set = useCallback((value: T) => save(key, value), [save, key])
  return [values[key] as T | undefined, set]
}
