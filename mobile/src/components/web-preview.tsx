/**
 * Renders HTML the server generated (mapper prototype, documentation previews, rendered markdown)
 * inside the app. External links open in the system browser instead of inside the preview.
 */
import * as WebBrowser from "expo-web-browser"
import { ActivityIndicator, View } from "react-native"
import { WebView, type WebViewNavigation } from "react-native-webview"

import { useTheme } from "@/theme/theme"

export function WebPreview({ html, baseUrl, height }: { html: string; baseUrl?: string; height?: number }) {
  const { colors } = useTheme()
  const onNavigate = (request: WebViewNavigation) => {
    if (
      request.url === "about:blank" ||
      request.url.startsWith("data:") ||
      (baseUrl && request.url.startsWith(baseUrl))
    )
      return true
    if (/^https?:/.test(request.url)) {
      void WebBrowser.openBrowserAsync(request.url)
      return false
    }
    return true
  }
  return (
    <View style={{ flex: height ? undefined : 1, height, backgroundColor: colors.background }}>
      <WebView
        originWhitelist={["*"]}
        source={{ html, baseUrl }}
        onShouldStartLoadWithRequest={onNavigate}
        startInLoadingState
        renderLoading={() => <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />}
        style={{ backgroundColor: "transparent" }}
        javaScriptEnabled
        setSupportMultipleWindows={false}
      />
    </View>
  )
}
