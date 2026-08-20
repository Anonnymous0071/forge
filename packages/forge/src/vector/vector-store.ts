import { Database } from "bun:sqlite"

export interface VectorRecord {
  id: string
  collection: string
  content: string
  metadata: Record<string, unknown>
  embedding: Float32Array
  createdAt: number
}

export interface SearchResult {
  id: string
  content: string
  metadata: Record<string, unknown>
  score: number
}

export class VectorStore {
  private db: Database

  constructor(dbPath: string) {
    this.db = new Database(dbPath)
    this.db.exec("PRAGMA journal_mode = WAL")
    this.db.exec("PRAGMA foreign_keys = ON")
    this.init()
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vector_collections (
        name TEXT PRIMARY KEY,
        dimensions INTEGER NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
      );

      CREATE TABLE IF NOT EXISTS vector_records (
        id TEXT NOT NULL,
        collection TEXT NOT NULL REFERENCES vector_collections(name) ON DELETE CASCADE,
        content TEXT NOT NULL,
        metadata TEXT NOT NULL DEFAULT '{}',
        embedding BLOB NOT NULL,
        created_at INTEGER NOT NULL DEFAULT (unixepoch()),
        PRIMARY KEY (collection, id)
      );

      CREATE INDEX IF NOT EXISTS idx_vector_records_collection 
        ON vector_records(collection);
    `)
  }

  createCollection(name: string, dimensions: number): void {
    this.db.prepare(
      "INSERT OR IGNORE INTO vector_collections (name, dimensions) VALUES (?, ?)"
    ).run(name, dimensions)
  }

  upsert(record: VectorRecord): void {
    const metaJson = JSON.stringify(record.metadata)
    const embeddingBuf = Buffer.from(record.embedding.buffer)
    this.db.prepare(
      `INSERT INTO vector_records (id, collection, content, metadata, embedding, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(collection, id) DO UPDATE SET
         content = excluded.content,
         metadata = excluded.metadata,
         embedding = excluded.embedding,
         created_at = excluded.created_at`
    ).run(
      record.id,
      record.collection,
      record.content,
      metaJson,
      embeddingBuf,
      record.createdAt || Date.now()
    )
  }

  upsertBatch(records: VectorRecord[]): void {
    const stmt = this.db.prepare(
      `INSERT INTO vector_records (id, collection, content, metadata, embedding, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(collection, id) DO UPDATE SET
         content = excluded.content,
         metadata = excluded.metadata,
         embedding = excluded.embedding,
         created_at = excluded.created_at`
    )
    const tx = this.db.transaction((items: VectorRecord[]) => {
      for (const r of items) {
        stmt.run(
          r.id,
          r.collection,
          r.content,
          JSON.stringify(r.metadata),
          Buffer.from(r.embedding.buffer),
          r.createdAt || Date.now()
        )
      }
    })
    tx(records)
  }

  search(collection: string, queryEmbedding: Float32Array, topK: number = 10): SearchResult[] {
    const rows = this.db.prepare(
      "SELECT id, content, metadata, embedding FROM vector_records WHERE collection = ?"
    ).all(collection) as Array<{ id: string; content: string; metadata: string; embedding: Buffer }>

    const scored: SearchResult[] = []
    for (const row of rows) {
      const stored = new Float32Array(row.embedding.buffer, row.embedding.byteOffset, row.embedding.byteLength / 4)
      const score = cosineSimilarity(queryEmbedding, stored)
      scored.push({
        id: row.id,
        content: row.content,
        metadata: JSON.parse(row.metadata),
        score,
      })
    }

    scored.sort((a, b) => b.score - a.score)
    return scored.slice(0, topK)
  }

  delete(id: string, collection: string): boolean {
    const result = this.db.prepare(
      "DELETE FROM vector_records WHERE id = ? AND collection = ?"
    ).run(id, collection)
    return result.changes > 0
  }

  deleteCollection(name: string): void {
    this.db.prepare("DELETE FROM vector_records WHERE collection = ?").run(name)
    this.db.prepare("DELETE FROM vector_collections WHERE name = ?").run(name)
  }

  count(collection?: string): number {
    if (collection) {
      const row = this.db.prepare(
        "SELECT COUNT(*) as c FROM vector_records WHERE collection = ?"
      ).get(collection) as { c: number }
      return row.c
    }
    const row = this.db.prepare("SELECT COUNT(*) as c FROM vector_records").get() as { c: number }
    return row.c
  }

  listCollections(): Array<{ name: string; dimensions: number; createdAt: number }> {
    return this.db.prepare(
      "SELECT name, dimensions, created_at as createdAt FROM vector_collections ORDER BY name"
    ).all() as Array<{ name: string; dimensions: number; createdAt: number }>
  }

  close(): void {
    this.db.close()
  }
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  if (a.length !== b.length) return 0
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB)
  if (denom === 0) return 0
  return dot / denom
}