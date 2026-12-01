"use client"

import { useEffect, useEffectEvent, useState } from "react"
import type { UseFormSetValue } from "react-hook-form"
import type { PsDocsFormInput } from "@/schemas/ps-docs.schema"

/**
 * Portal cookie of a react-hook-form tool page: held in React state and mirrored into the form.
 * Don't read it with `useWatch`: when the page is hidden, the form's watchers are unsubscribed
 * before the cookie is wiped, so they would keep the old value and show it again on the way back.
 */
export function useFormCookie(setValue: UseFormSetValue<PsDocsFormInput>) {
  const [cookie, setCookie] = useState("")
  const mirror = (value: string) => setValue("cookie", value, { shouldValidate: true })

  // Back on a page that was left: let the form's validation see the cleared value.
  const revalidate = useEffectEvent(() => mirror(cookie))
  useEffect(() => {
    revalidate()
  }, [])

  const change = (value: string) => {
    setCookie(value)
    mirror(value)
  }
  return [cookie, change] as const
}
