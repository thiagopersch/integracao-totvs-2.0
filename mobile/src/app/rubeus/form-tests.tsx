/** Testes automatizados (web rubeus/form-tests): reading tests and the guided automation of the ficha. */
import { useQuery } from "@tanstack/react-query"
import { Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { Alert } from "react-native"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { Banner, Button, Card, Muted, Screen, SectionTitle, TextField } from "@/components/ui"
import { CheckList, type Check } from "@/modules/rubeus/checks"
import { RubeusConnection } from "@/modules/rubeus/connection"
import { saveGeneration } from "@/modules/rubeus/history"
import { cookieReady, usePortalProcesses, usePortals } from "@/modules/rubeus/portal"

type CheckResult = {
  success: boolean
  error?: string
  fieldStatus?: "success" | "failed" | "skipped"
  fieldValue?: string
  fieldReason?: string
  ruleCheck?: { passed: boolean }
  navigatedAway?: boolean
  pendingConfirmation?: boolean
}
type StageList = { tituloPortal?: string; stages: { ref: unknown; label: string }[]; fieldCatalogEntries: unknown; actionCatalogEntries?: unknown; catalogWarnings?: string[] }

export default function FormTestsScreen() {
  const [clientId, setClientId] = useState("")
  const [cookie, setCookie] = useState("")
  const [portalId, setPortalId] = useState("")
  const [idPs, setIdPs] = useState("")
  const [pageUrl, setPageUrl] = useState("")
  const [crmDomain, setCrmDomain] = useState("")
  const [running, setRunning] = useState<"tests" | "automation" | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [checks, setChecks] = useState<Check[]>([])
  const [automation, setAutomation] = useState<Check[]>([])
  const [paused, setPaused] = useState<"user" | "confirmation" | null>(null)
  const control = useRef<"run" | "pause" | "stop">("run")
  const run = useRef<{ id: string; list: Check[] } | null>(null)
  // Leaving the screen stops whatever is running.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      const pending = run.current
      run.current = null
      if (pending) void rpcWithTimeout(30_000, "rubeus.ficha.finalize", pending.id, "stopped").catch(() => undefined)
    }
  }, [])

  const availability = useQuery({
    queryKey: ["rubeus-ficha-availability"],
    queryFn: () => rpcWithTimeout<{ reason: string | null }>(30_000, "rubeus.ficha.availability"),
  })
  const portals = usePortals(cookie)
  const portalList = portals.data?.portals ?? []
  const portal = portalId || (portalList.length === 1 ? String(portalList[0].id) : "")
  const processes = usePortalProcesses(cookie, portal ? [portal] : [])

  const save = (kind: "tests" | "automation", list: Check[]) => {
    if (!list.length) return
    const failed = list.filter((c) => c.status === "failed").length
    void saveGeneration({
      clientId,
      tool: "FORM_TESTS",
      title: `${kind === "tests" ? "Testes" : "Automação"} — PS ${idPs} (${failed ? `${failed} falha(s)` : "sem falhas"})`,
      params: { idPortal: portal, idPs, pageUrl: pageUrl.trim(), crmDomain: crmDomain.trim(), kind },
      result: { checks: kind === "tests" ? list : [], automationChecks: kind === "automation" ? list : [] },
    }).catch((e) => setError(`Não foi salvo no histórico: ${errorMessage(e)}`))
  }

  /** Same order as the web: page, discovery, then stage by stage; stops at the first critical error. */
  const runTests = async () => {
    setRunning("tests")
    setError(null)
    setAutomation([])
    let list: Check[] = [
      ...(pageUrl.trim() ? [{ id: "page", label: "Conectividade da página pública da ficha", status: "pending" as const }] : []),
      { id: "discovery", label: "Autenticação e descoberta do processo seletivo", status: "pending" },
    ]
    const update = (id: string, patch: Partial<Check>) => {
      list = list.map((c) => (c.id === id ? { ...c, ...patch } : c))
      setChecks(list)
    }
    setChecks(list)
    let current = list[0].id
    let started = Date.now()
    const begin = (id: string) => {
      current = id
      started = Date.now()
      update(id, { status: "running" })
    }
    try {
      if (pageUrl.trim()) {
        begin("page")
        const res = await rpcWithTimeout<{ httpStatus?: number; durationMs: number }>(90_000, "rubeus.ficha.page", pageUrl.trim())
        update("page", { status: "success", durationMs: res.durationMs, message: `HTTP ${res.httpStatus}` })
      }
      begin("discovery")
      const stages = await rpcWithTimeout<StageList>(180_000, "rubeus.stages", cookie, {
        idPortal: portal,
        idPs,
        crmDomain: crmDomain.trim(),
      })
      update("discovery", {
        status: "success",
        durationMs: Date.now() - started,
        message: `Processo "${stages.tituloPortal ?? idPs}" — ${stages.stages.length} etapa(s) ativa(s) encontrada(s)`,
        warnings: stages.catalogWarnings,
      })
      list = [...list, ...stages.stages.map((s, i) => ({ id: `stage-${i}`, label: `Etapa: ${s.label}`, status: "pending" as const }))]
      setChecks(list)
      for (const [i, stage] of stages.stages.entries()) {
        if (!alive.current) return
        begin(`stage-${i}`)
        const res = await rpcWithTimeout<{ etapa: { passos: unknown[] }; warnings?: string[] }>(180_000, "rubeus.stage", cookie, {
          idPortal: portal,
          idPs,
          stage: stage.ref,
          fieldCatalogEntries: stages.fieldCatalogEntries,
          actionCatalogEntries: stages.actionCatalogEntries,
        })
        const unresolved = JSON.stringify(res.etapa).match(/campo #\d+/g)?.length ?? 0
        update(current, {
          status: "success",
          durationMs: Date.now() - started,
          message: `${res.etapa.passos.length} passo(s) — ${unresolved === 0 ? "todos os campos resolvidos" : `${unresolved} campo(s) não resolvido(s) (aparecem como "campo #id")`}`,
          warnings: res.warnings,
        })
      }
    } catch (e) {
      update(current, { status: "failed", durationMs: Date.now() - started, error: errorMessage(e) })
    } finally {
      setRunning(null)
      save("tests", list)
    }
  }

  const finalize = async (reason: "completed" | "stopped" | "error") => {
    const current = run.current
    run.current = null
    if (current) await rpcWithTimeout(60_000, "rubeus.ficha.finalize", current.id, reason).catch(() => undefined)
  }

  const runChecks = async (confirmFinal: boolean) => {
    const current = run.current
    if (!current) return
    setRunning("automation")
    setPaused(null)
    control.current = "run"
    let list = current.list
    const update = (index: number, patch: Partial<Check>) => {
      list = list.map((c, i) => (i === index ? { ...c, ...patch } : c))
      current.list = list
      setAutomation(list)
    }
    let finished = false
    try {
      let i = list.findIndex((c) => c.status === "pending")
      while (i >= 0 && i < list.length) {
        if (!alive.current) return
        if ((control.current as string) === "stop") {
          await finalize("stopped")
          finished = true
          return
        }
        if ((control.current as string) === "pause") {
          setPaused("user")
          return
        }
        const check = list[i]
        update(i, { status: "running" })
        const { check: res } = await rpcWithTimeout<{ check: CheckResult }>(240_000, "rubeus.ficha.check", {
          runId: current.id,
          checkId: check.id,
          confirmFinalSubmit: confirmFinal,
        })
        if (res.pendingConfirmation) {
          update(i, { status: "pending" })
          setPaused("confirmation")
          return
        }
        if (!res.success) {
          update(i, { status: "failed", resultReason: res.error, ruleCheck: res.ruleCheck })
          await finalize("error")
          finished = true
          return
        }
        update(i, {
          status: check.kind === "preencher" ? (res.fieldStatus ?? "success") : "success",
          resultValue: res.fieldValue,
          resultReason: res.fieldReason,
          ruleCheck: res.ruleCheck,
        })
        i += 1
        if (res.navigatedAway) {
          while (i < list.length && list[i].etapaIndex === check.etapaIndex && list[i].passoIndex === check.passoIndex) {
            update(i, { status: "skipped", resultReason: "A ficha já avançou de passo antes desta checagem rodar" })
            i += 1
          }
        }
      }
      await finalize("completed")
      finished = true
    } catch (e) {
      setError(errorMessage(e))
      await finalize("error")
      finished = true
    } finally {
      setRunning(null)
      if (finished) save("automation", list)
    }
  }

  const startAutomation = async () => {
    setRunning("automation")
    setError(null)
    setChecks([])
    setPaused(null)
    setAutomation([{ id: "starting", label: "Analisando a estrutura da ficha e montando o plano de testes", status: "running" }])
    try {
      const res = await rpcWithTimeout<{ runId: string; testPlan: Omit<Check, "status">[] }>(300_000, "rubeus.ficha.start", cookie, {
        idPortal: portal,
        idPs,
        pageUrl: pageUrl.trim(),
        crmDomain: crmDomain.trim(),
      })
      const list: Check[] = res.testPlan.map((c) => ({ ...c, status: "pending" }))
      run.current = { id: res.runId, list }
      setAutomation(list)
      await runChecks(false)
    } catch (e) {
      setAutomation([])
      setError(errorMessage(e))
      setRunning(null)
    }
  }

  const confirmFinal = () =>
    Alert.alert(
      "Confirmar inscrição real?",
      "A automação vai concluir a ficha de verdade no processo seletivo escolhido. Use somente em ambiente e dados de teste.",
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Confirmar e concluir", style: "destructive", onPress: () => void runChecks(true) },
      ]
    )

  const busy = running !== null
  const open = !!paused
  const missing = [!cookieReady(cookie) && "sessão Rubeus", !portal && "Portal", !idPs && "Processo seletivo"].filter(Boolean)

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Testes automatizados" }} />
      <Muted>
        Testa a ficha de um processo seletivo: página pública, autenticação, etapas e leitura de cada etapa. Para no
        primeiro erro crítico.
      </Muted>
      <RubeusConnection
        clientId={clientId}
        onClient={(id, client) => {
          setClientId(id)
          if (client?.linkCrm) setCrmDomain(client.linkCrm)
        }}
        cookie={cookie}
        onCookie={(next) => {
          if (next === cookie) return
          setCookie(next)
          setPortalId("")
          setIdPs("")
        }}
        disabled={busy || open}
      />
      <Card>
        <PickerField
          label="Portal"
          required
          disabled={busy || open}
          placeholder={!cookieReady(cookie) ? "Conecte o cliente para carregar" : portals.isFetching ? "Carregando…" : "Selecione o portal"}
          options={portalList.map((p) => ({ id: String(p.id), name: `${p.title} (${p.id})` }))}
          value={portal ? [portal] : []}
          onChange={(v) => {
            setPortalId(v[0] ?? "")
            setIdPs("")
          }}
        />
        <PickerField
          label="Processo seletivo"
          required
          disabled={busy || open || !portal}
          placeholder={processes.isFetching ? "Carregando…" : "Selecione o processo"}
          options={(processes.data?.results[0]?.processes ?? []).map((p) => ({ id: p.id, name: `${p.name} (${p.id})` }))}
          value={idPs ? [idPs] : []}
          onChange={(v) => setIdPs(v[0] ?? "")}
        />
        <TextField label="Link do CRM (opcional)" value={crmDomain} onChangeText={setCrmDomain} autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy} />
        <TextField label="Link da página pública" value={pageUrl} onChangeText={setPageUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" editable={!busy} hint="Obrigatório para a automação." />
      </Card>
      {missing.length ? <Muted>Falta: {missing.join(", ")}.</Muted> : null}
      <Button
        title="Executar testes"
        icon="play-outline"
        loading={running === "tests"}
        disabled={busy || open || missing.length > 0 || !clientId}
        onPress={() => void runTests()}
      />
      {availability.data?.reason ? <Banner tone="warning" message={availability.data.reason} /> : null}
      <Button
        title="Executar automação"
        icon="hand-left-outline"
        variant="secondary"
        loading={running === "automation"}
        disabled={busy || open || missing.length > 0 || !clientId || !pageUrl.trim() || !!availability.data?.reason}
        onPress={() => void startAutomation()}
      />
      {running === "automation" ? (
        <Card>
          <SectionTitle>Automação em andamento</SectionTitle>
          <Button title="Pausar" variant="secondary" onPress={() => (control.current = "pause")} />
          <Button title="Parar" variant="ghost" onPress={() => (control.current = "stop")} />
        </Card>
      ) : null}
      {paused ? (
        <Card>
          <SectionTitle>{paused === "confirmation" ? "Aguardando confirmação final" : "Automação pausada"}</SectionTitle>
          {paused === "confirmation" ? (
            <Button title="Confirmar e concluir" onPress={confirmFinal} />
          ) : (
            <Button title="Retomar" onPress={() => void runChecks(false)} />
          )}
          <Button
            title="Encerrar"
            variant="ghost"
            onPress={() => {
              setPaused(null)
              save("automation", run.current?.list ?? automation)
              void finalize("stopped")
            }}
          />
        </Card>
      ) : null}
      {error ? <Banner tone="error" message={error} /> : null}
      {checks.length ? <CheckList checks={checks} title={`PS ${idPs}`} /> : null}
      {automation.length ? <CheckList checks={automation} title={`automacao PS ${idPs}`} /> : null}
    </Screen>
  )
}
