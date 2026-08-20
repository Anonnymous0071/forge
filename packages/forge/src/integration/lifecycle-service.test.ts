import { test, expect, beforeAll, afterAll } from "bun:test"
import { SessionLifecycleService } from "./lifecycle-service"
import { unlinkSync } from "fs"

const TEST_DB = "/tmp/forge-lifecycle-svc-test.db"

let svc: SessionLifecycleService

beforeAll(() => {
  try { unlinkSync(TEST_DB) } catch {}
  svc = new SessionLifecycleService(TEST_DB)
  svc.init("sess_svc")
  svc.setToolExecutor(async (name, args) => ({ name, args, ok: true }))
})

afterAll(() => {
  svc.dispose()
  try { unlinkSync(TEST_DB) } catch {}
}, { timeout: 5000 })

test("init creates bridge and onCommit indexes", async () => {
  svc.onCommit({ messageID: "m1", role: "assistant", content: "The config uses PostgreSQL pooling", tags: ["db"] })
  const results = await svc.recall("postgres pooling", 5)
  expect(results.length).toBeGreaterThan(0)
})

test("onUsage records into ledger", () => {
  svc.onUsage({ provider: "openai", model: "gpt-5.6-luna", inputTokens: 1000, outputTokens: 500, costUSD: 0.03, timestamp: Date.now(), requestID: "r1" })
  expect(svc.getCost().usd).toBeGreaterThan(0)
})

test("enforce blocks when over budget", () => {
  svc.onUsage({ provider: "x", model: "y", inputTokens: 999999, outputTokens: 999999, costUSD: 50, timestamp: Date.now(), requestID: "r2" })
  const { allowed } = svc.enforce({ maxUSD: 1.0 })
  expect(allowed).toBe(false)
})

test("executeTool falls back to executor when no cache", async () => {
  const res = await svc.executeTool("read_file", { path: "/tmp/x" }, "read-only")
  expect(res.cached).toBe(false)
  expect((res.output as any).ok).toBe(true)
})

test("initHooks resolves with a valid config", async () => {
  const fs = require("fs")
  const cfg = "/tmp/forge-svc-hooks.json"
  fs.writeFileSync(cfg, JSON.stringify({ hooks: { PreToolUse: [{ command: "echo ok", name: "t" }] } }))
  await expect(svc.initHooks(cfg, () => {})).resolves.toBeUndefined()
  fs.unlinkSync(cfg)
})

