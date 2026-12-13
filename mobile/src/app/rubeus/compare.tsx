/** Comparar processos (web rubeus/compare). */
import { Stack } from "expo-router"
import { useEffect, useRef, useState } from "react"

import { errorMessage } from "@/api/client"
import { rpcWithTimeout } from "@/api/rpc"
import { PickerField } from "@/components/picker"
import { Banner, Button, Card, Muted, ProgressBar, Screen, SectionTitle, TextField } from "@/components/ui"
import { CompareResultView, type CompareData } from "@/modules/rubeus/compare-result"
import { RubeusConnection } from "@/modules/rubeus/connection"
import { saveGeneration } from "@/modules/rubeus/history"
import { Cancelled, cookieReady, readProcess, usePortalProcesses, usePortals, type Portal, type ProcessDoc } from "@/modules/rubeus/portal"

type Key = "a" | "b"
type Side = { portalId: string; psId: string; progress: number | null }
const empty: Side = { portalId: "", psId: "", progress: null }
const TITLES: Record<Key, string> = { a: "PS A — referência", b: "PS B — a ajustar" }

function SideCard({
  side,
  value,
  cookie,
  portals,
  disabled,
  onChange,
  onName,
}: {
  side: Key
  value: Side
  cookie: string
  portals: Portal[]
  disabled: boolean
  onChange: (patch: Partial<Side>) => void
  onName: (name: string) => void
}) {
  const processes = usePortalProcesses(cookie, value.portalId ? [value.portalId] : [])
  const list = processes.data?.results[0]
  return (
    <Card>
      <SectionTitle>{TITLES[side]}</SectionTitle>
      <Muted>{side === "a" ? "O processo usado como modelo." : "O processo que será comparado com o modelo."}</Muted>
      <PickerField
        label="Portal"
        required
        disabled={disabled}
        placeholder={portals.length ? "Selecione o portal" : "Conecte o cliente para carregar"}
        options={portals.map((p) => ({ id: String(p.id), name: `${p.title} (${p.id})` }))}
        value={value.portalId ? [value.portalId] : []}
        onChange={(ids) => onChange({ portalId: ids[0] ?? "", psId: "", progress: null })}
      />
      <PickerField
        label="Processo seletivo"
        required
        disabled={disabled || !value.portalId}
        placeholder={processes.isFetching ? "Carregando…" : "Selecione o processo"}
        options={(list?.processes ?? []).map((p) => ({ id: p.id, name: `${p.name} (${p.id})` }))}
        value={value.psId ? [value.psId] : []}
        onChange={(ids) => {
          onChange({ psId: ids[0] ?? "", progress: null })
          onName(list?.processes.find((p) => p.id === ids[0])?.name ?? "")
        }}
      />
      {processes.isError ? <Banner tone="error" message={errorMessage(processes.error)} /> : null}
      {list?.error ? <Banner tone="warning" message={list.error} /> : null}
      {value.progress !== null ? <ProgressBar value={value.progress} /> : null}
    </Card>
  )
}

