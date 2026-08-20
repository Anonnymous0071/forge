import { test, expect } from "bun:test"
import { resolveModelLimits } from "./model-limits"

test("exact match returns known limits", () => {
  const limits = resolveModelLimits(undefined, "claude-opus-5")
  expect(limits.context).toBe(200_000)
  expect(limits.output).toBe(32_768)
})

test("fuzzy match works with provider prefix", () => {
  const limits = resolveModelLimits(undefined, "agentrouter/claude-opus-5")
  expect(limits.context).toBe(200_000)
})

test("provider-reported limits override known", () => {
  const limits = resolveModelLimits({ context: 100_000, output: 4096 }, "claude-opus-5")
  expect(limits.context).toBe(100_000)
  expect(limits.output).toBe(4096)
})

test("unknown model falls back to defaults", () => {
  const limits = resolveModelLimits(undefined, "totally-unknown-model")
  expect(limits.context).toBe(128_000)
  expect(limits.output).toBe(8_192)
})

test("zero provider values are ignored", () => {
  const limits = resolveModelLimits({ context: 0, output: 0 }, "gpt-5.6-luna")
  expect(limits.context).toBe(128_000)
  expect(limits.output).toBe(16_384)
})

test("input derived from context minus output when not provided", () => {
  const limits = resolveModelLimits({ context: 64_000, output: 8_000 }, "unknown")
  expect(limits.input).toBe(56_000)
})

test("all forge providers resolve correctly", () => {
  const models = [
    "agentrouter/claude-opus-5",
    "dahl/kimi-k2.6",
    "poolside/laguna-s-2.1",
    "bbe-to/gpt-5.6-luna",
    "opencode-zen/deepseek-v4-flash-free",
    "inception/mercury-2",
    "bluesminds/gpt-5.6-sol",
  ]
  for (const m of models) {
    const limits = resolveModelLimits(undefined, m)
    expect(limits.context).toBeGreaterThan(0)
    expect(limits.output).toBeGreaterThan(0)
    expect(limits.input).toBeGreaterThan(0)
  }
})