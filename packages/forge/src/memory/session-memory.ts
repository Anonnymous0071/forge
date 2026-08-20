import { VectorStore } from "../vector/vector-store"
import type { EmbeddingProvider } from "../multimodal/embedding-provider"

export interface SessionMemoryEntry {
  sessionID: string
  messageID: string
  role: "user" | "assistant" | "tool"
  content: string
  timestamp: number
  tags: string[]
}

export interface MemoryQueryResult {
  sessionID: string
  messageID: string
  role: string
  content: string
  score: number
  timestamp: number
  tags: string[]
}

const COLLECTION = "session_memory"
const DIMENSIONS = 384

export class SessionMemory {
  private store: VectorStore
  private dimensions: number
  private embedding: EmbeddingProvider | null

  constructor(dbPath: string, embedding?: EmbeddingProvider) {
    this.embedding = embedding ?? null
    this.dimensions = embedding?.dimensions ?? DIMENSIONS
    this.store = new VectorStore(dbPath)
    const cols = this.store.listCollections()
    if (!cols.some((c) => c.name === COLLECTION)) {
      this.store.createCollection(COLLECTION, this.dimensions)
    }
  }

  async index(entry: SessionMemoryEntry): Promise<void> {
    const embedding = await this.embed(entry.content)
    this.store.upsert({
      id: `${entry.sessionID}:${entry.messageID}`,
      collection: COLLECTION,
      content: entry.content,
      metadata: {
        sessionID: entry.sessionID,
        messageID: entry.messageID,
        role: entry.role,
        timestamp: entry.timestamp,
        tags: entry.tags,
      },
      embedding,
      createdAt: entry.timestamp,
    })
  }

  async indexBatch(entries: SessionMemoryEntry[]): Promise<void> {
    const records = await Promise.all(
      entries.map(async (entry) => ({
        id: `${entry.sessionID}:${entry.messageID}`,
        collection: COLLECTION,
        content: entry.content,
        metadata: {
          sessionID: entry.sessionID,
          messageID: entry.messageID,
          role: entry.role,
          timestamp: entry.timestamp,
          tags: entry.tags,
        },
        embedding: await this.embed(entry.content),
        createdAt: entry.timestamp,
      })),
    )
    this.store.upsertBatch(records)
  }

  async query(text: string, limit: number = 10): Promise<MemoryQueryResult[]> {
    const embedding = await this.embed(text)
    const results = this.store.search(COLLECTION, embedding, limit)
    return results.map((r) => ({
      sessionID: String(r.metadata.sessionID ?? ""),
      messageID: String(r.metadata.messageID ?? ""),
      role: String(r.metadata.role ?? ""),
      content: r.content,
      score: r.score,
      timestamp: Number(r.metadata.timestamp ?? 0),
      tags: (r.metadata.tags as string[]) ?? [],
    }))
  }

  deleteSession(sessionID: string): void {
    const all = this.store.search(COLLECTION, new Float32Array(this.dimensions).fill(0), 10000)
    for (const r of all) {
      if (r.metadata.sessionID === sessionID) {
        this.store.delete(r.id, COLLECTION)
      }
    }
  }

  count(): number {
    return this.store.count(COLLECTION)
  }

  close(): void {
    this.store.close()
  }

  private async embed(text: string): Promise<Float32Array> {
    if (this.embedding) {
      try {
        return await this.embedding.embed(text)
      } catch (err) {
        console.error("[session-memory] embedding provider failed, falling back to hash:", err)
      }
    }
    const normalized = text.toLowerCase().trim()
    const arr = new Float32Array(this.dimensions)
    let hash = 0
    for (let i = 0; i < normalized.length; i++) {
      hash = ((hash << 5) - hash + normalized.charCodeAt(i)) | 0
    }
    for (let i = 0; i < this.dimensions; i++) {
      const seed = (hash + i * 7919) & 0x7fffffff
      arr[i] = Math.sin(seed * 0.001) * Math.cos(seed * 0.0007)
    }
    let norm = 0
    for (let i = 0; i < this.dimensions; i++) norm += arr[i] * arr[i]
    const mag = Math.sqrt(norm) || 1
    for (let i = 0; i < this.dimensions; i++) arr[i] /= mag
    return arr
  }
}
