/**
 * Assistente IA (web components/ai-assistant): chat, previous conversations and the proposed records.
 * Nothing is written without a confirmation; validation and creation happen on the server.
 */
import { keepPreviousData, useQueryClient } from "@tanstack/react-query"
import { Stack, useNavigation, usePreventRemove } from "expo-router"
import { useEffect, useRef, useState } from "react"
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native"
import { useSafeAreaInsets } from "react-native-safe-area-context"

import { errorMessage } from "@/api/client"
import { rpc, rpcWithTimeout, useRpc } from "@/api/rpc"
import { SheetModal } from "@/components/sheet-modal"
import { useToast } from "@/components/toast"
import { Button, Card, IconButton, Muted, Row, SkeletonList, TextField } from "@/components/ui"
import { formatRelative } from "@/lib/format"
import { ProposalCard, type CardView, type Proposal } from "@/modules/assistant/card"
import { Markdown } from "@/modules/assistant/markdown"
import { font, radius, spacing, useTheme } from "@/theme/theme"

type ChatEntry = { role: "user" | "assistant"; display: string; questions?: string[]; content: string }
type Review = { cards: CardView[]; order: string[] }
type ProposeResult = {
  display: string
  assistantMessage: string
  questions?: string[]
  proposals: { tempId: string; entity: string; values: Record<string, string> }[]
}
type Created = { ok: boolean; id: string | null; error: string | null; errors: Record<string, string> }

const EXAMPLE =
  'Ex.: "Quantas horas o cliente ACME consumiu este mês?", "Cadastra o cliente ACME e um projeto de implantação do RM para ele, com início em 01/11" ou "Lança 3 demandas para o ITE Toledo ontem das 08:00 às 10:00, ajuste no relatório de matrícula".'

/** The model may take as long as the server's own limit (lib/ai/types AI_TIMEOUT_MAX_SECONDS). */
const ANSWER_TIMEOUT_MS = 290_000

let keySeq = 0
const nextKey = () => `m${Date.now()}-${++keySeq}`

const bare = ({ key, tempId, entity, values }: Proposal) => ({ key, tempId, entity, values })

