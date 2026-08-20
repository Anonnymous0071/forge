import { Context, Effect, Layer } from "effect"
import { LayerNode } from "@forge-ai/core/effect/layer-node"
import { SessionLifecycleBridge } from "./lifecycle-bridge"
import type { ToolExecutor, ToolSafety, SpeculativeResult } from "../speculative/speculative"
import type { BudgetCap, BudgetStatus, UsageEntry } from "../ledger/cost-ledger"
import { mkdirSync } from "fs"
import { dirname, join } from "path"
import { homedir } from "os"

export interface CommitInput {
  messageID: string
  role: "user" | "assistant" | "tool"
  content: string
  tags?: string[]
}

export class SessionLifecycleService {
  private bridge: SessionLifecycleBridge | null = null
  private toolExecutor: ToolExecutor = async () => ({ executed: false })
  private dbPath: string
  private sessionID = ""

  constructor(dbPath?: string) {
    this.dbPath = dbPath ?? process.env.FORGE_LIFECYCLE_DB ?? join(homedir(), ".forge", "lifecycle.db")
  }

  init(sessionID: string): void {
    this.sessionID = sessionID
    try {
      mkdirSync(dirname(this.dbPath), { recursive: true })
      this.bridge = new SessionLifecycleBridge({
        dbPath: this.dbPath,
        sessionID,
        toolExecutor: this.toolExecutor,
      })
    } catch (err) {
      console.error("[lifecycle] init failed", err)
      this.bridge = null
    }
  }

  setToolExecutor(fn: ToolExecutor): void {
    this.toolExecutor = fn
    if (this.bridge) {
      this.bridge.updateToolExecutor(fn)
    }
  }

  onCommit(input: CommitInput): void {
    if (!this.bridge) return
    this.bridge.onMessageCommit(input).catch((err) => console.error("[lifecycle] commit failed", err))
  }

  onUsage(entry: Omit<UsageEntry, "sessionID">): void {
    if (!this.bridge) return
    try {
      this.bridge.recordUsage(entry)
    } catch (err) {
      console.error("[lifecycle] usage failed", err)
    }
  }

  enforce(cap: BudgetCap): { allowed: boolean; status: BudgetStatus } {
    const empty: BudgetStatus = { withinBudget: true, currentUSD: 0, currentTokens: 0, warning: false, exceeded: false }
    if (!this.bridge) return { allowed: true, status: empty }
    try {
      return this.bridge.enforceBudget(cap)
    } catch (err) {
      console.error("[lifecycle] enforce failed", err)
      return { allowed: true, status: empty }
    }
  }

  executeTool(toolName: string, args: Record<string, unknown>, safety: ToolSafety): Promise<SpeculativeResult> {
    if (!this.bridge) {
      return this.toolExecutor(toolName, args).then((output) => ({
        callID: "live",
        toolName,
        output,
        cached: false,
        executedAt: Date.now(),
        discarded: false,
      }))
    }
    return this.bridge.executeTool(toolName, args, safety)
  }

  speculate(call: { id: string; toolName: string; args: Record<string, unknown>; safety: ToolSafety; predictedBy: string }): boolean {
    if (!this.bridge) return false
    try {
      return this.bridge.speculate(call)
    } catch {
      return false
    }
  }

  initHooks(configPath: string, onReload: (hooks: Record<string, any[]>) => void): Promise<void> {
    if (!this.bridge) return Promise.resolve()
    return this.bridge.initHookHotReload(configPath, onReload)
  }

  recall(query: string, limit?: number) {
    if (!this.bridge) return Promise.resolve([])
    return this.bridge.recall(query, limit)
  }

  /** Read-only cache lookup used by the live tool path. Never executes on miss. */
  consumeCache(toolName: string, args: Record<string, unknown>): SpeculativeResult | null {
    if (!this.bridge) return null
    try {
      return this.bridge.consume(toolName, args)
    } catch {
      return null
    }
  }

  getCost() {
    return this.bridge?.getCostTotal() ?? { usd: 0, tokens: 0 }
  }

  dispose(): void {
    this.bridge?.dispose()
    this.bridge = null
  }
}

export class SessionLifecycle extends Context.Service<SessionLifecycle, SessionLifecycleService>()(
  "@forge/SessionLifecycle",
) {}

export const SessionLifecycleLayer = Layer.succeed(SessionLifecycle, new SessionLifecycleService())

export const node = LayerNode.make({
  service: SessionLifecycle,
  layer: SessionLifecycleLayer,
  deps: [],
})

