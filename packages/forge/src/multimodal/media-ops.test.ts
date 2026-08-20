import { test, expect, afterEach } from "bun:test"
import { embedText, visionAnalyze, transcribeAudio, generateImageTo, mimeFromPath } from "./media-ops"

const originalFetch = globalThis.fetch
const TMP = "/tmp/forge-media-ops-test"

afterEach(() => {
  globalThis.fetch = originalFetch
})

test("mimeFromPath maps extensions", () => {
  expect(mimeFromPath("a.png")).toBe("image/png")
  expect(mimeFromPath("b.jpeg")).toBe("image/jpeg")
  expect(mimeFromPath("c.unknown")).toBe("application/octet-stream")
})

test("embedText posts to /embeddings and returns vector", async () => {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String((init as RequestInit).body)) as { model: string }
    expect(String(url)).toContain("/embeddings")
    expect(body.model).toBe("text-embedding-3-small")
    return new Response(JSON.stringify({ data: [{ embedding: [0.1, 0.2, 0.3] }] }), { status: 200 })
  }) as typeof fetch

  const result = await embedText("hello", {
    apiKey: "sk-test",
    model: "text-embedding-3-small",
  })
  expect(result.dimensions).toBe(1536)
  expect(result.vector.length).toBe(3)
  expect(result.hash).toBe("111")
})

test("visionAnalyze sends image data URL and returns text", async () => {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String((init as RequestInit).body)) as {
      model: string
      messages: Array<{ content: Array<{ type: string; image?: string; text?: string }> }>
    }
    expect(body.model).toBe("gpt-4o")
    const content = body.messages[0]!.content as Array<Record<string, unknown>>
    const img = content.find((p) => p["type"] === "image_url") as
      | { image_url?: { url?: string } }
      | undefined
    expect(img?.image_url?.url?.startsWith("data:image/png;base64,")).toBe(true)
    expect(content.some((p) => p["type"] === "text" && p["text"] === "What is this?")).toBe(true)
    return new Response(
      JSON.stringify({
        id: "chatcmpl-123",
        object: "chat.completion",
        created: 1700000000,
        model: "gpt-4o",
        choices: [
          {
            index: 0,
            message: { role: "assistant", content: "A red circle." },
            finish_reason: "stop",
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200 },
    )
  }) as typeof fetch

  const { mkdirSync, writeFileSync } = await import("fs")
  const { dirname } = await import("path")
  mkdirSync(TMP, { recursive: true })
  writeFileSync(`${TMP}/img.png`, Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]))

  const result = await visionAnalyze(`${TMP}/img.png`, "What is this?", {
    apiKey: "sk-test",
    model: "gpt-4o",
  })
  expect(result.text).toContain("red circle")
})

test("transcribeAudio returns transcription text", async () => {
  globalThis.fetch = (async () => {
    return new Response(JSON.stringify({ text: "Hello world" }), { status: 200 })
  }) as typeof fetch

  const { mkdirSync, writeFileSync } = await import("fs")
  mkdirSync(TMP, { recursive: true })
  writeFileSync(`${TMP}/audio.wav`, Buffer.from([0x52, 0x49, 0x46, 0x46, 1, 2, 3]))

  const result = await transcribeAudio(`${TMP}/audio.wav`, {
    apiKey: "sk-test",
    model: "whisper-1",
  })
  expect(result.text).toBe("Hello world")
})

test("generateImageTo writes file from b64 response", async () => {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String((init as RequestInit).body)) as { prompt: string }
    expect(body.prompt).toBe("a cat")
    expect(String(url)).toContain("/images/generations")
    return new Response(
      JSON.stringify({ data: [{ b64_json: "aGVsbG8=" }] }),
      { status: 200 },
    )
  }) as typeof fetch

  const { mkdirSync, readFileSync } = await import("fs")
  mkdirSync(TMP, { recursive: true })
  const out = `${TMP}/out.png`
  const result = await generateImageTo("a cat", { apiKey: "sk-test", model: "dall-e-3" }, out)
  expect(result.path).toBe(out)
  expect(readFileSync(out).toString("utf8")).toBe("hello")
})

