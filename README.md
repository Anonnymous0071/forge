<p align="center">
  <img src="https://img.shields.io/badge/forge-AI%20Terminal%20CLI-7c3aed?style=flat-square&logo=terminal" alt="Forge" />
  <a href="https://www.npmjs.com/package/forge"><img src="https://img.shields.io/npm/v/forge?style=flat-square" alt="npm version" /></a>
  <a href="https://opensource.org/licenses/MIT"><img src="https://img.shields.io/badge/license-MIT-blue?style=flat-square" alt="MIT License" /></a>
  <img src="https://img.shields.io/badge/Bun-1.3.x-black?style=flat-square&logo=bun" alt="Bun" />
</p>

# Forge

**Forge** is a terminal-native AI coding CLI built by fusing the best ideas from modern terminal AI agents into one unified engine. It runs entirely in your terminal with a slash-command-first interface, supports **17+ LLM providers**, and ships with a set of novel subsystems you will not find in any competitor — including live session forking, cross-session semantic memory, hook hot-reload, a token cost ledger, speculative tool execution, agent swarms, and full multi-modal (vision / audio / embedding / image generation) support.

```
forge                    # interactive TUI (slash-command mode)
forge "fix the flaky test"   # one-shot prompt
```

---

## Table of Contents

- [Why Forge](#why-forge)
- [Features](#features)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [Slash Commands](#slash-commands)
- [Provider Support](#provider-support)
- [Multi-Modal LLM Support](#multi-modal-llm-support)
- [Novel Subsystems](#novel-subsystems)
- [Comparison with Competitors](#comparison-with-competitors)
- [Configuration](#configuration)
- [Architecture](#architecture)
- [Development](#development)
- [Security](#security)
- [License](#license)

---

## Why Forge

Most AI CLI tools pick one philosophy: single-model assistants, vendor-locked SDKs, or limited plugin surfaces. Forge does not. It is an **open engine** that treats the terminal as the product:

- **Slash-command-first** — no `forge run`, `forge model`, or `forge provider` shell verbs. Every operation is a `/slash` command inside the session.
- **Provider-agnostic** — one interface, 17+ providers (OpenAI, Anthropic, Google, Groq, Mistral, xAI, Azure, AWS Bedrock, Gemini, Alibaba Qwen, OpenRouter, GitHub Copilot, DeepInfra, Cerebras, Together, Perplexity, Cohere, and more).
- **Novel engineering** — subsystems like session DAG forking and a speculative tool executor that no other CLI ships.
- **Offline-first memory** — semantic memory, cost tracking, and session state live in local `bun:sqlite` databases. No cloud dependency.

---

## Features

| Area | Capability |
|------|-----------|
| **Session forking** | Fork any session into a branch of a DAG — explore alternate paths in parallel, then merge back into a synthesizer branch |
| **Semantic memory** | Cross-session recall over every message you have ever written; deterministic hash embeddings work offline, pluggable provider embeddings (OpenAI `text-embedding-3-*`, etc.) for higher fidelity |
| **Hook hot-reload** | Hooks re-load on file change — no restart, with full schema validation and Crush/Claude-compatible output formats |
| **Cost ledger** | Per-session and per-provider token accounting, budget caps with warn/block enforcement, reset support |
| **Speculative execution** | Read-only tools pre-execute speculatively; results are cached and served instantly when the model actually calls them |
| **Agent swarm** | Register specialized agents, run them with dependency ordering and parallelism, merge results into a synthesizer |
| **Lifecycle bridge** | One Effect service composing memory + ledger + speculation + hooks, wired directly into the session runtime |
| **Multi-modal** | Vision analysis, audio transcription, text embedding, and image generation as first-class registry tools |
| **Live theme engine** | Built-in themes plus custom `forge.json` theme files |
| **CLI/TUI parity** | Interactive TUI and one-shot mode share the exact same session engine |

---

## Installation

### Option 1 — Install script (Linux, macOS, Windows via WSL/MSYS)

```bash
curl -fsSL https://forge.ai/install | bash
```

The installer detects your OS, architecture, and AVX2 support, downloads the matching binary, and adds it to your `PATH` (add `--no-modify-path` to skip PATH changes).

Specify a version:

```bash
curl -fsSL https://forge.ai/install | bash -s -- --version 1.0.180
```

Install from a local build:

```bash
./install --binary ./forge-bin
```

### Option 2 — npm

```bash
npm install -g forge
# or
bun add -g forge
```

The `forge` binary is published to the `forge` npm package.

### Option 3 — Build from source

Requirements: [Bun](https://bun.sh) 1.3.x.

```bash
git clone https://github.com/Anonnymous0071/forge.git
cd forge
bun install
bun run --cwd packages/forge src/index.ts
```

---

## Quick Start

```bash
forge
```

Type `/` to see every command. A few first things to try:

```text
/provider                # list and switch providers
/model                   # list and switch models
"explain this repo"      # just type a prompt and press enter
/memory "what did we decide last week?"   # cross-session recall
/fork "try a different approach"          # branch the session
/cost                    # see your token spend
```

One-shot mode:

```bash
forge "add a --dry-run flag to the deploy script"
forge "why is the build failing?" --model gpt-5
```

---

## Slash Commands

The primary interface is slash commands. There are **no shell subcommands** — everything happens inside the session.

| Command | Purpose |
|---------|---------|
| `/model` / `/provider` | Switch the active model / provider |
| `/agents` | Switch agent |
| `/skills` | List and invoke skills |
| `/plugin` | Manage plugins |
| `/mcps` | Toggle MCP servers |
| `/themes` | Switch theme |
| `/hooks` | List active hooks and status |
| `/vector search <q>` | Semantic search over the indexed codebase |
| `/vector index` | Re-index the current project |
| `/recall <q>` | Cross-session semantic memory recall |
| `/cost` | Show token cost ledger + budget status |
| `/fork [label]` | Fork the session into a new DAG branch |
| `/swarm <task>` | Dispatch a task to the agent swarm |
| `/embed <text>` | Embed text to a vector (embedding model) |
| `/vision <path>` | Analyze an image with a vision model |
| `/transcribe <path>` | Transcribe audio to text |
| `/generate-image <prompt>` | Generate an image from a prompt |
| `/session save <name>` / `/session load <name>` | Persist / restore sessions |
| `/config show` / `/config set <k> <v>` | Inspect / update configuration |
| `/compact` / `/clear` | Context compaction / session clear |
| `/quit` | Exit gracefully |

---

## Provider Support

Forge auto-detects and wires **17+ providers** with zero manual SDK wiring:

OpenAI · Anthropic · Google Gemini · Google Vertex · Azure OpenAI · AWS Bedrock · Mistral · xAI (Grok) · Groq · DeepInfra · Cerebras · Together AI · Perplexity · Cohere · OpenRouter · Alibaba Qwen · GitHub Copilot · GitLab · Snowflake Cortex · Cloudflare AI Gateway · Venice AI · custom OpenAI-compatible endpoints

Credentials resolve through a single chain: tool/command argument → environment variable → `forge` auth store (`auth.json`) → `forge.json` provider options.

---

## Multi-Modal LLM Support

Forge treats every LLM type as first-class — text, coding, reasoning, multimodal, and embeddings:

| Module | Responsibility |
|--------|---------------|
| `capability-detector.ts` | Reads `Provider.Model.capabilities` (input/output modalities: text, audio, image, video, pdf) and known model registries to classify what a model can do |
| `multi-modal-builder.ts` | Assembles AI SDK content parts for images, audio, video, PDFs, and files — gated by detected capabilities, with size validation |
| `embedding-provider.ts` | OpenAI-compatible `/embeddings` client with automatic dimension resolution and timeout handling |
| `media-tools.ts` | Registry tools: `embed`, `vision`, `transcribe`, `generate-image` |

The session memory store accepts a pluggable `EmbeddingProvider` — when configured it uses real provider embeddings (e.g. OpenAI `text-embedding-3-small`, 1536-dim); when not, it falls back to a deterministic offline hash embedding (384-dim). Provider failure degrades gracefully to the fallback.

Enable the media tools with:

```bash
FORGE_EXPERIMENTAL_MEDIA_TOOLS=1 forge   # or FORGE_EXPERIMENTAL=1
```

---

## Novel Subsystems

### 1. Live Session Forking (`src/fork`)
Sessions form a **DAG**, not a linear log. Fork any point, explore alternative approaches in parallel branches, and merge branches into a synthesizer. Branded types (`ForkPointID`, `BranchID`) keep the graph type-safe.

### 2. Cross-Session Semantic Memory (`src/memory`)
Every message is embedded and stored in `bun:sqlite` with vector search. `SessionMemory` indexes by session, message, role, timestamp, and tags; `query()` returns ranked results across all sessions. Zero external vector DB dependencies.

### 3. Hook Hot-Reload (`src/hooks`)
Hooks are re-scanned and re-validated on file change (300ms debounce). Event names and regex matchers are validated against a schema before activation, and both Crush and Claude Code output formats are parsed.

### 4. Token Cost Ledger (`src/ledger`)
Session totals, per-provider breakdowns, cache read/write costs, and budget caps with `warn` / `block` enforcement. Feeds directly into `/cost`.

### 5. Speculative Tool Execution (`src/speculative`)
Read-only tools pre-execute asynchronously; their outputs are cached (TTL-bounded) and served instantly when the model calls them. Destructive tools are rejected by a safety classification. This is the same pattern that shaves seconds off real recovery drills.

### 6. Agent Swarm (`src/swarm`)
Register specialized agents with dependencies; tasks run in dependency order with parallelism, then merge into a synthesizer branch. Circular dependencies are detected and rejected.

### 7. Lifecycle Integration (`src/integration`)
`SessionLifecycleService` — an Effect service composing memory + ledger + speculation + hooks, wired into the session processor (`processor.ts`) and tool executor (`tools.ts`). Every step commit, token usage, and cache hit is recorded.

---

## Comparison with Competitors

| Capability | **Forge** | OpenCode | Crush | Claude Code | Qwen CLI | Cursor | GitHub Copilot CLI | Aider | Gemini CLI | Windsurf | Cline |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Terminal-native CLI | ✅ | ✅ | ✅ | ✅ | ✅ | ⚠️ IDE | ✅ | ✅ | ✅ | ⚠️ IDE | ⚠️ IDE |
| Slash-command-first UX | ✅ | ⚠️ partial | ❌ | ⚠️ partial | ⚠️ partial | ❌ | ❌ | ❌ | ⚠️ partial | ❌ | ❌ |
| Provider-agnostic (multi-provider) | ✅ 17+ | ✅ | ✅ | ❌ vendor | ❌ vendor | ❌ vendor | ❌ vendor | ✅ | ❌ vendor | ❌ vendor | ✅ |
| Live session forking (DAG) | ✅ **unique** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Cross-session semantic memory | ✅ **unique** | ❌ | ❌ | ⚠️ limited (Claude projects) | ❌ | ⚠️ limited | ❌ | ❌ | ⚠️ limited | ⚠️ limited | ⚠️ limited |
| Token cost ledger + budget caps | ✅ **unique** | ❌ | ❌ | ⚠️ rough usage | ❌ | ⚠️ usage UI | ⚠️ rough | ⚠️ rough | ❌ | ⚠️ usage UI | ⚠️ usage UI |
| Speculative tool execution | ✅ **unique** | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Agent swarm / multi-agent DAG | ✅ **unique** | ⚠️ subagents | ❌ | ⚠️ subagents | ⚠️ subagents | ⚠️ agents | ❌ | ❌ | ⚠️ subagents | ⚠️ agents | ⚠️ tasks |
| Hook system with hot-reload | ✅ **unique** | ✅ | ✅ | ✅ | ❌ | ⚠️ rules | ❌ | ❌ | ❌ | ⚠️ rules | ⚠️ rules |
| Multi-modal (vision/audio/embed/image-gen) | ✅ first-class | ⚠️ attachments | ⚠️ attachments | ✅ | ⚠️ partial | ✅ | ⚠️ partial | ❌ | ⚠️ partial | ✅ | ✅ |
| MCP server support | ✅ | ✅ | ✅ | ✅ | ⚠️ partial | ✅ | ❌ | ❌ | ⚠️ partial | ✅ | ✅ |
| Offline-first local state (bun:sqlite) | ✅ | ⚠️ partial | ⚠️ partial | ❌ cloud | ⚠️ partial | ❌ cloud | ⚠️ partial | ✅ | ⚠️ partial | ❌ cloud | ❌ cloud |
| Live theme engine | ✅ | ✅ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Open source (MIT) | ✅ | ✅ | ⚠️ | ⚠️ | ⚠️ | ❌ | ⚠️ | ✅ | ❌ | ❌ | ✅ |

**What makes Forge different in one line:** every competitor optimizes one surface (chat, IDE, or vendor). Forge optimizes the **recovery loop** — the ability to fork reality, remember everything, watch every token, predict tool results, and orchestrate many agents — all inside a terminal.

---

## Configuration

Configuration lives in `forge.json` (or `forge.jsonc` / `config.json`) under the platform config directory (e.g. `~/.config/forge/forge.json` on Linux).

```jsonc
{
  "provider": {
    "openai": {
      "options": { "apiKey": "sk-..." },
      "models": {
        "gpt-4o": {
          "modalities": { "input": ["text", "image"], "output": ["text"] },
          "cost": { "input": 2.5, "output": 10 },
          "limit": { "context": 128000, "output": 4096 }
        }
      }
    }
  }
}
```

Key environment variables:

```bash
export FORGE_EXPERIMENTAL=1                 # enable experimental features
export FORGE_EXPERIMENTAL_MEDIA_TOOLS=1     # enable media tools
export FORGE_MEDIA_API_KEY=sk-...           # default key for media tools
export FORGE_CLIENT=cli                     # force CLI client mode
```

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  TUI (Solid.js + @opentui/solid)  /  One-shot CLI            │
│  /slash commands · status bar · themes · dialogs            │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│  Session Runtime                                             │
│  processor.ts · tools.ts · runner.ts (hook watch)            │
│  SessionLifecycleService (memory · ledger · speculative)     │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│  LLM Layer (packages/llm) — Effect-based client             │
│  protocols: anthropic-messages · openai-chat · gemini ·     │
│  bedrock-converse · openai-compatible                       │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│  Provider Layer — wire auto-detect (17+ providers)          │
│  @ai-sdk/* · custom loaders · capability detection          │
└───────────────┬─────────────────────────────────────────────┘
                │
┌───────────────▼─────────────────────────────────────────────┐
│  Local State (bun:sqlite)                                    │
│  vector store (memory) · cost ledger · session DAG · auth   │
└─────────────────────────────────────────────────────────────┘
```

Design specifications: see [`CLI-DESIGN.md`](CLI-DESIGN.md) and [`ARCHITECTURE.md`](ARCHITECTURE.md).

---

## Development

```bash
bun install
bun run dev                      # run the CLI from source
bun test packages/forge/src      # run the full test suite
bun run lint                     # oxlint
```

The test suite covers every novel subsystem: 16 test files across forking, memory, hooks, ledger, speculation, swarm, lifecycle bridge/service, capability detection, multi-modal builder, embedding provider, and media operations.

---

## Security

- **No secrets in the repo.** API keys resolve from args, environment variables, the local auth store, or `forge.json` (which is git-ignored via `/forge.json`).
- Secrets are stored with `0600` permissions in the platform data directory.
- The speculative executor only pre-executes tools classified as `read-only`; destructive tools are rejected before speculation.
- The hook layer validates event names and matcher regexes before loading.

---

## License

[MIT](LICENSE).

---

<p align="center">
  <sub>Built for the terminal. Recovery-validated, production-ready.</sub>
</p>