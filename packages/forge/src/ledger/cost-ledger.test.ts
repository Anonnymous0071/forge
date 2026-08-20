import { test, expect, beforeAll, afterAll } from "bun:test"
import { TokenCostLedger } from "./cost-ledger"
import { unlinkSync } from "fs"

const TEST_DB = "/tmp/forge-cost-ledger-test.db"
let ledger: TokenCostLedger

beforeAll(() => {
  try { unlinkSync(TEST_DB) } catch {}
  ledger = new TokenCostLedger(TEST_DB)
})

afterAll(() => {
  ledger.close()
  try { unlinkSync(TEST_DB) } catch {}
}, { timeout: 5000 })

test("record accumulates session totals", () => {
  ledger.record({
    sessionID: "sess_1",
    provider: "openai",
    model: "gpt-5.6-luna",
    inputTokens: 1000,
    outputTokens: 500,
    costUSD: 0.05,
    timestamp: Date.now(),
    requestID: "req_1",
  })
  ledger.record({
    sessionID: "sess_1",
    provider: "openai",
    model: "gpt-5.6-luna",
    inputTokens: 2000,
    outputTokens: 1000,
    costUSD: 0.10,
    timestamp: Date.now() + 1000,
    requestID: "req_2",
  })
  const total = ledger.getSessionTotal("sess_1")
  expect(total.usd).toBeCloseTo(0.15, 5)
  expect(total.tokens).toBe(4500)
})

test("checkBudget warns at threshold", () => {
  const status = ledger.checkBudget("sess_1", { maxUSD: 1.00, warnAt: 0.5 })
  expect(status.warning).toBe(false)
  expect(status.exceeded).toBe(false)
  expect(status.withinBudget).toBe(true)
})

test("checkBudget detects exceeded USD", () => {
  ledger.record({
    sessionID: "sess_over",
    provider: "anthropic",
    model: "claude-opus-5",
    inputTokens: 100000,
    outputTokens: 50000,
    costUSD: 5.00,
    timestamp: Date.now(),
    requestID: "req_over",
  })
  const status = ledger.checkBudget("sess_over", { maxUSD: 1.00 })
  expect(status.exceeded).toBe(true)
  expect(status.withinBudget).toBe(false)
})

test("getProviderBreakdown aggregates per model", () => {
  const breakdown = ledger.getProviderBreakdown("sess_1")
  expect(breakdown.length).toBe(1)
  expect(breakdown[0].provider).toBe("openai")
  expect(breakdown[0].model).toBe("gpt-5.6-luna")
  expect(breakdown[0].usd).toBeCloseTo(0.15, 5)
})

test("resetSession clears all entries", () => {
  ledger.resetSession("sess_1")
  const total = ledger.getSessionTotal("sess_1")
  expect(total.usd).toBe(0)
  expect(total.tokens).toBe(0)
})

