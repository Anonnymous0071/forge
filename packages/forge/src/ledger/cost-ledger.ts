import { VectorStore } from "../vector/vector-store"

export interface UsageEntry {
  sessionID: string
  agentID?: string
  provider: string
  model: string
  inputTokens: number
  outputTokens: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
  costUSD: number
  timestamp: number
  requestID: string
}

export interface BudgetCap {
  /** Max USD allowed before halt. */
  maxUSD?: number
  /** Max total tokens. */
  maxTokens?: number
  /** Warning threshold (0-1 fraction of max). */
  warnAt?: number
}

export interface BudgetStatus {
  withinBudget: boolean
  currentUSD: number
  currentTokens: number
  maxUSD?: number
  maxTokens?: number
  warning: boolean
  exceeded: boolean
}

const COLLECTION = "cost_ledger"
const DIMENSIONS = 16

export class TokenCostLedger {
  private store: VectorStore
  private caps: Map<string, BudgetCap> = new Map()
  private sessionTotals: Map<string, { usd: number; tokens: number }> = new Map()

  constructor(dbPath: string) {
    this.store = new VectorStore(dbPath)
    const cols = this.store.listCollections()
    if (!cols.some((c) => c.name === COLLECTION)) {
      this.store.createCollection(COLLECTION, DIMENSIONS)
    }
  }

  record(entry: UsageEntry): void {
    const id = `${entry.sessionID}:${entry.requestID}`
    this.store.upsert({
      id,
      collection: COLLECTION,
      content: JSON.stringify(entry),
      metadata: {
        sessionID: entry.sessionID,
        agentID: entry.agentID ?? "",
        provider: entry.provider,
        model: entry.model,
        inputTokens: entry.inputTokens,
        outputTokens: entry.outputTokens,
        costUSD: entry.costUSD,
        timestamp: entry.timestamp,
      },
      embedding: new Float32Array(DIMENSIONS).fill(0),
      createdAt: entry.timestamp,
    })
    const prev = this.sessionTotals.get(entry.sessionID) ?? { usd: 0, tokens: 0 }
    prev.usd += entry.costUSD
    prev.tokens += entry.inputTokens + entry.outputTokens
    this.sessionTotals.set(entry.sessionID, prev)
  }

  checkBudget(sessionID: string, cap: BudgetCap): BudgetStatus {
    this.caps.set(sessionID, cap)
    const totals = this.sessionTotals.get(sessionID) ?? { usd: 0, tokens: 0 }
    let warning = false
    let exceeded = false
    if (cap.maxUSD !== undefined) {
      if (totals.usd >= cap.maxUSD) exceeded = true
      else if (cap.warnAt !== undefined && totals.usd >= cap.maxUSD * cap.warnAt) warning = true
    }
    if (cap.maxTokens !== undefined) {
      if (totals.tokens >= cap.maxTokens) exceeded = true
      else if (cap.warnAt !== undefined && totals.tokens >= cap.maxTokens * cap.warnAt) warning = true
    }
    return {
      withinBudget: !exceeded,
      currentUSD: totals.usd,
      currentTokens: totals.tokens,
      maxUSD: cap.maxUSD,
      maxTokens: cap.maxTokens,
      warning,
      exceeded,
    }
  }

  getSessionTotal(sessionID: string): { usd: number; tokens: number } {
    return this.sessionTotals.get(sessionID) ?? { usd: 0, tokens: 0 }
  }

  getProviderBreakdown(sessionID: string): Array<{ provider: string; model: string; usd: number; tokens: number }> {
    const all = this.store.search(COLLECTION, new Float32Array(DIMENSIONS).fill(0), 100000)
    const map = new Map<string, { provider: string; model: string; usd: number; tokens: number }>()
    for (const r of all) {
      if (r.metadata.sessionID !== sessionID) continue
      const key = `${r.metadata.provider}:${r.metadata.model}`
      const existing = map.get(key) ?? { provider: String(r.metadata.provider), model: String(r.metadata.model), usd: 0, tokens: 0 }
      existing.usd += Number(r.metadata.costUSD ?? 0)
      existing.tokens += Number(r.metadata.inputTokens ?? 0) + Number(r.metadata.outputTokens ?? 0)
      map.set(key, existing)
    }
    return Array.from(map.values())
  }

  resetSession(sessionID: string): void {
    const all = this.store.search(COLLECTION, new Float32Array(DIMENSIONS).fill(0), 100000)
    for (const r of all) {
      if (r.metadata.sessionID === sessionID) {
        this.store.delete(r.id, COLLECTION)
      }
    }
    this.sessionTotals.delete(sessionID)
  }

  close(): void {
    this.store.close()
  }
}

