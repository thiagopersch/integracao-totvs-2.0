/** Notificações: the web bell (SOAP/backup failures, project deadlines, routines…) with read state. */
import { Ionicons } from "@expo/vector-icons"
import { useNavigation } from "expo-router"
import { memo, useCallback, useLayoutEffect, useMemo, useState } from "react"
import { ActivityIndicator, FlatList, Platform, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native"

import { errorMessage } from "@/api/client"
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from "@/api/hooks"
import type { AppNotification } from "@/api/types"
import { NotificationDetail } from "@/components/notification-detail"
import { useToast } from "@/components/toast"
import { Button, Chip, EmptyState, ErrorState, Muted, Row, SegmentedControl, SkeletonList, type IconName } from "@/components/ui"
import { formatRelative } from "@/lib/format"
import { font, radius, spacing, useTheme, withAlpha } from "@/theme/theme"

function iconFor(type: string): { icon: IconName; color: string } {
  const t = type.toUpperCase()
  if (t.includes("BACKUP")) return { icon: "server-outline", color: "#8b5cf6" }
  if (t.includes("SOAP") || t.includes("TBC") || t.includes("API")) return { icon: "warning-outline", color: "#ef4444" }
  if (t.includes("PROJECT") || t.includes("TASK") || t.includes("RISK"))
    return { icon: "briefcase-outline", color: "#3b82f6" }
  if (t.includes("CIELO") || t.includes("FINANCE") || t.includes("PAYMENT"))
    return { icon: "card-outline", color: "#f59e0b" }
  if (t.includes("RUBEUS")) return { icon: "sync-outline", color: "#0ea5e9" }
  if (t.includes("CLIENT") || t.includes("CONTRACT")) return { icon: "business-outline", color: "#22c55e" }
  return { icon: "notifications-outline", color: "#64748b" }
}

export default function NotificationsScreen() {
  const { colors } = useTheme()
  const navigation = useNavigation()
  const toast = useToast()
  const [filter, setFilter] = useState<"all" | "unread">("all")
  const [refreshing, setRefreshing] = useState(false)
  const [sort, setSort] = useState("createdAt:desc")
  const [detail, setDetail] = useState<AppNotification | null>(null)
  const query = useNotifications(filter === "unread", sort)
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.data) ?? [], [query.data])
  const unreadCount = query.data?.pages[0]?.unreadCount ?? 0

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () =>
        unreadCount > 0 ? (
          <Pressable
            onPress={() =>
              markAll.mutate(undefined, {
                onSuccess: () => toast("Todas marcadas como lidas"),
                onError: (e) => toast(errorMessage(e), "error"),
              })
            }
            disabled={markAll.isPending}
            hitSlop={10}
            style={{ paddingHorizontal: spacing.lg }}
            accessibilityRole="button"
          >
            {markAll.isPending ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <Text style={[font.small, { color: colors.primary, fontWeight: "600" }]}>Marcar todas</Text>
            )}
          </Pressable>
        ) : null,
    })
  }, [navigation, unreadCount, markAll, colors.primary, toast])

  const onPress = useCallback(
    (n: AppNotification) => {
      if (!n.readAt) markRead.mutate(n.id)
      setDetail(n)
    },
    [markRead]
  )

  /** Tap the sorted column again to invert, like the web table header. */
  const toggleSort = (field: string) =>
    setSort((s) => (s === `${field}:desc` ? `${field}:asc` : `${field}:desc`))
  const sortLabel = (field: string, label: string) =>
    sort.startsWith(`${field}:`) ? `${label} ${sort.endsWith(":asc") ? "↑" : "↓"}` : label

  const refresh = async () => {
    setRefreshing(true)
    try {
      await query.refetch()
    } finally {
      setRefreshing(false)
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        data={query.isPending ? [] : items}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => <NotificationRow item={item} onPress={onPress} />}
        ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl }}
        ListHeaderComponent={
          <View style={{ marginBottom: spacing.md, gap: spacing.sm }}>
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Todas" },
                { value: "unread", label: unreadCount ? `Não lidas (${unreadCount})` : "Não lidas" },
              ]}
            />
            <Row gap={spacing.sm}>
              <Chip label={sortLabel("createdAt", "Data")} selected={sort.startsWith("createdAt:")} onPress={() => toggleSort("createdAt")} />
              <Chip label={sortLabel("title", "Título")} selected={sort.startsWith("title:")} onPress={() => toggleSort("title")} />
            </Row>
          </View>
        }
        onEndReached={() => {
          if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage()
        }}
        onEndReachedThreshold={0.4}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
        ListEmptyComponent={
          query.isPending ? (
            <SkeletonList count={6} height={76} />
          ) : query.isError ? (
            <ErrorState
              message={errorMessage(query.error)}
              onRetry={() => void query.refetch()}
              retrying={query.isFetching}
            />
          ) : (
            <EmptyState
              icon="notifications-off-outline"
              title={filter === "unread" ? "Tudo em dia!" : "Nenhuma notificação"}
              message={
                filter === "unread" ? "Você não tem notificações não lidas." : "Os avisos do sistema aparecem aqui."
              }
              action={
                filter === "unread" ? (
                  <Button title="Ver todas" variant="secondary" onPress={() => setFilter("all")} />
                ) : undefined
              }
            />
          )
        }
        ListFooterComponent={
          query.isFetchingNextPage ? (
            <ActivityIndicator style={{ marginVertical: spacing.lg }} color={colors.primary} />
          ) : undefined
        }
      />
      <NotificationDetail notification={detail} onClose={() => setDetail(null)} />
    </View>
  )
}

const NotificationRow = memo(function NotificationRow({
  item,
  onPress,
}: {
  item: AppNotification
  onPress: (n: AppNotification) => void
}) {
  const { colors } = useTheme()
  const { icon, color } = iconFor(item.type)
  const unread = !item.readAt
  return (
    <Pressable
      onPress={() => onPress(item)}
      android_ripple={{ color: colors.primarySoft }}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Não lida. " : ""}${item.title}`}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: unread ? colors.card : colors.background,
          borderColor: unread ? colors.border : "transparent",
        },
        pressed && Platform.OS === "ios" && { opacity: 0.7 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: withAlpha(color, 0.14) }]}>
        <Ionicons name={icon} size={20} color={color} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }}>
          <Text
            style={[font.body, { color: colors.text, fontWeight: unread ? "700" : "500", flex: 1 }]}
            numberOfLines={2}
          >
            {item.title}
          </Text>
          {unread ? <View style={[styles.dot, { backgroundColor: colors.primary }]} /> : null}
        </View>
        {item.body ? (
          <Text style={[font.small, { color: colors.muted, lineHeight: 18 }]} numberOfLines={4}>
            {item.body}
          </Text>
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 2 }}>
          <Muted style={{ fontSize: 12 }}>
            {item.labels?.category ? `${item.labels.category} · ` : ""}
            {formatRelative(item.createdAt)}
          </Muted>
          <Ionicons name="chevron-forward" size={14} color={colors.subtle} />
        </View>
      </View>
    </Pressable>
  )
})

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  icon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  dot: { width: 9, height: 9, borderRadius: 5, marginTop: 6 },
})
