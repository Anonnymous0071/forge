import { createMemo, Show } from "solid-js"
import { useTheme } from "../../context/theme"
import { useSync } from "../../context/sync"
import { useConnected } from "../use-connected"
import { useSDK } from "../../context/sdk"
import { useRoute } from "../../context/route"
import { InstallationVersion } from "@forge-ai/core/installation/version"

export function StatusBar() {
  const { theme } = useTheme()
  const sync = useSync()
  const connected = useConnected()
  const sdk = useSDK()
  const route = useRoute()

  const version = createMemo(() => InstallationVersion.value ?? "dev")

  const modelLabel = createMemo(() => {
    if (route.data.type !== "session") return ""
    const session = sync.data.session[route.data.sessionID]
    if (!session) return ""
    return session.modelID ?? ""
  })

  const providerLabel = createMemo(() => {
    if (route.data.type !== "session") return ""
    const session = sync.data.session[route.data.sessionID]
    if (!session) return ""
    return session.providerID ?? ""
  })

  const tokenCount = createMemo(() => {
    if (route.data.type !== "session") return null
    const session = sync.data.session[route.data.sessionID]
    if (!session?.tokens) return null
    return session.tokens.total ?? (session.tokens.input + session.tokens.output)
  })

  const contextLimit = createMemo(() => {
    if (route.data.type !== "session") return null
    const session = sync.data.session[route.data.sessionID]
    if (!session) return null
    const model = sync.data.model[`${session.providerID}/${session.modelID}`]
    return model?.limit?.context ?? null
  })

  const hookCount = createMemo(() => {
    const hooks = sync.data.config.hook
    if (!hooks) return 0
    return Object.values(hooks).flat().length
  })

  const vectorCount = createMemo(() => {
    return sync.data.vector?.count ?? 0
  })

  const formatTokens = (n: number): string => {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
    if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
    return String(n)
  }

  return (
    <box flexDirection="row" justifyContent="space-between" flexShrink={0} borderStyle="single" borderColor={theme.border}>
      <box flexDirection="row" gap={1} paddingLeft={1}>
        <text fg={theme.primary} attributes={{ bold: true }}>
          ⚡ forge
        </text>
        <text fg={theme.textMuted}>v{version()}</text>
        <Show when={modelLabel()}>
          <text fg={theme.textMuted}>│</text>
          <text fg={theme.secondary}>{providerLabel()}/{modelLabel()}</text>
        </Show>
      </box>
      <box flexDirection="row" gap={2} paddingRight={1}>
        <Show when={connected()} fallback={<text fg={theme.error}>● disconnected</text>}>
          <text fg={theme.success}>● connected</text>
        </Show>
      </box>
    </box>
  )
}

export function InfoBar() {
  const { theme } = useTheme()
  const sync = useSync()
  const route = useRoute()

  const tokenDisplay = createMemo(() => {
    if (route.data.type !== "session") return ""
    const session = sync.data.session[route.data.sessionID]
    if (!session?.tokens) return ""
    const total = session.tokens.total ?? (session.tokens.input + session.tokens.output)
    const model = sync.data.model[`${session.providerID}/${session.modelID}`]
    const limit = model?.limit?.context
    if (limit && limit > 0) {
      const fmt = (n: number) => n >= 1_000 ? `${(n / 1_000).toFixed(1)}k` : String(n)
      return `tokens: ${fmt(total)}/${fmt(limit)}`
    }
    return `tokens: ${total >= 1_000 ? `${(total / 1_000).toFixed(1)}k` : total}`
  })

  const hookCount = createMemo(() => {
    const hooks = sync.data.config.hook
    if (!hooks) return 0
    return Object.values(hooks).flat().length
  })

  const vectorCount = createMemo(() => sync.data.vector?.count ?? 0)

  return (
    <box flexDirection="row" justifyContent="space-between" flexShrink={0} borderTopStyle="single" borderTopColor={theme.border}>
      <box flexDirection="row" gap={1} paddingLeft={1}>
        <text fg={theme.textMuted}>{tokenDisplay()}</text>
      </box>
      <box flexDirection="row" gap={2} paddingRight={1}>
        <text fg={theme.textMuted}>
          hooks: <text fg={hookCount() > 0 ? theme.success : theme.textMuted}>{hookCount()} active</text>
        </text>
        <text fg={theme.textMuted}>
          vector: <text fg={vectorCount() > 0 ? theme.info : theme.textMuted}>{vectorCount()} docs</text>
        </text>
      </box>
    </box>
  )
}
