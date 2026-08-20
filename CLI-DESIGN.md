# Forge CLI — Terminal Design Specification

## Design Philosophy

Forge CLI is a **slash-mode-first terminal interface**. The only shell entry is `forge` (interactive TUI) or `forge "<prompt>"` (one-shot). There are no `forge run` / `forge model` / `forge provider` shell subcommands — every operation is reached through `/slash` commands inside the session. All core capabilities (model, provider, skill, plugin, agent, fork, swarm, cost, recall) are slash commands.

---

## Visual Identity

### Color System (ANSI 256 + truecolor fallback)
```
Primary:    #6C9EFF (forge blue)
Secondary:  #A78BFA (violet accent)
Success:    #34D399 (emerald)
Warning:    #FBBF24 (amber)
Error:      #F87171 (red)
Muted:      #6B7280 (gray-500)
Surface:    #111827 (gray-900)
Border:     #1F2937 (gray-800)
Text:       #F9FAFB (gray-50)
```

### Typography Hierarchy
- **Headers**: Bold + Primary color, UPPERCASE tracking
- **Labels**: Bold + Muted, right-aligned padding
- **Body**: Normal weight + Text color
- **Code**: Dim + monospace, syntax-highlighted via tree-sitter
- **Status indicators**: Unicode glyphs with semantic color

### Brand Mark
```
 ╔═╗╔═╗╦═╗╔═╗╔═╗
 ╠╣ ║ ║╠╦╝║ ╦║╣
 ╚  ╚═╝╩╚═╚═╝╚═╝
```
Rendered at startup in interactive mode only. Suppressed in `--quiet` / CI.

---

## Layout Architecture

### Interactive Mode (TUI)
```
+----------------------------------------------------------+
| ⚡ forge v0.1.0          agentrouter/claude-opus-5  ●   | <- Status Bar
+----------------------------------------------------------+
|                                                          |
|  Session Content Area                                    |
|  +----------------------------------------------------+  |
|  | User message                                       |  |
|  | Assistant response with syntax highlighting        |  |
|  | Tool call: bash("ls -la")                          |  |
|  | +- Output --------------------------------------+  |  |
|  | | total 48                                      |  |  |
|  | | drwxr-xr-x  5 trubs trubs 4096 Aug 20 12:00 .|  |  |
|  | +-----------------------------------------------+  |  |
|  +----------------------------------------------------+  |
|                                                          |
+----------------------------------------------------------+
| > _                                          [Tab: ctx]  | <- Prompt Line
+----------------------------------------------------------+
| tokens: 12.4k/200k | hooks: 3 active | vector: 847 docs | <- Info Bar
+----------------------------------------------------------+
```

### One-Shot Mode
```
⚡ forge "refactor src/config.ts to use Effect Schema"
---------------------------------------------
[assistant] Applied changes across 3 files...
✓ Complete (3.2s, 1.2k tokens)
```
No `forge run` / `forge model` shell verbs — all control is via `/slash` commands after launch.

---

## Component System

### Core Components (Solid.js + @opentui/solid)

| Component | Purpose | Key Props |
|-----------|---------|-----------|
| StatusBar | Top bar: version, model, connection status | model, connected, version |
| SessionView | Scrollable message history | messages, autoScroll |
| MessageBubble | Single user/assistant/tool message | role, content, timestamp |
| ToolCall | Collapsible tool execution block | name, input, output, status |
| PromptInput | Multi-line input with completion | onSubmit, placeholder, history |
| InfoBar | Bottom bar: token count, hooks, vector stats | tokens, hooks, vectorCount |
| Spinner | Animated loading indicator | label, style |
| Dialog | Modal confirmation/alert | title, message, actions |
| SelectList | Keyboard-navigable list picker | items, onSelect, filterable |
| DiffView | Side-by-side or inline diff renderer | old, new, mode |
| ProgressBar | Task progress indicator | current, total, label |
| SyntaxHighlight | Tree-sitter powered code blocks | code, language, theme |
| Markdown | GFM renderer with terminal styling | content, width |
| PermissionGate | Approval prompt for tool execution | tool, input, onAllow, onDeny |

### Layout Primitives

| Primitive | Description |
|-----------|-------------|
| Box | Flex container (horizontal/vertical) |
| Text | Styled text span with ANSI support |
| Border | Box-drawing border (single/double/rounded) |
| Spacer | Flexible whitespace filler |
| Divider | Horizontal rule with optional label |
| ScrollArea | Viewport-clipped scrollable region |

---

## Interaction Model

### Keybindings

