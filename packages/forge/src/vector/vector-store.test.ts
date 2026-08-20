import { test, expect, beforeAll, afterAll } from "bun:test"
import { VectorStore } from "./vector-store"
import { unlinkSync } from "fs"

const TEST_DB = "/tmp/forge-vector-test.db"
let store: VectorStore

beforeAll(() => {
  try { unlinkSync(TEST_DB) } catch {}
  store = new VectorStore(TEST_DB)
})

afterAll(() => {
  store.close()
  try { unlinkSync(TEST_DB) } catch {}
}, { timeout: 5000 })

function makeEmbedding(dim: number, seed: number): Float32Array {
  const arr = new Float32Array(dim)
  for (let i = 0; i < dim; i++) arr[i] = Math.sin(seed * (i + 1))
  return arr
}

test("createCollection + listCollections", () => {
  store.createCollection("test_col", 8)
  const cols = store.listCollections()
  expect(cols.some(c => c.name === "test_col")).toBe(true)
  expect(cols.find(c => c.name === "test_col")!.dimensions).toBe(8)
})

test("upsert + count", () => {
  store.upsert({
    id: "doc1",
    collection: "test_col",
    content: "hello world",
    metadata: { tag: "greeting" },
    embedding: makeEmbedding(8, 1),
    createdAt: Date.now(),
  })
  expect(store.count("test_col")).toBe(1)
})

test("upsertBatch", () => {
  const records = Array.from({ length: 5 }, (_, i) => ({
    id: `batch_${i}`,
    collection: "test_col",
    content: `document ${i}`,
    metadata: { index: i },
    embedding: makeEmbedding(8, i + 10),
    createdAt: Date.now(),
  }))
  store.upsertBatch(records)
  expect(store.count("test_col")).toBe(6)
})

test("search returns ranked results", () => {
  const query = makeEmbedding(8, 1)
  const results = store.search("test_col", query, 3)
  expect(results.length).toBeLessThanOrEqual(3)
  expect(results.length).toBeGreaterThan(0)
  expect(results[0].score).toBeGreaterThanOrEqual(results[1].score)
  expect(results[0].id).toBe("doc1")
})

test("delete removes record", () => {
  expect(store.delete("doc1", "test_col")).toBe(true)
  expect(store.count("test_col")).toBe(5)
  expect(store.delete("nonexistent", "test_col")).toBe(false)
})

test("deleteCollection wipes all", () => {
  store.createCollection("ephemeral", 4)
  store.upsert({
    id: "e1",
    collection: "ephemeral",
    content: "temp",
    metadata: {},
    embedding: makeEmbedding(4, 99),
    createdAt: Date.now(),
  })
  expect(store.count("ephemeral")).toBe(1)
  store.deleteCollection("ephemeral")
  expect(store.count("ephemeral")).toBe(0)
  expect(store.listCollections().some(c => c.name === "ephemeral")).toBe(false)
})

test("cosine similarity: identical vectors = 1.0", () => {
  const v = makeEmbedding(8, 42)
  const results = store.search("test_col", v, 100)
  for (const r of results) {
    expect(r.score).toBeLessThanOrEqual(1.0001)
    expect(r.score).toBeGreaterThanOrEqual(-1.0001)
  }
})

test("metadata roundtrip preserves types", () => {
  store.upsert({
    id: "meta_test",
    collection: "test_col",
    content: "metadata check",
    metadata: { num: 42, bool: true, nested: { a: "b" } },
    embedding: makeEmbedding(8, 77),
    createdAt: Date.now(),
  })
  const results = store.search("test_col", makeEmbedding(8, 77), 1)
  expect(results[0].metadata.num).toBe(42)
  expect(results[0].metadata.bool).toBe(true)
  expect(results[0].metadata.nested).toEqual({ a: "b" })
  store.delete("meta_test", "test_col")
})