import { test, expect } from "bun:test"
import { Runner, shallowMerge, aggregate } from "./index"
import { parseStdout } from "./parse"
import type { HookResult } from "./types"

const CWD = "/home/trubs"
const PROJECT = "/home/trubs"

test("shallowMerge: patch menimpa key yang bertabrakan", () => {
  expect(shallowMerge('{"a":1,"b":2}', '{"b":9,"c":3}')).toBe('{"a":1,"b":9,"c":3}')
})

test("aggregate: deny menang atas allow", () => {
  const results: HookResult[] = [
    { decision: "allow", halt: false, reason: "", context: "", updatedInput: "" },
    { decision: "deny", halt: false, reason: "dilarang", context: "", updatedInput: "" },
  ]
  const agg = aggregate(results, "{}")
  expect(agg.decision).toBe("deny")
  expect(agg.reason).toBe("dilarang")
})

test("aggregate: halt sticky + reason", () => {
  const results: HookResult[] = [
    { decision: "none", halt: true, reason: "stop turn", context: "", updatedInput: "" },
  ]
  const agg = aggregate(results, "{}")
  expect(agg.halt).toBe(true)
  expect(agg.reason).toBe("stop turn")
})

test("aggregate: updated_input shallow merge berurutan", () => {
  const results: HookResult[] = [
    { decision: "none", halt: false, reason: "", context: "", updatedInput: '{"x":1}' },
    { decision: "none", halt: false, reason: "", context: "", updatedInput: '{"x":2,"y":3}' },
  ]
  const agg = aggregate(results, '{"z":0}')
  expect(JSON.parse(agg.updatedInput)).toEqual({ z: 0, x: 2, y: 3 })
})

test("parseStdout: format crush v1", () => {
  const r = parseStdout(JSON.stringify({ version: 1, decision: "deny", reason: "no", context: ["a", "b"] }))
  expect(r.decision).toBe("deny")
  expect(r.reason).toBe("no")
  expect(r.context).toBe("a\nb")
})

test("parseStdout: format claude hookSpecificOutput", () => {
  const r = parseStdout(JSON.stringify({ hookSpecificOutput: { permissionDecision: "allow", additionalContext: "ctx", updatedInput: { command: "ls" } } }))
  expect(r.decision).toBe("allow")
  expect(r.context).toBe("ctx")
  expect(r.updatedInput).toBe('{"command":"ls"}')
})

test("parseStdout: output kosong → none", () => {
  const r = parseStdout("   ")
  expect(r.decision).toBe("none")
})

test("runner: matcher memfilter tool", async () => {
  const runner = new Runner([{ name: "only-bash", matcher: "^bash$", command: "exit 2" }], CWD, PROJECT)
  expect(runner.matching("bash").length).toBe(1)
  expect(runner.matching("edit").length).toBe(0)
  const agg = await runner.run("PreToolUse", "ses_1", "edit", "{}")
  expect(agg.decision).toBe("none")
  expect(agg.hookCount).toBe(0)
})

test("runner: exit 2 = deny dengan reason stderr", async () => {
  const runner = new Runner([{ command: "echo 'dilarang rm' >&2; exit 2" }], CWD, PROJECT)
  const agg = await runner.run("PreToolUse", "ses_1", "bash", '{"command":"rm -rf /"}')
  expect(agg.decision).toBe("deny")
  expect(agg.reason).toContain("dilarang rm")
})

test("runner: exit 49 = halt", async () => {
  const runner = new Runner([{ command: "echo 'stop semua' >&2; exit 49" }], CWD, PROJECT)
  const agg = await runner.run("PreToolUse", "ses_1", "bash", "{}")
  expect(agg.decision).toBe("deny")
  expect(agg.halt).toBe(true)
  expect(agg.reason).toContain("stop semua")
})

test("runner: stdout JSON decision allow", async () => {
  const runner = new Runner([{ command: "echo '{\"version\":1,\"decision\":\"allow\"}'" }], CWD, PROJECT)
  const agg = await runner.run("PreToolUse", "ses_1", "bash", "{}")
  expect(agg.decision).toBe("allow")
})

test("runner: claude format via stdout", async () => {
  const runner = new Runner([{ command: "echo '{\"hookSpecificOutput\":{\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"blok\"}}'" }], CWD, PROJECT)
  const agg = await runner.run("PreToolUse", "ses_1", "bash", "{}")
  expect(agg.decision).toBe("deny")
  expect(agg.reason).toBe("blok")
})

test("runner: dedupe command duplikat", async () => {
  const runner = new Runner(
    [
      { command: "echo '{\"decision\":\"deny\"}'" },
      { command: "echo '{\"decision\":\"deny\"}'" },
    ],
    CWD,
    PROJECT,
  )
  const agg = await runner.run("PreToolUse", "ses_1", "bash", "{}")
  expect(agg.hookCount).toBe(1)
})

test("runner: timeout hook → none (non-blocking)", async () => {
  const runner = new Runner([{ command: "sleep 10", timeout: 1 }], CWD, PROJECT)
  const agg = await runner.run("PreToolUse", "ses_1", "bash", "{}")
  expect(agg.decision).toBe("none")
  expect(agg.halt).toBe(false)
})

test("runner: env payload terisi", async () => {
  const runner = new Runner([{ command: "cat > /tmp/hook_payload_check.json; echo '{\"decision\":\"allow\"}'" }], CWD, PROJECT)
  const agg = await runner.run("PreToolUse", "ses_42", "bash", '{"command":"ls"}')
  expect(agg.decision).toBe("allow")
  const saved = JSON.parse(await Bun.file("/tmp/hook_payload_check.json").text())
  expect(saved.event).toBe("PreToolUse")
  expect(saved.session_id).toBe("ses_42")
  expect(saved.tool_name).toBe("bash")
  expect(saved.tool_input).toEqual({ command: "ls" })
  await Bun.write("/tmp/hook_payload_check.json", "")
})