export default function AssistantScreen() {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const navigation = useNavigation()
  const toast = useToast()
  const client = useQueryClient()
  const info = useRpc<{ enabled: boolean; entities: string[] }>("assistant.enabled")

  const [chat, setChat] = useState<ChatEntry[]>([])
  const [proposals, setProposals] = useState<Proposal[]>([])
  const [serverErrors, setServerErrors] = useState<Record<string, Record<string, string>>>({})
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [input, setInput] = useState("")
  const [thinking, setThinking] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [confirmingAll, setConfirmingAll] = useState(false)
  const [history, setHistory] = useState(false)
  const scrollRef = useRef<ScrollViewInstance>(null)
  /** Bumped to discard the answer of a request the user walked away from. */
  const requestRef = useRef(0)
  const conversationRef = useRef<string | null>(null)

  const pending = proposals.filter((p) => !p.created)
  // Validation runs on the server: wait for the typing to pause before asking again.
  const current = JSON.stringify(proposals.map(bare))
  const payload = useDebounced(current, 350)
  const review = useRpc<Review>("assistant.review", [JSON.parse(payload)], {
    enabled: payload !== "[]",
    placeholderData: keepPreviousData,
  })
  const views = new Map((review.data?.cards ?? []).map((c) => [c.key, c]))
  const reviewing = payload !== current || review.isFetching
  const ready = pending.filter((p) => {
    const view = views.get(p.key)
    return view && !Object.keys(view.errors).length
  }).length
  const busy = confirmingAll || !!saving

  usePreventRemove(thinking, ({ data }) => {
    Alert.alert(
      "Sair do assistente?",
      "O assistente ainda está respondendo. Se sair agora, essa resposta será perdida.",
      [
        { text: "Continuar aqui", style: "cancel" },
        {
          text: "Sair mesmo assim",
          style: "destructive",
          onPress: () => {
            requestRef.current++
            navigation.dispatch(data.action)
          },
        },
      ]
    )
  })

  /** Saves the conversation to the user's history (best effort — the chat keeps working without it). */
  const persist = async (entries: ChatEntry[], cards: Proposal[]) => {
    if (!entries.length) return
    try {
      const result = await rpc<{ data: { id: string } }>("assistant.save", {
        id: conversationRef.current ?? undefined,
        chat: entries,
        proposals: cards,
      })
      conversationRef.current = result.data.id
      setConversationId(result.data.id)
    } catch {
      // No history this time.
    }
  }

  const send = async () => {
    const text = input.trim()
    if (!text || thinking) return
    // Tell the model what was already saved (with the real ids) so it neither proposes it again nor
    // loses the reference to it.
    const newlyCreated = proposals.filter((p) => p.created && !p.reported)
    const content = newlyCreated.length
      ? `${text}\n\n[Já criados no sistema — não proponha novamente: ${newlyCreated
          .map((p) => {
            const view = views.get(p.key)
            return `${view?.label ?? p.entity} "${view?.title ?? ""}"${p.createdId ? ` (id ${p.createdId})` : ""}`
          })
          .join("; ")}]`
      : text
    const nextChat: ChatEntry[] = [...chat, { role: "user", display: text, content }]
    setChat(nextChat)
    setInput("")
    setThinking(true)
    const request = ++requestRef.current
    try {
      const result = await rpcWithTimeout<ProposeResult>(ANSWER_TIMEOUT_MS, "assistant.propose", {
        chat: nextChat.map((m) => ({ role: m.role, content: m.content })),
        pending: pending.map(({ tempId, entity, values }) => ({ tempId, entity, values })),
        hadCards: proposals.length > 0,
      })
      if (request !== requestRef.current) return
      const answered: ChatEntry[] = [
        ...nextChat,
        { role: "assistant", display: result.display, questions: result.questions, content: result.assistantMessage },
      ]
      setChat(answered)
      // A list replaces the pending cards (created ones stay); an answer without records is just talk.
      const reported = new Set(newlyCreated.map((p) => p.key))
      const cards = [
        ...proposals
          .filter((p) => p.created || !result.proposals.length)
          .map((p) => (reported.has(p.key) ? { ...p, reported: true } : p)),
        ...result.proposals.map(({ tempId, entity, values }) => ({ key: nextKey(), tempId, entity, values })),
      ]
      setProposals(cards)
      setServerErrors({})
      void persist(answered, cards)
    } catch (error) {
      if (request !== requestRef.current) return
      setChat([
        ...nextChat,
        { role: "assistant", display: `⚠️ ${errorMessage(error)}`, content: "Não foi possível processar o pedido." },
      ])
    } finally {
      if (request === requestRef.current) setThinking(false)
    }
  }

  const change = (key: string, field: string, value: string) => {
    setProposals((list) => list.map((p) => (p.key === key ? { ...p, values: { ...p.values, [field]: value } } : p)))
    setServerErrors((errors) => {
      const next = { ...errors }
      delete next[key]
      return next
    })
  }

  // References to a discarded record are cleared (and flagged by the next review).
  const discard = (key: string) => {
    const removed = proposals.find((p) => p.key === key)
    const next = proposals
      .filter((p) => p.key !== key)
      .map((p) => ({
        ...p,
        values: Object.fromEntries(
          Object.entries(p.values).map(([k, v]) => [k, removed && v === `@${removed.tempId}` ? "" : v])
        ),
      }))
    setProposals(next)
    void persist(chat, next)
  }

  /** Creates one card; answers the list with its new id wired into the cards that referenced it. */
  const create = async (list: Proposal[], key: string): Promise<Proposal[] | null> => {
    const proposal = list.find((p) => p.key === key)
    if (!proposal || proposal.created) return null
    setSaving(key)
    try {
      const result = await rpc<Created>("assistant.create", bare(proposal))
      if (!result.ok) {
        const error = result.error ?? "Erro ao criar o registro"
        setServerErrors((errors) => ({ ...errors, [key]: { ...result.errors, _form: error } }))
        toast(error, "error")
        return null
      }
      const reference = `@${proposal.tempId}`
      const next = list.map((p) =>
        p.key === key
          ? { ...p, created: true, createdId: result.id ?? undefined }
          : p.created || !result.id
            ? p
            : {
                ...p,
                values: Object.fromEntries(
                  Object.entries(p.values).map(([k, v]) => [k, v === reference ? result.id! : v])
                ),
              }
      )
      setProposals(next)
      // The new record shows up wherever the app lists it.
      void client.invalidateQueries()
      return next
    } catch (error) {
      toast(errorMessage(error), "error")
      return null
    } finally {
      setSaving(null)
    }
  }

  const confirmOne = async (key: string) => {
    const next = await create(proposals, key)
    if (next) {
      toast("Registro criado")
      void persist(chat, next)
    }
  }

  const confirmAll = async () => {
    setConfirmingAll(true)
    const reviewOf = (list: Proposal[]) => rpc<Review>("assistant.review", list.filter((p) => !p.created).map(bare))
    let list = proposals
    let created = 0
    try {
      const { order } = await reviewOf(list)
      for (const key of order) {
        // Re-checked after each creation: the references now carry real ids.
        const view = (await reviewOf(list)).cards.find((c) => c.key === key)
        // Skips records still invalid or waiting on one that failed.
        if (!view || Object.keys(view.errors).length || view.waitingFor) continue
        const next = await create(list, key)
        if (next) {
          list = next
          created++
        }
      }
    } catch (error) {
      toast(errorMessage(error), "error")
    } finally {
      setConfirmingAll(false)
    }
    if (created) {
      toast(`${created} registro(s) criado(s)`)
      void persist(chat, list)
    }
  }

  const setConversation = (id: string | null) => {
    conversationRef.current = id
    setConversationId(id)
  }

  const reset = () => {
    requestRef.current++
    setThinking(false)
    setChat([])
    setProposals([])
    setServerErrors({})
    setInput("")
    setConversation(null)
  }

  const open = async (id: string) => {
    try {
      const result = await rpc<{ data: { id: string; chat: ChatEntry[]; proposals: Proposal[] } }>(
        "assistant.conversation",
        id
      )
      reset()
      setChat(result.data.chat)
      setProposals(result.data.proposals.map((p) => ({ ...p, key: nextKey() })))
      setConversation(result.data.id)
      setHistory(false)
    } catch (error) {
      toast(errorMessage(error), "error")
    }
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 80}
    >
      <Stack.Screen
        options={{
          headerRight: () => (
            <IconButton icon="time-outline" label="Conversas anteriores" onPress={() => setHistory(true)} />
          ),
        }}
      />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => {
          if (thinking) scrollRef.current?.scrollToEnd({ animated: true })
        }}
      >
        {info.isPending ? <SkeletonList count={2} height={60} /> : null}
        {info.data && !info.data.enabled ? <Muted>O Assistente IA não está habilitado para você.</Muted> : null}
        {!chat.length ? (
          <View style={{ gap: spacing.sm }}>
            <Muted>
              Tire dúvidas sobre a documentação e os dados do sistema, ou peça um cadastro — nada é gravado sem sua
              confirmação.
            </Muted>
            <Muted>{EXAMPLE}</Muted>
            {info.data?.entities.length ? <Muted>Posso cadastrar: {info.data.entities.join(", ")}.</Muted> : null}
          </View>
        ) : null}

        {chat.map((m, i) => (
          <View
            key={i}
            style={{
              // A fixed width for answers: shrink-wrapped, a bullet that wraps is measured as one line
              // and the bubble comes out too short.
              width: m.role === "assistant" ? "92%" : undefined,
              maxWidth: "92%",
              alignSelf: m.role === "user" ? "flex-end" : "flex-start",
              backgroundColor: m.role === "user" ? colors.primary : colors.card,
              borderRadius: radius.md,
              padding: spacing.md,
              gap: spacing.sm,
            }}
          >
            {m.role === "assistant" ? (
              <Markdown>{m.display}</Markdown>
            ) : (
              <Text selectable style={[font.body, { color: colors.onPrimary }]}>
                {m.display}
              </Text>
            )}
            {m.questions?.map((q) => (
              <Muted key={q}>• {q}</Muted>
            ))}
          </View>
        ))}
        {thinking ? (
          <Row gap={spacing.sm}>
            <ActivityIndicator color={colors.primary} />
            <Muted>Pensando...</Muted>
          </Row>
        ) : null}

        {proposals.map((p, index) => {
          const view = views.get(p.key)
          if (!view) return <SkeletonList key={p.key} count={1} height={120} />
          return (
            <ProposalCard
              key={p.key}
              proposal={p}
              view={view}
              index={index}
              serverErrors={serverErrors[p.key]}
              busy={busy || reviewing}
              saving={saving === p.key}
              onChange={(field, value) => change(p.key, field, value)}
              onConfirm={() => void confirmOne(p.key)}
              onDiscard={() => discard(p.key)}
            />
          )
        })}
      </ScrollView>

      <View
        style={{
          padding: spacing.md,
          paddingBottom: spacing.md + insets.bottom,
          gap: spacing.sm,
          backgroundColor: colors.card,
          borderTopWidth: 0.5,
          borderTopColor: colors.border,
        }}
      >
        {pending.length ? (
          <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
            <Muted>
              {ready} de {pending.length} pronto(s) para criar
            </Muted>
            <Button
              title="Confirmar todos"
              compact
              onPress={() => void confirmAll()}
              loading={confirmingAll}
              disabled={!ready || busy || reviewing}
            />
          </Row>
        ) : null}
        <TextField
          label="Mensagem"
          value={input}
          onChangeText={setInput}
          multiline
          placeholder="Pergunte ou peça um cadastro"
          style={{ minHeight: 44, maxHeight: 120 }}
        />
        <Row style={{ justifyContent: "space-between" }} gap={spacing.sm}>
          <Button
            title="Nova conversa"
            variant="ghost"
            compact
            onPress={reset}
            disabled={thinking || (!chat.length && !proposals.length)}
          />
          <Button
            title="Enviar"
            icon="send"
            compact
            onPress={() => void send()}
            loading={thinking}
            disabled={!input.trim() || !info.data?.enabled}
          />
        </Row>
      </View>

      <SheetModal visible={history} title="Conversas" onClose={() => setHistory(false)}>
        {history ? (
          <Conversations currentId={conversationId} onOpen={open} onDeletedCurrent={() => setConversation(null)} />
        ) : null}
      </SheetModal>
    </KeyboardAvoidingView>
  )
}

