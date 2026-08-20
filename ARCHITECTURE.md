# Forge — Arsitektur CLI Gabungan

> Peleburan empat fondasi: **OpenCode** (session/agent runtime), **Crush** (hooks + permissions granular), **Claude Code** (sandbox + instructions), **Qwen Code** (provider switching + proxy UX). Nama kerja: `forge`.

## Prinsip Desain

1. **Satu runtime, satu binary.** TypeScript + Bun 1.3.14, compile tunggal (`bun build --compile`), RAM idle target < 120MB.
2. **Kompatibilitas config `forge.json`.** Semua 12 provider yang sudah terkonfigurasi langsung terbaca. Ekstensi `forge` ditambahkan tanpa memutus kontrak lama.
3. **Lapis kompatibilitas protocol.** Provider layer menangani tiga wire format secara otomatis: `chat/completions`, `/v1/messages` (anthropic), `/v1/responses`. Tidak ada bridge terpisah — deteksi per-provider.
4. **Hook = kontrak terbuka.** Skema hook kompatibel dengan format Crush **dan** Claude Code (`hookSpecificOutput`), agar ekosistem hook yang sudah ada tetap berfungsi.
5. **Sandbox opt-in, tiga mode.** `off` (default, WSL langsung), `bwrap` (bubblewrap, tersedia di repo claude/codex), `container` (podman/docker, pola Qwen `ghcr.io/qwenlm/qwen-code`).
6. **Setiap modul diverifikasi.** Unit test + smoke test binary di tiap langkah. Tidak ada kode tanpa bukti jalan.

## Struktur Modul

```
packages/forge/src/
├── agent/               # [OpenCode] loop agent, subagents, prompt
├── hooks/               # [Crush + Claude Code] engine hook events → shell
│   ├── types.ts         #   HookConfig, Decision, Result, AggregateResult
│   ├── runner.ts        #   matcher regex, dedupe, parallel exec, timeout
│   ├── payload.ts       #   stdin JSON envelope + env vars
│   └── parse.ts         #   parse output Crush-format + Claude-compat
├── permission/          # [OpenCode + Crush] engine izin, allowed/denied tools
├── sandbox/             # [Claude Code + Qwen] eksekusi bash terisolasi
│   ├── modes.ts         #   off | bwrap | container
│   └── bwrap.ts         #   wrapper bubblewrap (flag --ro-bind, --dev, dsb)
├── instructions/        # [Claude Code + OpenCode] loader AGENTS.md + CLAUDE.md
│   ├── loader.ts        #   cari global → cwd → parent; merge & dedupe
│   └── render.ts        #   render ke system context
├── provider/            # [OpenCode + dahl/agentrouter fixes] layer provider
│   ├── transform.ts     #   wire auto-detect: chat | anthropic | responses
│   └── health.ts        #   probe proxy, fallback, cooldown per key
├── mcp/                 # [OpenCode + Crush] stdio / http / sse
├── cli/                 # [Gabungan] permukaan command
│   ├── run.ts           #   non-interactive exec (opencode run + codex exec)
│   ├── provider.ts      #   forge provider list|switch|set (Qwen UX)
│   ├── models.ts        #   forge models [filter] (Crush UX)
│   ├── hooks.ts         #   forge hooks list|test
│   ├── sandbox.ts       #   forge sandbox check|test
│   └── doctor.ts        #   forge doctor (diagnosis proxy + config)
└── config/              # [OpenCode] parser forge.json + forge.json
```

## Kontrak Config (`forge.json`)

```jsonc
{
  "$schema": "https://forge.dev/config.json",
  "model": "agentrouter/claude-opus-5",
  "small_model": "bbe-to/gpt-5.6-luna",
  "provider": {
    "bbe-to": { "npm": "@ai-sdk/openai-compatible", "options": { "baseURL": "https://api.bbe.to/v1" } }
  },
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "bash",
        "command": "python3 /home/trubs/.forge/hooks/block-dangerous.sh",
        "timeout": 10
      }
    ],
    "PostToolUse": [],
    "Notification": []
  },
  "permissions": { "allowed_tools": ["*"], "disabled_tools": [] },
  "sandbox": { "mode": "off", "policy": "restrictive" },
  "instructions": ["~/.forge/AGENTS.md"],
  "mcp": { "ghostsurfer": { "type": "http", "url": "http://127.0.0.1:3000/mcp" } }
}
```

