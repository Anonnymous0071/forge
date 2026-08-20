import { test, expect, beforeAll, afterAll } from "bun:test"
import { SessionMemory } from "./session-memory"
import { unlinkSync } from "fs"

const TEST_DB = "/tmp/forge-session-memory-test.db"
let mem: SessionMemory

beforeAll(() => {
  try { unlinkSync(TEST_DB) } catch {}
  mem = new SessionMemory(TEST_DB)
})

afterAll(() => {
  mem.close()
  try { unlinkSync(TEST_DB) } catch {}
}, { timeout: 5000 })

test("index and query returns relevant results", async () => {
  await mem.index({
    sessionID: "sess_1",
    messageID: "msg_1",
    role: "user",
    content: "How do I fix the database connection timeout error?",
    timestamp: Date.now(),
    tags: ["database", "timeout"],
  })
  await mem.index({
    sessionID: "sess_1",
    messageID: "msg_2",
    role: "assistant",
    content: "Check your connection pool settings and increase the timeout value.",
    timestamp: Date.now() + 1000,
    tags: ["database", "connection"],
  })
  await mem.index({
    sessionID: "sess_2",
    messageID: "msg_3",
    role: "user",
    content: "What is the best way to deploy a React application?",
    timestamp: Date.now() + 2000,
    tags: ["react", "deploy"],
  })

  const results = await mem.query("database connection issue", 5)
  expect(results.length).toBeGreaterThan(0)
  const hasDatabaseContent = results.some((r) => r.content.toLowerCase().includes("database") || r.content.toLowerCase().includes("connection"))
  expect(hasDatabaseContent).toBe(true)
})

test("count reflects indexed entries", async () => {
  const count = mem.count()
  expect(count).toBeGreaterThanOrEqual(3)
})

test("deleteSession removes all entries for that session", async () => {
  await mem.index({
    sessionID: "sess_delete",
    messageID: "msg_del_1",
    role: "user",
    content: "This should be deleted",
    timestamp: Date.now(),
    tags: [],
  })
  const before = mem.count()
  mem.deleteSession("sess_delete")
  const after = mem.count()
  expect(after).toBeLessThan(before)
})

test("query with no matches returns empty or low-score results", async () => {
  const results = await mem.query("xyznonexistenttopic12345", 5)
  if (results.length > 0) {
    for (const r of results) {
      expect(r.score).toBeLessThan(0.5)
    }
  }
})
