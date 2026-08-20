/**
 * Forge hooks — port dari Crush (charmbracelet) dengan kompatibilitas Claude Code.
 * Event-driven shell commands yang mengontrol perilaku agent.
 */

/** Hasil keputusan tunggal hook. */
export type HookDecision = "none" | "allow" | "deny"

/** Konfigurasi hook dari forge.json (skema identik Crush). */
export interface HookConfig {
  name?: string
  /** Regex tool yang dipicu; kosong = semua tool. */
  matcher?: string
  /** Shell command yang dieksekusi. */
  command: string
  /** Timeout detik. Default 30. */
  timeout?: number
}

/** Identitas satu hook yang jalan + hasil individunya. */
export interface HookInfo {
  name: string
  matcher?: string
  decision: HookDecision
  halt?: boolean
  reason?: string
  inputRewrite?: boolean
}

/** Hasil parsing output satu eksekusi hook. */
export interface HookResult {
  decision: HookDecision
  halt: boolean
  reason: string
  context: string
  /** Patch JSON top-level terhadap tool_input (opaque string). */
  updatedInput: string
}

/** Hasil gabungan semua hook untuk satu event. */
export interface AggregateResult {
  decision: HookDecision
  halt: boolean
  hookCount: number
  /** Info tiap hook sesuai urutan konfigurasi. */
  hooks: HookInfo[]
  /** Reason deny/halt digabung baris-baris. */
  reason: string
  /** Context semua hook digabung baris-baris. */
  context: string
  /** tool_input JSON hasil shallow-merge ("" bila tanpa patch). */
  updatedInput: string
}

/** Exit code yang menghentikan seluruh turn. */
export const HaltExitCode = 49

/** Payload JSON yang dialirkan ke stdin hook. */
export interface HookPayload {
  event: string
  session_id: string
  cwd: string
  tool_name: string
  /** Tool input sebagai objek JSON (kompatibel Claude Code). */
  tool_input: unknown
}