import { SessionMemory } from "../memory/session-memory"
import type { EmbeddingProvider } from "../multimodal/embedding-provider"
import { TokenCostLedger, type UsageEntry, type BudgetCap, type BudgetStatus } from "../ledger/cost-ledger"
import { HookHotReload } from "../hooks/hot-reload"
import { SpeculativeExecutor, type ToolSafety, type ToolExecutor, type SpeculativeResult } from "../speculative/speculative"

export interface LifecycleBridgeOptions {
  dbPath: string
  sessionID: string
  toolExecutor: ToolExecutor
  embedding?: EmbeddingProvider
  speculativePolicy?: { maxConcurrent?: number; ttlMs?: number; allowedSafety?: ToolSafety[] }
}

export class SessionLifecycleBridge {
  private memory: SessionMemory
  private ledger: TokenCostLedger
  private spec: SpeculativeExecutor
  private hooks: HookHotReload | null = null
  private sessionID: string

  constructor(opts: LifecycleBridgeOptions) {
    this.sessionID = opts.sessionID
    this.memory = new SessionMemory(opts.dbPath, opts.embedding)
    this.ledger = new TokenCostLedger(opts.dbPath)
    this.spec = new SpeculativeExecutor(opts.toolExecutor, {
      maxConcurrent: opts.speculativePolicy?.maxConcurrent ?? 4,
      ttlMs: opts.speculativePolicy?.ttlMs ?? 8000,
      allowedSafety: opts.speculativePolicy?.allowedSafety ?? ["read-only"],
    })
  }

  async onMessageCommit(input: {
    messageID: string
    role: "user" | "assistant" | "tool"
    content: string
    tags?: string[]
  }): Promise<void> {
    await this.memory.index({
      sessionID: this.sessionID,
      messageID: input.messageID,
      role: input.role,
      content: input.content,
      timestamp: Date.now(),
      tags: input.tags ?? [],
    })
  }

  async recall(query: string, limit?: number) {
    return this.memory.query(query, limit ?? 5)
  }

  recordUsage(entry: Omit<UsageEntry, "sessionID">): BudgetStatus | null {
    this.ledger.record({ ...entry, sessionID: this.sessionID })
    return null
  }

  checkBudget(cap: BudgetCap): BudgetStatus {
    return this.ledger.checkBudget(this.sessionID, cap)
  }

  enforceBudget(cap: BudgetCap): { allowed: boolean; status: BudgetStatus } {
    const status = this.ledger.checkBudget(this.sessionID, cap)
    return { allowed: status.withinBudget, status }
  }

  speculate(call: { id: string; toolName: string; args: Record<string, unknown>; safety: ToolSafety; predictedBy: string }): boolean {
    return this.spec.speculate(call)
  }

  async executeTool(
    toolName: string,
    args: Record<string, unknown>,
    safety: ToolSafety,
  ): Promise<SpeculativeResult> {
    return this.spec.executeWithSpeculation(toolName, args, safety)
  }

  initHookHotReload(configPath: string, onReload: (hooks: Record<string, any[]>) => void): Promise<void> {
    this.hooks = new HookHotReload({
      configPath,
      onReload,
      onError: (err) => console.error("[hook-hot-reload]", err.message),
    })
    return this.hooks.start()
  }

  stopHookHotReload(): void {
    if (this.hooks) {
      this.hooks.stop()
      this.hooks = null
    }
  }

  getCostTotal(): { usd: number; tokens: number } {
    return this.ledger.getSessionTotal(this.sessionID)
  }

  getProviderBreakdown() {
    return this.ledger.getProviderBreakdown(this.sessionID)
  }

  updateToolExecutor(fn: ToolExecutor): void {
    this.spec.clear()
    const oldSpec = this.spec
    this.spec = new SpeculativeExecutor(fn)
  }

  dispose(): void {
    this.stopHookHotReload()
    this.memory.close()
    this.ledger.close()
  }
}

