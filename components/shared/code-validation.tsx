"use client"

import { useState } from "react"
import { Loader2, ShieldAlert, ShieldCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Combobox } from "@/components/ui/combobox"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/lib/toast"

export type ValidationClient = { id: string; name: string }
export type ValidationTbc = { id: string; name: string; clientId: string }

type ValidateAction = (tbcId: string, code: string) => Promise<{ success: boolean; valid?: boolean; error?: string }>

/**
 * State of the "validate this code on a client's TBC" step of the Dataserver/Process forms.
 * `entityLabel` is the lowercase name used in the messages ("dataserver", "processo").
 */
export function useCodeValidation(code: string | undefined, entityLabel: string, validate: ValidateAction) {
  const [clientId, setClientId] = useState("")
  const [tbcId, setTbcId] = useState("")
  const [validating, setValidating] = useState(false)
  const [validatedCode, setValidatedCode] = useState<string | null>(null)

  async function handleValidate() {
    if (!tbcId) { toast.error("Selecione um TBC para validar"); return }
    if (!code?.trim()) { toast.error(`Informe o código do ${entityLabel}`); return }

    setValidating(true)
    try {
      const result = await validate(tbcId, code.trim())
      if (!result.success) {
        toast.error(result.error || `Erro ao validar ${entityLabel}`)
      } else if (result.valid) {
        setValidatedCode(code)
        toast.success(`Código válido — pode salvar o ${entityLabel}`)
      } else {
        setValidatedCode(null)
        toast.error(`Código de ${entityLabel} inválido nesse TBC`)
      }
    } finally {
      setValidating(false)
    }
  }

  return {
    clientId,
    tbcId,
    validating,
    isValidated: !!code && code === validatedCode,
    handleValidate,
    selectClient(id: string) {
      if (id === clientId) return
      setClientId(id)
      setTbcId("")
      setValidatedCode(null)
    },
    selectTbc(id: string) {
      setTbcId(id)
      setValidatedCode(null)
    },
    invalidate: () => setValidatedCode(null),
    reset() {
      setClientId("")
      setTbcId("")
      setValidatedCode(null)
    },
  }
}

export function CodeValidationFields({
  clients,
  tbcs,
  validation,
}: {
  clients: ValidationClient[]
  tbcs: ValidationTbc[]
  validation: ReturnType<typeof useCodeValidation>
}) {
  const { clientId, tbcId, validating, isValidated } = validation
  const clientTbcs = tbcs.filter((t) => t.clientId === clientId)

  return (
    <>
      <Field>
        <FieldLabel htmlFor="validationClient">Cliente</FieldLabel>
        <Combobox
          id="validationClient"
          items={clients.map((c) => ({ value: c.id, label: c.name }))}
          value={clientId || null}
          onValueChange={validation.selectClient}
          placeholder="Selecionar cliente..."
          disabled={validating}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="validationTbc">TBC para validação</FieldLabel>
        <div className="flex items-center gap-2">
          <Select
            items={clientTbcs.map((t) => ({ value: t.id, label: t.name }))}
            value={tbcId || null}
            onValueChange={(v) => validation.selectTbc(v || "")}
            disabled={!clientId || validating}
          >
            <SelectTrigger id="validationTbc" className="w-full">
              <SelectValue
                placeholder={!clientId ? "Selecione um cliente" : clientTbcs.length ? "Selecionar TBC..." : "Cliente sem TBC ativo"}
              />
            </SelectTrigger>
            <SelectContent>
              {clientTbcs.map((t) => (
                <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button type="button" variant="secondary" onClick={validation.handleValidate} disabled={!tbcId || validating} className="shrink-0">
            {validating ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : isValidated ? <ShieldCheck className="h-4 w-4 mr-2" /> : <ShieldAlert className="h-4 w-4 mr-2" />}
            Validar
          </Button>
        </div>
      </Field>
    </>
  )
}
