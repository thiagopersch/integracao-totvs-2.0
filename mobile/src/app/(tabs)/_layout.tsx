/** Bottom tabs. Tabs the user has no permission for are hidden (same RBAC as the web menu). */
import { Ionicons } from "@expo/vector-icons";
import { Tabs } from "expo-router/js-tabs";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useUnreadCount } from "@/api/hooks";
import { useSession } from "@/auth/session";
import { tap } from "@/components/ui";
import { useTheme } from "@/theme/theme";

export default function TabsLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { can } = useSession();
  const unread = useUnreadCount(true);
  const badge = unread.data ? (unread.data > 99 ? "99+" : unread.data) : undefined;

  return (
    <Tabs
      screenListeners={{ tabPress: () => tap() }}
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTitleStyle: { color: colors.text, fontWeight: "700" },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          height: (Platform.OS === "ios" ? 52 : 60) + insets.bottom,
          paddingBottom: insets.bottom + (Platform.OS === "ios" ? 0 : 8),
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Início",
          tabBarIcon: ({ color, focused, size }) => <Ionicons name={focused ? "home" : "home-outline"} size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="demands"
        options={{
          title: "Demandas",
          href: can("demands", "read") ? undefined : null,
          tabBarIcon: ({ color, focused, size }) => <Ionicons name={focused ? "list" : "list-outline"} size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Notificações",
          tabBarBadge: badge,
          tabBarBadgeStyle: { backgroundColor: colors.error, color: "#ffffff", fontSize: 10 },
          tabBarIcon: ({ color, focused, size }) => <Ionicons name={focused ? "notifications" : "notifications-outline"} size={size} color={color as string} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: "Mais",
          tabBarIcon: ({ color, focused, size }) => <Ionicons name={focused ? "grid" : "grid-outline"} size={size} color={color as string} />,
        }}
      />
    </Tabs>
  );
}
