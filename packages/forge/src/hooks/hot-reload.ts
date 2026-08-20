import { watch, type FSWatcher } from "fs"
import { readFile } from "fs/promises"
import { resolve, dirname } from "path"
import type { HookConfig } from "./types"

export interface HotReloadOptions {
  configPath: string
  onReload: (hooks: Record<string, HookConfig[]>) => void
  onError?: (error: Error) => void
  debounceMs?: number
}

export class HookHotReload {
  private watcher: FSWatcher | null = null
  private configPath: string
  private onReload: (hooks: Record<string, HookConfig[]>) => void
  private onError?: (error: Error) => void
  private debounceMs: number
  private debounceTimer: ReturnType<typeof setTimeout> | null = null
  private currentHooks: Record<string, HookConfig[]> = {}

  constructor(options: HotReloadOptions) {
    this.configPath = resolve(options.configPath)
    this.onReload = options.onReload
    this.onError = options.onError
    this.debounceMs = options.debounceMs ?? 300
  }

  async start(): Promise<void> {
    await this.loadAndValidate()
    const dir = dirname(this.configPath)
    this.watcher = watch(dir, { persistent: true }, (eventType, filename) => {
      if (!filename) return
      const fullPath = resolve(dir, filename)
      if (fullPath !== this.configPath) return
      if (this.debounceTimer) clearTimeout(this.debounceTimer)
      this.debounceTimer = setTimeout(() => {
        this.loadAndValidate().catch((err) => {
          if (this.onError) this.onError(err as Error)
        })
      }, this.debounceMs)
    })
  }

  stop(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    if (this.watcher) {
      this.watcher.close()
      this.watcher = null
    }
  }

  getHooks(): Record<string, HookConfig[]> {
    return this.currentHooks
  }

  private async loadAndValidate(): Promise<void> {
    try {
      const raw = await readFile(this.configPath, "utf-8")
      const parsed = JSON.parse(raw)
      const hooks = this.extractHooks(parsed)
      const validationErrors = this.validate(hooks)
      if (validationErrors.length > 0) {
        throw new Error(`Hook config validation failed:\n${validationErrors.join("\n")}`)
      }
      this.currentHooks = hooks
      this.onReload(hooks)
    } catch (err) {
      if (this.onError) this.onError(err as Error)
      throw err
    }
  }

  private extractHooks(config: unknown): Record<string, HookConfig[]> {
    if (!config || typeof config !== "object") return {}
    const obj = config as Record<string, unknown>
    const hooksSection = obj.hooks ?? obj
    if (!hooksSection || typeof hooksSection !== "object") return {}
    const result: Record<string, HookConfig[]> = {}
    for (const [event, value] of Object.entries(hooksSection as Record<string, unknown>)) {
      if (!Array.isArray(value)) continue
      const configs: HookConfig[] = []
      for (const item of value) {
        if (!item || typeof item !== "object") continue
        const cfg = item as Record<string, unknown>
        if (typeof cfg.command !== "string" || cfg.command.trim() === "") continue
        configs.push({
          name: typeof cfg.name === "string" ? cfg.name : undefined,
          matcher: typeof cfg.matcher === "string" ? cfg.matcher : undefined,
          command: cfg.command,
          timeout: typeof cfg.timeout === "number" && cfg.timeout > 0 ? cfg.timeout : undefined,
        })
      }
      if (configs.length > 0) result[event] = configs
    }
    return result
  }

  private validate(hooks: Record<string, HookConfig[]>): string[] {
    const errors: string[] = []
    const validEvents = ["PreToolUse", "PostToolUse", "Notification", "Stop", "SubagentStop", "PreCompact"]
    for (const event of Object.keys(hooks)) {
      if (!validEvents.includes(event)) {
        errors.push(`Unknown hook event: "${event}". Valid events: ${validEvents.join(", ")}`)
      }
      for (const hook of hooks[event]) {
        if (!hook.command || hook.command.trim() === "") {
          errors.push(`Hook "${hook.name ?? "unnamed"}" in event "${event}" has empty command`)
        }
        if (hook.matcher) {
          try {
            new RegExp(hook.matcher)
          } catch {
            errors.push(`Hook "${hook.name ?? "unnamed"}" in event "${event}" has invalid regex matcher: "${hook.matcher}"`)
          }
        }
        if (hook.timeout !== undefined && (hook.timeout < 1 || hook.timeout > 300)) {
          errors.push(`Hook "${hook.name ?? "unnamed"}" in event "${event}" has timeout out of range (1-300s): ${hook.timeout}`)
        }
      }
    }
    return errors
  }
}
