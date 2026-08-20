export type ToolSafety = "read-only" | "read-write" | "destructive"

export interface SpeculativeToolCall {
  id: string
  toolName: string
  args: Record<string, unknown>
  safety: ToolSafety
  predictedBy: string
  expiresAt: number
}

export interface SpeculativeResult {
  callID: string
  toolName: string
  output: unknown
  cached: boolean
  executedAt: number
  discarded: boolean
}

export interface SpeculativePolicy {
  maxConcurrent: number
  ttlMs: number
  allowedSafety: ToolSafety[]
}

const DEFAULT_POLICY: SpeculativePolicy = {
  maxConcurrent: 4,
  ttlMs: 8000,
  allowedSafety: ["read-only"],
}

export type ToolExecutor = (toolName: string, args: Record<string, unknown>) => Promise<unknown>

export class SpeculativeExecutor {
  private policy: SpeculativePolicy
  private executor: ToolExecutor
  private pending: Map<string, SpeculativeToolCall> = new Map()
  private results: Map<string, SpeculativeResult> = new Map()
  private executed: Map<string, Promise<unknown>> = new Map()

  constructor(executor: ToolExecutor, policy: Partial<SpeculativePolicy> = {}) {
    this.executor = executor
    this.policy = { ...DEFAULT_POLICY, ...policy }
  }

  private keyFor(toolName: string, args: Record<string, unknown>): string {
    return `${toolName}:${JSON.stringify(args)}`
  }

  speculate(call: Omit<SpeculativeToolCall, "expiresAt">): boolean {
    if (!this.policy.allowedSafety.includes(call.safety)) return false
    const key = this.keyFor(call.toolName, call.args)
    if (this.results.has(key)) return false
    if (this.pending.has(key)) return false
    if (this.executed.size >= this.policy.maxConcurrent) return false
    const now = Date.now()
    const full: SpeculativeToolCall = { ...call, expiresAt: now + this.policy.ttlMs }
    this.pending.set(key, full)
    const promise = this.executor(call.toolName, call.args)
      .then((output) => {
        const result: SpeculativeResult = {
          callID: call.id,
          toolName: call.toolName,
          output,
          cached: true,
          executedAt: Date.now(),
          discarded: false,
        }
        this.results.set(key, result)
        this.pending.delete(key)
        this.executed.delete(key)
        return output
      })
      .catch((err) => {
        this.pending.delete(key)
        this.executed.delete(key)
        throw err
      })
    this.executed.set(key, promise)
    return true
  }

  isSpeculatable(toolName: string, safety: ToolSafety): boolean {
    return this.policy.allowedSafety.includes(safety)
  }

  consume(toolName: string, args: Record<string, unknown>): SpeculativeResult | null {
    const key = this.keyFor(toolName, args)
    const cached = this.results.get(key)
    if (!cached) return null
    this.results.delete(key)
    return cached
  }

  async executeWithSpeculation(
    toolName: string,
    args: Record<string, unknown>,
    safety: ToolSafety,
  ): Promise<SpeculativeResult> {
    const cached = this.consume(toolName, args)
    if (cached) return cached
    const output = await this.executor(toolName, args)
    return {
      callID: `live_${Date.now()}`,
      toolName,
      output,
      cached: false,
      executedAt: Date.now(),
      discarded: false,
    }
  }

  pruneExpired(): number {
    const now = Date.now()
    let pruned = 0
    for (const [key, call] of this.pending) {
      if (call.expiresAt <= now) {
        this.pending.delete(key)
        this.executed.delete(key)
        pruned++
      }
    }
    for (const [key, result] of this.results) {
      if (result.executedAt + this.policy.ttlMs <= now) {
        this.results.delete(key)
        pruned++
      }
    }
    return pruned
  }

  getStats(): { pending: number; cached: number; maxConcurrent: number } {
    return {
      pending: this.pending.size,
      cached: this.results.size,
      maxConcurrent: this.policy.maxConcurrent,
    }
  }

  clear(): void {
    this.pending.clear()
    this.results.clear()
    this.executed.clear()
  }
}