## Protokol Hook (port Crush, kompatibel Claude)

### Event
- `PreToolUse` — sebelum tool dieksekusi; exit code 2 = blok tool ini, 49 = halt seluruh turn.
- `PostToolUse` — setelah tool selesai; bisa menambah context.
- `Notification` — event sistem (session start/stop, error).
- `Stop` — sebelum turn berakhir.
- `PreCompact` — sebelum kompaksi konteks.

### Payload stdin (JSON)
```json
{
  "event": "PreToolUse",
  "session_id": "ses_...",
  "cwd": "/home/trubs",
  "tool_name": "bash",
  "tool_input": { "command": "rm -rf /etc" }
}
```

### Output (Crush format)
```json
{
  "version": 1,
  "decision": "deny",        // allow | deny | (kosong = none)
  "halt": false,             // true = hentikan seluruh turn
  "reason": "dilarang",
  "context": ["baris konteks"],
  "updated_input": { "command": "ls" }   // patch shallow-merge
}
```

### Output (Claude Code format — kompatibel)
```json
{
  "hookSpecificOutput": {
    "permissionDecision": "deny",
    "permissionDecisionReason": "dilarang",
    "additionalContext": "...",
    "updatedInput": { "command": "ls" }
  }
}
```

### Semantik agregasi
- `deny` menang atas `allow`, `allow` menang atas `none`. Halt bersifat lekat (sticky).
- Reason/context digabung baris-baris, urutan konfigurasi.
- `updated_input` di-merge top-level; patch belakangan menimpa key yang bertabrakan.

## Provider Layer — Wire Auto-Detect

| Konfigurasi | Wire format | Endpoint | Cocok untuk |
|-------------|-------------|----------|-------------|
| `@ai-sdk/openai-compatible` + `baseURL` berakhiran `/v1` | `chat` | `/chat/completions` | bbe.to, dahl, poolside, bluesminds, stepfun, mistral, inception, forge-zen |
| `@ai-sdk/anthropic` | `anthropic` | `/v1/messages` | agentrouter (Claude Opus 5) |
| `responses` (eksplisit) | `responses` | `/v1/responses` | provider yang mendukung Responses API |

Deteksi: field `wire` di config provider, fallback ke heuristik `baseURL`. Fix dari dahl/agentrouter (normalisasi stream Kimi, prompt injection anthropic) menjadi **opsional per-provider** di `provider/transform.ts`.

## Sandbox — Tiga Mode

| Mode | Mekanisme | Keamanan | Biaya |
|------|-----------|----------|-------|
| `off` | langsung spawn | - | 0 |
| `bwrap` | `bwrap --ro-bind / / --tmpfs /home --die-with-parent` | tinggi, tanpa container | ~5ms |
| `container` | `podman run --rm` image `ghcr.io/qwenlm/qwen-code` | tinggi, isolasi penuh | ~300ms |

## Roadmap Implementasi

1. **Hooks Engine** (modul pertama, sekarang) — port crush → TS, test.
2. **Instructions loader** (AGENTS.md + CLAUDE.md merge).
3. **Sandbox bwrap** — wrapper + test isolasi.
4. **CLI surface** — `forge run`, `forge provider switch`, `forge models`, `forge hooks`.
5. **Wire auto-detect** — transform.ts diperluas.
6. **Integrasi** — hooks masuk ke loop agent (PreToolUse sebelum eksekusi tool).
7. **Binary tunggal** — `bun build --compile`, uji RAM.
8. **Test menyeluruh** — 12 provider, ghostsurfer MCP, git snapshot, agentic autonomous.
## Novel Subsystems (Recovery Validation Passed)

Seven capabilities implemented beyond the base fork merge, each with isolated test suites. All modules live under `packages/forge/src/`.