| Key | Action | Context |
|-----|--------|---------|
| Enter | Submit message / Confirm dialog | Global |
| Shift+Enter | Newline in prompt | Prompt |
| Ctrl+C | Cancel current operation / Exit | Global |
| Ctrl+D | Exit (EOF) | Empty prompt |
| Tab | Cycle context panels | Global |
| Shift+Tab | Reverse cycle panels | Global |
| Up/Down | Navigate history / Select list | Prompt/List |
| Ctrl+R | Search session history | Global |
| Ctrl+L | Clear screen | Global |
| / | Command palette prefix | Prompt |
| Esc | Close dialog / Cancel | Dialog/Prompt |
| ? | Show keybinding help | Global |

### Slash Commands (primary interface — no `forge <verb>` shell subcommands)

| Command | Description |
|---------|-------------|
| /help | Show available commands and keybindings |
| /model [name] | Switch model mid-session (alias: /provider) |
| /provider [name] | Switch provider (alias of /model) |
| /skill [name] | Invoke or list skills (alias: /skills) |
| /plugin | Manage plugins (alias: /plugins) |
| /agents | Switch agent |
| /mcps | Toggle MCP servers |
| /themes | Switch theme |
| /compact | Force context compaction |
| /clear | Clear session messages |
| /hooks | List active hooks and their status |
| /vector search query | Semantic search over indexed codebase |
| /vector index | Re-index current project |
| /recall query | Cross-session semantic memory recall |
| /cost | Show token cost ledger + budget status |
| /fork [label] | Fork current session into a new branch (DAG) |
| /swarm task | Dispatch a task to the agent swarm |
| /embed text | Embed text to a vector (embedding model) |
| /vision path | Analyze an image with a vision model |
| /transcribe path | Transcribe audio to text |
| /generate-image prompt | Generate an image from a prompt |
| /session save name | Persist current session |
| /session load name | Restore saved session |
| /config show | Display current configuration |
| /config set key val | Update config value |
| /quit | Exit gracefully |

---

## Theme Engine

### Built-in Themes
- **forge-dark** (default): Dark surface, blue primary
- **forge-light**: Light surface, navy primary
- **monokai**: Classic dark, orange/green accents
- **dracula**: Purple surface, pink/cyan accents
- **gruvbox**: Warm brown, yellow/orange accents
- **nord**: Cool blue-gray, frost accents
- **catppuccin-mocha**: Pastel dark, mauve/lavender

### Custom Theme Format (forge.json)
```json
{
  "theme": {
    "colors": {
      "primary": "#6C9EFF",
      "surface": "#111827",
      "text": "#F9FAFB"
    },
    "borders": "rounded",
    "brand": true
  }
}
```

---

## Responsive Behavior

| Terminal Width | Layout Adaptation |
|---------------|-------------------|
| >=120 cols | Full layout: sidebar + content + info bar |
| 80-119 cols | Compact: no sidebar, inline info bar |
| 40-79 cols | Minimal: single column, abbreviated status |
| <40 cols | Emergency: plain text output, no decorations |

---

## Accessibility

- All colors have WCAG AA contrast ratios against their backgrounds
- Spinner animations have static fallback when NO_COLOR or CI env is set
- Screen reader mode: structured output without box-drawing characters
- Reduced motion: disable spinner/slide animations via FORGE_REDUCED_MOTION=1

---

## Performance Targets

| Metric | Target | Measurement |
|--------|--------|-------------|
| Cold start (one-shot) | <500ms | time forge --help |
| Cold start (interactive TUI) | <1.5s | First render complete |
| Message render latency | <16ms (60fps) | Per-frame budget |
| Scroll performance | No dropped frames at 10k lines | Virtual scrolling |
| Memory (idle) | <80MB RSS | After startup |
| Memory (active session) | <200MB RSS | 100 messages + tools |

---

## Implementation Priority

### Phase 1: Foundation
1. Theme engine + color system
2. Box, Text, Border primitives
3. StatusBar + InfoBar
4. PromptInput with history

### Phase 2: Session Rendering
5. MessageBubble + Markdown renderer
6. ToolCall collapsible blocks
7. SyntaxHighlight via tree-sitter
8. SessionView with virtual scroll

### Phase 3: Interaction
9. Slash command parser + router
10. Dialog + SelectList modals
11. PermissionGate approval flow
12. Keybinding registry + help overlay

### Phase 4: Polish
13. Theme presets + custom theme loader
14. Responsive layout breakpoints
15. Accessibility modes
16. Startup brand animation