/**
 * Payload + env untuk eksekusi hook. Port dari Crush internal/hooks/input.go.
 */

import type { HookPayload } from "./types"

/** Bangun JSON stdin untuk command hook. ToolInput invalid → {}. */
export function buildPayload(
  eventName: string,
  sessionID: string,
  cwd: string,
  toolName: string,
  toolInputJSON: string,
): string {
  let toolInput: unknown = {}
  try {
    toolInput = JSON.parse(toolInputJSON || "{}")
  } catch {
    toolInput = {}
  }
  const payload: HookPayload = {
    event: eventName,
    session_id: sessionID,
    cwd,
    tool_name: toolName,
    tool_input: toolInput,
  }
  return JSON.stringify(payload)
}

/** Env var khusus hook; FORGE_ prefix + duplikat CRUSH_ untuk ekosistem lama. */
export function buildEnv(
  eventName: string,
  toolName: string,
  sessionID: string,
  cwd: string,
  projectDir: string,
  toolInputJSON: string,
): Record<string, string> {
  const env: Record<string, string> = {
    FORGE_EVENT: eventName,
    FORGE_TOOL_NAME: toolName,
    FORGE_SESSION_ID: sessionID,
    FORGE_CWD: cwd,
    FORGE_PROJECT_DIR: projectDir,
    CRUSH_EVENT: eventName,
    CRUSH_TOOL_NAME: toolName,
    CRUSH_SESSION_ID: sessionID,
    CRUSH_CWD: cwd,
    CRUSH_PROJECT_DIR: projectDir,
  }

  try {
    const input = JSON.parse(toolInputJSON || "{}")
    if (typeof input.command === "string") {
      env.FORGE_TOOL_INPUT_COMMAND = input.command
      env.CRUSH_TOOL_INPUT_COMMAND = input.command
    }
    if (typeof input.file_path === "string") {
      env.FORGE_TOOL_INPUT_FILE_PATH = input.file_path
      env.CRUSH_TOOL_INPUT_FILE_PATH = input.file_path
    }
  } catch {
    // tool input bukan JSON — env tool-spesifik diabaikan.
  }

  return env
}