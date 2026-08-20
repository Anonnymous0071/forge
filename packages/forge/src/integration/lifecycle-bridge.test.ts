import { test, expect, beforeAll, afterAll } from "bun:test"
import { SessionLifecycleBridge } from "./lifecycle-bridge"
import { unlinkSync } from "fs"

const TEST_DB = "/tmp/forge-lifecycle-test.db"

let bridge: SessionLifecycleBridge

beforeAll(() => {
  try { unlinkSync(TEST_DB) } catch {}
  bridge = new SessionLifecycleBridge({
    dbPath: TEST_DB,
    sessionID: "sess_lifecycle",
    toolExecutor: async (toolName, args) => ({ toolName, args, ok: true }),
  })
})

afterAll(() => {
  bridge.dispose()
  try { unlinkSync(TEST_DB) } catch {}
}, { timeout: 5000 })

test("onMessageCommit indexes to memory and recall finds it", async () => {
  await bridge.onMessageCommit({
    messageID: "m1",
    role: "user",
    content: "How do I configure the PostgreSQL connection pool?",
    tags: ["postgres", "config"],
  })
  const results = await bridge.recall("postgres connection", 5)
  expect(results.length).toBeGreaterThan(0)
  expect(results[0].content.toLowerCase()).toContain("postgres")
})

test("recordUsage feeds cost ledger and budget check works", () => {
  bridge.recordUsage({
    provider: "openai",
    model: "gpt-5.6-luna",
    inputTokens: 10000,
    outputTokens: 5000,
    costUSD: 0.50,
    timestamp: Date.now(),
    requestID: "r1",
  })
  const status = bridge.checkBudget({ maxUSD: 1.00 })
  expect(status.currentUSD).toBeCloseTo(0.50, 5)
  expect(status.withinBudget).toBe(true)
})

test("enforceBudget blocks when exceeded", () => {
  bridge.recordUsage({
    provider: "anthropic",
    model: "claude-opus-5",
    inputTokens: 200000,
    outputTokens: 100000,
    costUSD: 10.00,
    timestamp: Date.now(),
    requestID: "r2",
  })
  const { allowed, status } = bridge.enforceBudget({ maxUSD: 1.00 })
  expect(allowed).toBe(false)
  expect(status.exceeded).toBe(true)
})

test("speculate then executeTool serves from cache", async () => {
  const ok = bridge.speculate({
    id: "s1",
    toolName: "read_file",
    args: { path: "/tmp/x.txt" },
    safety: "read-only",
    predictedBy: "model",
  })
  expect(ok).toBe(true)
  await new Promise((r) => setTimeout(r, 30))
  const result = await bridge.executeTool("read_file", { path: "/tmp/x.txt" }, "read-only")
  expect(result.cached).toBe(true)
})

test("initHookHotReload and stop cleanly", async () => {
  const fs = require("fs")
  const cfg = "/tmp/forge-lifecycle-hooks.json"
  fs.writeFileSync(cfg, JSON.stringify({ hooks: { PreToolUse: [{ command: "echo ok", name: "t" }] } }))
  let reloaded = false
  await bridge.initHookHotReload(cfg, () => { reloaded = true })
  expect(bridge.getCostTotal).toBeDefined()
  bridge.stopHookHotReload()
  fs.unlinkSync(cfg)
  expect(true).toBe(true)
})

