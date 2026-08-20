/**
 * Runner hook — eksekusi paralel + agregasi keputusan.
 * Port dari Crush internal/hooks/runner.go ke TypeScript (Bun.spawn).
 */

import type { AggregateResult, HookConfig, HookDecision, HookInfo, HookResult } from "./types"
import { HaltExitCode } from "./types"
import { buildEnv, buildPayload } from "./payload"
import { parseStdout } from "./parse"
import { HookHotReload } from "./hot-reload"

interface CompiledHook {
  cfg: HookConfig
  matcher: RegExp | null
}

const DefaultTimeoutSec = 30

/** Abaikan goroutine setelah ctx batal selama grace ini (mirip WaitDelay 1s). */
const AbandonGraceMs = 1000

/** Gabungkan dua JSON objek level-top; key patch menimpa key base. */
export function shallowMerge(base: string, patch: string): string {
  let baseObj: Record<string, unknown>
  try {
    baseObj = base === "" ? {} : JSON.parse(base)
  } catch {
    throw new Error("tool_input is not a JSON object")
  }
  let patchObj: Record<string, unknown>
  try {
    patchObj = JSON.parse(patch)
  } catch {
    throw new Error("updated_input is not a JSON object")
  }
  if (typeof baseObj !== "object" || baseObj === null || Array.isArray(baseObj)) {
    throw new Error("tool_input is not a JSON object")
  }
  if (typeof patchObj !== "object" || patchObj === null || Array.isArray(patchObj)) {
    throw new Error("updated_input is not a JSON object")
  }
  return JSON.stringify({ ...baseObj, ...patchObj })
}

/** Agregasi hasil sesuai urutan konfigurasi. deny > allow > none. Halt sticky. */
export function aggregate(results: HookResult[], origToolInput: string): AggregateResult {
  let decision: HookDecision = "none"
  let halt = false
  const reasons: string[] = []
  const contexts: string[] = []
  let merged = origToolInput || "{}"
  let anyPatch = false

  for (const r of results) {
    switch (r.decision) {
      case "deny":
        decision = "deny"
        if (r.reason !== "") reasons.push(r.reason)
        break
      case "allow":
        if (decision !== "deny") decision = "allow"
        break
      case "none":
        break
    }
    if (r.halt) {
      halt = true
      if (r.reason !== "" && r.decision !== "deny") reasons.push(r.reason)
    }
    if (r.context !== "") contexts.push(r.context)
    if (r.updatedInput !== "") {
      try {
        merged = shallowMerge(merged, r.updatedInput)
        anyPatch = true
      } catch {
        // patch ditolak, diabaikan
      }
    }
  }

  return {
    decision,
    halt,
    hookCount: results.length,
    hooks: [],
    reason: reasons.join("\n"),
    context: contexts.join("\n"),
    updatedInput: anyPatch ? merged : "",
  }
}

/** Satu eksekusi command hook dengan timeout via AbortSignal. */
async function runOne(
  hook: HookConfig,
  env: Record<string, string>,
  payload: string,
  cwd: string,
  signal: AbortSignal,
): Promise<HookResult> {
  const timeoutMs = (hook.timeout ?? DefaultTimeoutSec) * 1000
  // Bun.spawn signal tidak membunuh child pada abort; kill shell saja tidak
  // membunuh grandchild yang memegang pipe. Spawn via setsid → kill group.
  let timedOut = false
  const proc = Bun.spawn(["setsid", "/bin/sh", "-c", hook.command], {
    cwd,
    env: { ...Bun.env, ...env },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  })
  proc.stdin.write(payload)
  proc.stdin.end()

  const killGroup = () => {
    try {
      const killer = Bun.spawn(["kill", "-9", `-${proc.pid}`], { stdout: "ignore", stderr: "ignore" })
      killer.exited.catch(() => {})
    } catch {
      try {
        proc.kill(9)
      } catch {
        // process sudah mati
      }
    }
  }
  const timer = setTimeout(() => {
    timedOut = true
    killGroup()
  }, timeoutMs)
  const onAbort = () => killGroup()
  signal.addEventListener("abort", onAbort, { once: true })

  try {
    const [stdoutBuf, stderrBuf] = await Promise.all([new Response(proc.stdout).arrayBuffer(), new Response(proc.stderr).arrayBuffer()])
    const exitCode = await proc.exited
    const stdout = Buffer.from(stdoutBuf).toString()
    const stderr = Buffer.from(stderrBuf).toString()

    if (timedOut || signal.aborted) {
      return { decision: "none", halt: false, reason: "", context: "", updatedInput: "" }
    }

    switch (exitCode) {
      case 0:
        return parseStdout(stdout)
      case 2: {
        const reason = stderr.trim() || "blocked by hook"
        return { decision: "deny", halt: false, reason, context: "", updatedInput: "" }
      }
      case HaltExitCode: {
        const reason = stderr.trim() || "turn halted by hook"
        return { decision: "deny", halt: true, reason, context: "", updatedInput: "" }
      }
      default:
        // Non-zero lain = error non-blocking.
        return { decision: "none", halt: false, reason: "", context: "", updatedInput: "" }
    }
  } finally {
    clearTimeout(timer)
    signal.removeEventListener("abort", onAbort)
  }
}