function useDebounced<T>(value: T, delay: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return settled
}

/** Previous conversations, searchable by title and content (web conversation-history.tsx). */
function Conversations({
  currentId,
  onOpen,
  onDeletedCurrent,
}: {
  currentId: string | null
  onOpen: (id: string) => void
  onDeletedCurrent: () => void
}) {
  const { colors } = useTheme()
  const toast = useToast()
  const [search, setSearch] = useState("")
  const term = useDebounced(search, 250)
  const query = useRpc<{ id: string; title: string; updatedAt: string }[]>("assistant.history", [term], {
    placeholderData: keepPreviousData,
    staleTime: 0,
  })

  const remove = (id: string) =>
    Alert.alert("Excluir conversa", "Esta conversa sai do seu histórico.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Excluir",
        style: "destructive",
        onPress: async () => {
          try {
            await rpc("assistant.delete", id)
            if (id === currentId) onDeletedCurrent()
            void query.refetch()
          } catch {
            toast("Não foi possível excluir a conversa", "error")
          }
        },
      },
    ])

  return (
    <View style={{ gap: spacing.md }}>
      <TextField label="Buscar nas conversas" value={search} onChangeText={setSearch} autoCapitalize="none" />
      {!query.data ? <SkeletonList count={4} height={56} /> : null}
      {query.data?.length === 0 ? (
        <Muted>{search ? "Nenhuma conversa encontrada." : "Nenhuma conversa anterior."}</Muted>
      ) : null}
      {query.data?.map((item) => (
        <Card key={item.id} onPress={() => onOpen(item.id)} accent={item.id === currentId ? colors.primary : undefined}>
          <Row gap={spacing.sm}>
            <View style={{ flex: 1 }}>
              <Text style={[font.body, { color: colors.text }]} numberOfLines={2}>
                {item.title}
              </Text>
              <Muted>{formatRelative(item.updatedAt)}</Muted>
            </View>
            <IconButton
              icon="trash-outline"
              label="Excluir conversa"
              onPress={() => remove(item.id)}
              color={colors.muted}
            />
          </Row>
        </Card>
      ))}
    </View>
  )
}
