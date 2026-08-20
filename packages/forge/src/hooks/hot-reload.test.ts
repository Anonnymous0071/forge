import { test, expect, beforeAll, afterAll } from "bun:test"
import { HookHotReload } from "./hot-reload"
import { writeFileSync, mkdirSync, rmSync } from "fs"
import { join } from "path"

const TEST_DIR = "/tmp/forge-hook-hotreload-test"
const CONFIG_PATH = join(TEST_DIR, "hooks.json")

let reloadCount = 0
let lastHooks: Record<string, any[]> = {}
let lastError: Error | null = null

beforeAll(() => {
  try { rmSync(TEST_DIR, { recursive: true }) } catch {}
  mkdirSync(TEST_DIR, { recursive: true })
})

afterAll(() => {
  try { rmSync(TEST_DIR, { recursive: true }) } catch {}
}, { timeout: 5000 })

test("loads valid config on start", async () => {
  const config = {
    hooks: {
      PreToolUse: [{ command: "echo test", name: "test-hook", matcher: "bash" }],
    },
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(config))
  reloadCount = 0
  lastHooks = {}
  const hr = new HookHotReload({
    configPath: CONFIG_PATH,
    onReload: (hooks) => { reloadCount++; lastHooks = hooks },
    onError: (err) => { lastError = err },
  })
  await hr.start()
  expect(reloadCount).toBe(1)
  expect(lastHooks.PreToolUse).toBeDefined()
  expect(lastHooks.PreToolUse.length).toBe(1)
  expect(lastHooks.PreToolUse[0].command).toBe("echo test")
  hr.stop()
})

test("rejects invalid event names", async () => {
  const config = {
    hooks: {
      InvalidEvent: [{ command: "echo bad" }],
    },
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(config))
  lastError = null
  const hr = new HookHotReload({
    configPath: CONFIG_PATH,
    onReload: () => {},
    onError: (err) => { lastError = err },
  })
  try {
    await hr.start()
  } catch {}
  expect(lastError).not.toBeNull()
  expect(lastError!.message).toContain("Unknown hook event")
  hr.stop()
})

test("rejects invalid regex matcher", async () => {
  const config = {
    hooks: {
      PreToolUse: [{ command: "echo test", matcher: "[invalid" }],
    },
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(config))
  lastError = null
  const hr = new HookHotReload({
    configPath: CONFIG_PATH,
    onReload: () => {},
    onError: (err) => { lastError = err },
  })
  try {
    await hr.start()
  } catch {}
  expect(lastError).not.toBeNull()
  expect(lastError!.message).toContain("invalid regex")
  hr.stop()
})

test("getHooks returns current state", async () => {
  const config = {
    hooks: {
      PostToolUse: [{ command: "echo post", timeout: 30 }],
    },
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(config))
  const hr = new HookHotReload({
    configPath: CONFIG_PATH,
    onReload: () => {},
    onError: () => {},
  })
  await hr.start()
  const hooks = hr.getHooks()
  expect(hooks.PostToolUse).toBeDefined()
  expect(hooks.PostToolUse[0].timeout).toBe(30)
  hr.stop()
})
