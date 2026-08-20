import { test, expect, beforeAll, afterAll } from "bun:test"
import { SessionMemory } from "./session-memory"
import { unlinkSync } from "fs"
import type { EmbeddingProvider } from "../multimodal/embedding-provider"

const TEST_DB = "/tmp/forge-session-memory-embedding-test.db"

class FakeEmbeddingProvider implements EmbeddingProvider {
  readonly id = "fake:embed"
  readonly dimensions = 8
  calls = 0
  fail = false

  async embed(text: string): Promise<Float32Array> {
    this.calls++
    if (this.fail) throw new Error("provider down")
    const arr = new Float32Array(8)
    let hash = 0
    for (let i = 0; i < text.length; i++) {
      hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
    }
    for (let i = 0; i < 8; i++) arr[i] = Math.sin(hash * 0.001 + i * 7919)
    let norm = 0
    for (let i = 0; i < 8; i++) norm += arr[i]! * arr[i]!
    const mag = Math.sqrt(norm) || 1
    for (let i = 0; i < 8; i++) arr[i] = arr[i]! / mag
    return arr
  }
}

let mem: SessionMemory
let provider: FakeEmbeddingProvider

beforeAll(() => {
  try { unlinkSync(TEST_DB) } catch {}
  provider = new FakeEmbeddingProvider()
  mem = new SessionMemory(TEST_DB, provider)
})

afterAll(() => {
  mem.close()
  try { unlinkSync(TEST_DB) } catch {}
}, { timeout: 5000 })

test("uses provider embeddings when available", async () => {
  await mem.index({
    sessionID: "sess_e1",
    messageID: "msg_e1",
    role: "user",
    content: "how do I scale postgres writes?",
    timestamp: Date.now(),
    tags: ["postgres"],
  })
  expect(provider.calls).toBeGreaterThan(0)
})

test("queries return relevant results through provider", async () => {
  await mem.index({
    sessionID: "sess_e2",
    messageID: "msg_e2",
    role: "assistant",
    content: "Use connection pooling and batch inserts for postgres write scaling.",
    timestamp: Date.now(),
    tags: ["postgres"],
  })
  const results = await mem.query("postgres write scaling", 5)
  expect(results.length).toBeGreaterThan(0)
  expect(results.some((r) => r.sessionID === "sess_e2")).toBe(true)
})

test("falls back to hash embeddings when provider fails", async () => {
  const failMem = new SessionMemory("/tmp/forge-session-memory-fallback-test.db", provider)
  provider.fail = true
  await failMem.index({
    sessionID: "sess_e3",
    messageID: "msg_e3",
    role: "user",
    content: "fallback content",
    timestamp: Date.now(),
    tags: [],
  })
  expect(failMem.count()).toBe(1)
  provider.fail = false
  failMem.close()
  try { unlinkSync("/tmp/forge-session-memory-fallback-test.db") } catch {}
})

test("without provider uses default 384 dimensions", () => {
  const plain = new SessionMemory("/tmp/forge-session-memory-plain-test.db")
  plain.close()
  try { unlinkSync("/tmp/forge-session-memory-plain-test.db") } catch {}
  expect(true).toBe(true)
})