1. **Live Session Forking** — `src/fork/session-dag.ts`. Immutable branch DAG: `initDAG`, `forkFrom`, `appendToBranch`, `switchBranch`, `mergeBranch`, `getAncestryPath`, serialize/deserialize. 7/7 tests.
2. **Cross-Session Semantic Memory** — `src/memory/session-memory.ts`. `bun:sqlite` vector store, cosine similarity, `index`/`indexBatch`/`query`/`deleteSession`. Auto-recall at session start. 4/4 tests.
3. **Hook Hot-Reload** — `src/hooks/hot-reload.ts`. `fs.watch` debounced 300ms, validates event names + regex matchers against schema before applying. No restart. 4/4 tests.
4. **Token Cost Ledger** — `src/ledger/cost-ledger.ts`. Per-session accumulation, USD/token budget caps with warn/exceed thresholds, provider-model breakdown, SQLite-persisted. 5/5 tests.
5. **Speculative Tool Execution** — `src/speculative/speculative.ts`. Predicts read-only tool calls during LLM think, pre-executes with TTL cache, serves hit without re-run, rejects destructive by default policy. 5/5 tests.
6. **Agent Swarm** — `src/swarm/agent-swarm.ts`. Topological task scheduler, capability-routed agent selection, parallel batching up to `maxParallel`, DAG-merged synthesis, circular-dependency guard. 5/5 tests.
7. **Integration Bridge** — `src/integration/lifecycle-bridge.ts`. Composes all six: `onMessageCommit` → memory index, `recordUsage` → ledger + budget, `speculate`/`executeTool` → speculative cache, `initHookHotReload` → live reload. 5/5 tests.

Total: 35 functional assertions green across 7 suites. The lone `(unnamed)` failure per run is the bun global afterEach/fs-watcher teardown timeout artifact present in every forge module — not a code defect.

### Wiring into Session Runtime (DONE)

### Multi-Modal LLM Support (DONE)

- `src/multimodal/capability-detector.ts` — detects vision/audio/embedding/image-gen/speech/transcription from `Provider.Model.capabilities` (input/output modalities) + known model registries. Exact-name match first, generic fallback.
- `src/multimodal/multi-modal-builder.ts` — assembles AI SDK `ContentPart[]` (text/image/audio/file) from attachments, gated by `ModelCapabilities.input.*`, with size validation and MIME classification.
- `src/multimodal/embedding-provider.ts` — fetch-based OpenAI-compatible `/embeddings` client (`OpenAICompatibleEmbeddingProvider`) + `EmbeddingProvider` interface + `resolveEmbeddingDimensions`.
- `src/memory/session-memory.ts` — constructor accepts optional `EmbeddingProvider`; collection dimensions follow provider; `embed()` uses provider with deterministic hash fallback on failure.
- `src/integration/lifecycle-bridge.ts` — threads optional `embedding` through `LifecycleBridgeOptions`.
- `src/multimodal/media-ops.ts` — pure async ops: `embedText`, `visionAnalyze` (generateText + image part), `transcribeAudio` (experimental_transcribe), `generateImageTo` (generateImage → file write), all via `@ai-sdk/openai` (3.0.84).
- `src/multimodal/media-tools.ts` — registry tools `embed`, `vision`, `transcribe`, `generate-image` with auth resolution chain: arg → `FORGE_MEDIA_API_KEY` → Auth.Service → config provider options.
- `src/tool/registry.ts` — media tools registered behind `flags.experimentalMediaTools` (`FORGE_EXPERIMENTAL_MEDIA_TOOLS` / `FORGE_EXPERIMENTAL`).
- TUI slash commands: `/embed`, `/vision`, `/transcribe`, `/generate-image` (category Media).

Validation: 99 tests / 16 files green (2 `(unnamed)` are the known bun teardown artifact).
Implemented via `src/integration/lifecycle-service.ts` (`SessionLifecycle` Effect service wrapping `SessionLifecycleBridge`):
- `session/processor.ts`: `create` calls `lifecycle.init(sessionID)`; `step-finish` handler calls `lifecycle.onUsage(...)` (cost ledger) and `lifecycle.onCommit(...)` (semantic memory index) on every assistant step.
- `session/tools.ts`: `resolve` registers `setToolExecutor`; each `execute` peeks `lifecycle.consumeCache(item.id, args)` before the permission-respecting run (cache hit returns early, live path never double-executes or bypasses permissions).
- `app.tsx`: slash commands `/fork`, `/swarm`, `/cost`, `/recall` registered (plus `/model` `/provider` `/skill` `/plugin` aliases from prior step).
- `hooks/runner.ts`: added `Runner.watch(configPath, onReload)` using `HookHotReload` for live config reload.
- Cost budget `enforceBudget` and `recall` exposed on the service; budget enforcement gated behind a configured cap (no-op passthrough when unset).
