/**
 * The assistant's answers (web chat-markdown.tsx): headings, lists, bold, inline code, code blocks,
 * tables (one line per row) and links. No raw HTML and no remote images.
 */
import * as WebBrowser from "expo-web-browser"
import { Platform, Text, View } from "react-native"

import { font, radius, spacing, useTheme } from "@/theme/theme"

const MONO = Platform.OS === "ios" ? "Menlo" : "monospace"
const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g

type Block = { kind: "text" | "code" | "table"; lines: string[] }

function blocksOf(source: string): Block[] {
  const blocks: Block[] = []
  let code: string[] | null = null
  for (const line of source.split("\n")) {
    if (line.trimStart().startsWith("```")) {
      if (code) {
        blocks.push({ kind: "code", lines: code })
        code = null
      } else code = []
      continue
    }
    if (code) {
      code.push(line)
      continue
    }
    const kind = line.trimStart().startsWith("|") ? "table" : "text"
    const last = blocks.at(-1)
    if (last?.kind === kind) last.lines.push(line)
    else blocks.push({ kind, lines: [line] })
  }
  // An unclosed fence still shows its content.
  if (code) blocks.push({ kind: "code", lines: code })
  return blocks
}

export function Markdown({ children, color }: { children: string; color?: string }) {
  const { colors } = useTheme()
  const textColor = color ?? colors.text

  const inline = (line: string) =>
    line.split(INLINE).map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <Text key={i} style={{ fontWeight: "700" }}>
            {part.slice(2, -2)}
          </Text>
        )
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        return (
          <Text key={i} style={{ fontFamily: MONO, fontSize: 13 }}>
            {part.slice(1, -1)}
          </Text>
        )
      }
      const link = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)
      if (link) {
        const url = link[2]
        if (!/^https?:\/\//i.test(url)) return link[1]
        return (
          <Text
            key={i}
            style={{ color: colors.primary, textDecorationLine: "underline" }}
            onPress={() => void WebBrowser.openBrowserAsync(url)}
          >
            {link[1]}
          </Text>
        )
      }
      return part
    })

  return (
    <View style={{ gap: spacing.sm }}>
      {blocksOf(children).map((block, b) =>
        block.kind === "text" ? (
          <View key={b} style={{ gap: 4 }}>
            {block.lines.map((line, i) => {
              const heading = line.match(/^#{1,4}\s+(.*)$/)
              const bullet = line.match(/^(\s*)([-*]|\d+\.)\s+(.*)$/)
              if (!line.trim()) return null
              if (heading) {
                return (
                  <Text key={i} selectable style={[font.body, { color: textColor, fontWeight: "700" }]}>
                    {inline(heading[1])}
                  </Text>
                )
              }
              if (bullet) {
                return (
                  <View key={i} style={{ flexDirection: "row", gap: 6, paddingLeft: bullet[1].length * 4 }}>
                    <Text style={[font.body, { color: textColor }]}>
                      {bullet[2] === "-" || bullet[2] === "*" ? "•" : bullet[2]}
                    </Text>
                    <Text selectable style={[font.body, { color: textColor, flex: 1 }]}>
                      {inline(bullet[3])}
                    </Text>
                  </View>
                )
              }
              return (
                <Text key={i} selectable style={[font.body, { color: textColor, lineHeight: 21 }]}>
                  {inline(line)}
                </Text>
              )
            })}
          </View>
        ) : (
          // Code and tables wrap to the bubble's width: a phone has no room to scroll them sideways.
          <View key={b} style={{ backgroundColor: colors.background, borderRadius: radius.sm, padding: spacing.sm }}>
            {block.kind === "code" ? (
              <Text selectable style={{ fontFamily: MONO, fontSize: 12, color: colors.text }}>
                {block.lines.join("\n")}
              </Text>
            ) : (
              block.lines
                .filter((line) => !/^\s*\|[\s:|-]+\|?\s*$/.test(line))
                .map((line, i) => (
                  <Text key={i} selectable style={[font.small, { color: colors.text, paddingVertical: 2 }]}>
                    {inline(
                      line
                        .trim()
                        .replace(/^\||\|$/g, "")
                        .split("|")
                        .map((cell) => cell.trim())
                        .join(" · ")
                    )}
                  </Text>
                ))
            )}
          </View>
        )
      )}
    </View>
  )
}