/** Runner menjalankan command hook untuk event, mengembalikan hasil agregat. */
export class Runner {
  private hooks: CompiledHook[]
  private cwd: string
  private projectDir: string

  constructor(hooks: HookConfig[], cwd: string, projectDir: string) {
    this.cwd = cwd
    this.projectDir = projectDir
    this.hooks = []
    for (const h of hooks) {
      let matcher: RegExp | null = null
      if (h.matcher) {
        try {
          matcher = new RegExp(h.matcher)
        } catch {
          // matcher gagal compile → skip hook
          continue
        }
      }
      this.hooks.push({ cfg: h, matcher })
    }
  }

  /** Konfigurasi hook sesuai urutan asli. */
  configs(): HookConfig[] {
    return this.hooks.map((h) => h.cfg)
  }

  /** Hook yang matcher-nya cocok dengan tool (atau tanpa matcher). */
  matching(toolName: string): HookConfig[] {
    return this.hooks.filter((h) => h.matcher === null || h.matcher.test(toolName)).map((h) => h.cfg)
  }

  async run(
    eventName: string,
    sessionID: string,
    toolName: string,
    toolInputJSON: string,
    signal?: AbortSignal,
  ): Promise<AggregateResult> {
    const matching = this.matching(toolName)
    if (matching.length === 0) {
      return { decision: "none", halt: false, hookCount: 0, hooks: [], reason: "", context: "", updatedInput: "" }
    }

    // Dedupe per command.
    const seen = new Set<string>()
    const deduped: HookConfig[] = []
    for (const h of matching) {
      if (seen.has(h.command)) continue
      seen.add(h.command)
      deduped.push(h)
    }

    const env = buildEnv(eventName, toolName, sessionID, this.cwd, this.projectDir, toolInputJSON)
    const payload = buildPayload(eventName, sessionID, this.cwd, toolName, toolInputJSON)

    const results = await Promise.all(deduped.map((h) => runOne(h, env, payload, this.cwd, signal ?? new AbortController().signal)))

    const agg = aggregate(results, toolInputJSON)
    agg.hooks = deduped.map((h, i) => {
      const info: HookInfo = {
        name: h.name ?? h.command,
        matcher: h.matcher,
        decision: results[i].decision,
      }
      if (results[i].halt) info.halt = true
      if (results[i].reason !== "") info.reason = results[i].reason
      if (results[i].updatedInput !== "") info.inputRewrite = true
      return info
    })
    return agg
  }

  /**
   * Watch a hooks config file and recompile on change (hot-reload).
   * Uses the SessionLifecycle HookHotReload bridge under the hood.
   */
  static watch(configPath: string, onReload: (hooks: Record<string, any[]>) => void): HookHotReload {
    const watcher = new HookHotReload({
      configPath,
      onReload,
      onError: (err) => console.error("[hooks] hot-reload error:", err.message),
    })
    void watcher.start()
    return watcher
  }
}