export default function CompareScreen() {
  const [clientId, setClientId] = useState("")
  const [cookie, setCookie] = useState("")
  const [crmDomain, setCrmDomain] = useState("")
  const [sides, setSides] = useState<Record<Key, Side>>({ a: empty, b: empty })
  const names = useRef<Record<Key, string>>({ a: "", b: "" })
  const [comparing, setComparing] = useState(false)
  const [run, setRun] = useState<{ id: number; result: CompareData } | null>(null)
  const [warnings, setWarnings] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const portals = usePortals(cookie)
  const portalList = portals.data?.portals ?? []
  const patch = (key: Key, change: Partial<Side>) => setSides((s) => ({ ...s, [key]: { ...s[key], ...change } }))

  const compare = async () => {
    setComparing(true)
    setError(null)
    setRun(null)
    setWarnings([])
    try {
      const docs: ProcessDoc[] = []
      const found: string[] = []
      for (const key of ["a", "b"] as const) {
        patch(key, { progress: 2 })
        const read = await readProcess(
          cookie,
          { idPortal: sides[key].portalId, idPs: sides[key].psId, crmDomain: crmDomain.trim(), name: names.current[key] },
          (_doc, _warnings, done, total) => patch(key, { progress: total ? (done / total) * 100 : 100 }),
          () => !alive.current
        )
        docs.push(read.doc)
        found.push(...read.warnings.map((w) => `PS ${key.toUpperCase()} — ${w}`))
      }
      const side = (key: Key) => ({
        portal: portalList.find((p) => String(p.id) === sides[key].portalId)?.title,
        processo: names.current[key] || undefined,
      })
      const { result } = await rpcWithTimeout<{ result: CompareData }>(120_000, "rubeus.compare.run", docs[0], docs[1], {
        a: side("a"),
        b: side("b"),
      })
      setRun({ id: Date.now(), result })
      setWarnings(found)
      void saveGeneration({
        clientId,
        tool: "COMPARE",
        title: `${names.current.a || `PS ${sides.a.psId}`} × ${names.current.b || `PS ${sides.b.psId}`}`,
        params: {
          crmDomain: crmDomain.trim(),
          a: { portalId: sides.a.portalId, psId: sides.a.psId },
          b: { portalId: sides.b.portalId, psId: sides.b.psId },
        },
        result: { result, warnings: found },
      }).catch((e) => setError(`Não foi salvo no histórico: ${errorMessage(e)}`))
    } catch (e) {
      if (!(e instanceof Cancelled)) setError(errorMessage(e))
    } finally {
      setComparing(false)
      setSides((s) => ({ a: { ...s.a, progress: null }, b: { ...s.b, progress: null } }))
    }
  }

  const crmInvalid = !!crmDomain.trim() && !/^https?:\/\/.+/i.test(crmDomain.trim())
  const missing = [
    !cookieReady(cookie) && "sessão Rubeus",
    !sides.a.portalId && "Portal (PS A)",
    !sides.a.psId && "Processo seletivo (PS A)",
    !sides.b.portalId && "Portal (PS B)",
    !sides.b.psId && "Processo seletivo (PS B)",
  ].filter(Boolean)

  return (
    <Screen keyboard>
      <Stack.Screen options={{ title: "Comparar processos" }} />
      <RubeusConnection
        clientId={clientId}
        onClient={(id, client) => {
          setClientId(id)
          setRun(null)
          if (client?.linkCrm) setCrmDomain(client.linkCrm)
        }}
        cookie={cookie}
        onCookie={(next) => {
          if (next === cookie) return
          setCookie(next)
          setSides({ a: empty, b: empty })
        }}
        disabled={comparing}
      />
      {portals.isError ? <Banner tone="error" message={errorMessage(portals.error)} /> : null}
      <Card>
        <TextField
          label="Link do CRM"
          value={crmDomain}
          onChangeText={setCrmDomain}
          placeholder="https://crm.exemplo.com.br/"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          editable={!comparing}
          error={crmInvalid ? "Informe um link válido" : undefined}
        />
      </Card>
      {(["a", "b"] as const).map((key) => (
        <SideCard
          key={key}
          side={key}
          value={sides[key]}
          cookie={cookie}
          portals={portalList}
          disabled={comparing}
          onChange={(change) => patch(key, change)}
          onName={(name) => {
            names.current[key] = name
          }}
        />
      ))}
      {missing.length ? <Muted>Falta: {missing.join(", ")}.</Muted> : null}
      {sides.a.psId && sides.a.psId === sides.b.psId ? (
        <Banner tone="warning" message="O mesmo processo foi escolhido dos dois lados." />
      ) : null}
      <Button
        title="Comparar"
        icon="git-compare-outline"
        loading={comparing}
        disabled={comparing || crmInvalid || missing.length > 0 || !clientId}
        onPress={() => void compare()}
      />
      {error ? <Banner tone="error" message={error} /> : null}
      {warnings.length ? <Banner tone="warning" message={warnings.join("\n")} /> : null}
      {run ? <CompareResultView key={run.id} result={run.result} id={run.id} /> : null}
    </Screen>
  )
}
