"use client"

import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import type { SoapStoreState } from "./types"

type ContextStepProps = {
  context: SoapStoreState["context"]
  setContext: SoapStoreState["setContext"]
  maybeAutoExecute: () => void
}

export function ContextStep({ context, setContext, maybeAutoExecute }: ContextStepProps) {
  return (
    <fieldset className="space-y-3 rounded-xl border p-3">
      <legend className="px-1 text-sm font-medium text-muted-foreground">2. Contexto de execução</legend>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3 lg:grid-cols-5">
        <Field>
          <FieldLabel htmlFor="soap-coligada">Coligada</FieldLabel>
          <Input id="soap-coligada"
            type="number"
            value={context.coligate ?? ""}
            onChange={(e) => setContext({ coligate: e.target.value === "" ? null : Number(e.target.value) })}
            onBlur={maybeAutoExecute}
            className="w-full"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="soap-filial">Filial</FieldLabel>
          <Input id="soap-filial"
            type="number"
            value={context.branch ?? ""}
            onChange={(e) => setContext({ branch: e.target.value === "" ? null : Number(e.target.value) })}
            onBlur={maybeAutoExecute}
            className="w-full"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="soap-nivel">Nível de Ensino</FieldLabel>
          <Input id="soap-nivel"
            type="number"
            value={context.levelEducation ?? ""}
            onChange={(e) =>
              setContext({ levelEducation: e.target.value === "" ? null : Number(e.target.value) })
            }
            onBlur={maybeAutoExecute}
            className="w-full"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="soap-sistema">Código do Sistema</FieldLabel>
          <Input id="soap-sistema"
            value={context.codSystem}
            onChange={(e) => setContext({ codSystem: e.target.value })}
            onBlur={maybeAutoExecute}
            className="w-full"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="soap-usuario">Usuário</FieldLabel>
          <Input id="soap-usuario"
            value={context.user}
            onChange={(e) => setContext({ user: e.target.value })}
            onBlur={maybeAutoExecute}
            className="w-full"
          />
        </Field>
      </div>
    </fieldset>
  )
}
