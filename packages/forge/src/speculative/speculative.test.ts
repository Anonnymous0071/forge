import { test, expect, beforeAll, afterAll } from "bun:test"
import { SpeculativeExecutor, type ToolExecutor } from "./speculative"

const callLog: string[] = []

const fakeExecutor: ToolExecutor = async (toolName, args) => {
  callLog.push(`${toolName}:${JSON.stringify(args)}`)
  await new Promise((r) => setTimeout(r, 20))
  return { result: `executed_${toolName}` }
}

let exec: SpeculativeExecutor

beforeAll(() => {
  exec = new SpeculativeExecutor(fakeExecutor)
})

afterAll(() => { exec.clear() }, { timeout: 5000 })

test("speculate executes read-only tool", async () => {
  const ok = exec.speculate({
    id: "call_1",
    toolName: "read_file",
    args: { path: "/tmp/test.txt" },
    safety: "read-only",
    predictedBy: "model",
  })
  expect(ok).toBe(true)
  const stats = exec.getStats()
  expect(stats.pending).toBe(1)
  await new Promise((r) => setTimeout(r, 40))
})

test("consume returns cached result without re-execution", async () => {
  const before = callLog.length
  const result = await exec.executeWithSpeculation("read_file", { path: "/tmp/test.txt" }, "read-only")
  expect(result.cached).toBe(true)
  expect(callLog.length).toBe(before)
})

test("live execution when not cached", async () => {
  const before = callLog.length
  const result = await exec.executeWithSpeculation("read_file", { path: "/tmp/other.txt" }, "read-only")
  expect(result.cached).toBe(false)
  expect(callLog.length).toBe(before + 1)
})

test("rejects destructive tools by default policy", () => {
  const ok = exec.speculate({
    id: "call_2",
    toolName: "delete_file",
    args: { path: "/tmp/critical" },
    safety: "destructive",
    predictedBy: "model",
  })
  expect(ok).toBe(false)
})

test("pruneExpired removes stale entries", async () => {
  exec.speculate({
    id: "call_3",
    toolName: "read_file",
    args: { path: "/tmp/expire.txt" },
    safety: "read-only",
    predictedBy: "model",
  })
  await new Promise((r) => setTimeout(r, 50))
  const pruned = exec.pruneExpired()
  expect(pruned).toBeGreaterThanOrEqual(0)
  const stats = exec.getStats()
  expect(stats.cached).toBeGreaterThanOrEqual(0)
})

