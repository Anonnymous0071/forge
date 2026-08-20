/**
 * Parsing output hook: format Crush + kompatibilitas Claude Code.
 * Port dari Crush internal/hooks/input.go (parseStdout).
 */

import type { HookDecision, HookResult } from "./types"

/** Versi envelope output tertinggi yang dipahami. */
export const SupportedOutputVersion = 1

function parseDecision(s: string): HookDecision {
  switch (s.toLowerCase()) {
    case "allow":
      return "allow"
    case "deny":
      return "deny"
    default:
      return "none"
  }
}

/** Context terima string tunggal atau array string → join newline. */
function parseContext(raw: unknown): string {
  if (raw === null || raw === undefined) return ""
  if (typeof raw === "string") return raw
  if (Array.isArray(raw)) return raw.filter((s) => typeof s === "string" && s !== "").join("\n")
  return ""
}

/** RawMessage → string opaque; string JSON dibuka, objek/array apa adanya. */
function rawToString(raw: unknown): string {
  if (raw === null || raw === undefined) return ""
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  }
  return JSON.stringify(raw)
}

/** Output format Claude Code: {"hookSpecificOutput": {...}} */
function parseClaudeCodeOutput(data: unknown): HookResult {
  const obj = data as Record<string, unknown> | null
  if (!obj || typeof obj !== "object") return { decision: "none", halt: false, reason: "", context: "", updatedInput: "" }
  const updatedInput = obj.updatedInput
  return {
    decision: parseDecision(String(obj.permissionDecision ?? "")),
    reason: String(obj.permissionDecisionReason ?? ""),
    context: String(obj.additionalContext ?? ""),
    halt: false,
    updatedInput: updatedInput === null || updatedInput === undefined ? "" : rawToString(updatedInput),
  }
}

/** Parse stdout hook → HookResult. Output kosong/invalid = none. */
export function parseStdout(stdout: string): HookResult {
  const text = stdout.trim()
  const empty: HookResult = { decision: "none", halt: false, reason: "", context: "", updatedInput: "" }
  if (text === "") return empty

  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(text)
  } catch {
    return empty
  }
  if (!raw || typeof raw !== "object") return empty

  // Claude Code compat: hookSpecificOutput lebih diutamakan.
  if ("hookSpecificOutput" in raw) {
    return parseClaudeCodeOutput(raw.hookSpecificOutput)
  }

  const version = typeof raw.version === "number" ? raw.version : 1
  const updatedInput = raw.updated_input ?? raw.updatedInput
  return {
    decision: parseDecision(typeof raw.decision === "string" ? raw.decision : ""),
    halt: raw.halt === true,
    reason: typeof raw.reason === "string" ? raw.reason : "",
    context: parseContext(raw.context),
    updatedInput: updatedInput === null || updatedInput === undefined ? "" : rawToString(updatedInput),
    ...(version > SupportedOutputVersion ? {} : {}),
  }
}