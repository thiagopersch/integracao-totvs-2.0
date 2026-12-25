import { CircleCheck } from "lucide-react"
import { cn } from "@/lib/utils"

type SoapStepsProps = {
  targetReady: boolean
  contextReady: boolean
  /** undefined when the chosen method has no guided parameters. */
  paramsReady: boolean | undefined
  answered: boolean
}

/** Where the call stands. It only points the way: nothing is hidden or blocked by it. */
export function SoapSteps({ targetReady, contextReady, paramsReady, answered }: SoapStepsProps) {
  const steps = [
    { label: "Destino", done: targetReady },
    { label: "Contexto", done: contextReady },
    ...(paramsReady === undefined ? [] : [{ label: "Parâmetros", done: targetReady && paramsReady }]),
    { label: "Executar", done: answered },
  ]
  const next = steps.findIndex((step) => !step.done)
  return (
    <ol aria-label="Passos da chamada" className="flex flex-wrap gap-2 text-sm">
      {steps.map((step, index) => (
        <li
          key={step.label}
          aria-current={index === next ? "step" : undefined}
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-3 py-1 text-muted-foreground",
            index === next && "border-primary font-medium text-foreground"
          )}
        >
          {step.done ? <CircleCheck className="size-4 text-primary" /> : <span>{index + 1}.</span>}
          {step.label}
          <span className="sr-only">{step.done ? " (concluído)" : " (pendente)"}</span>
        </li>
      ))}
    </ol>
  )
}
