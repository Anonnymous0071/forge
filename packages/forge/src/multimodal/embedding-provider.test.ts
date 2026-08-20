import { test, expect, afterEach } from "bun:test"
import { OpenAICompatibleEmbeddingProvider, EmbeddingProviderError, createEmbeddingProvider, resolveEmbeddingDimensions } from "./embedding-provider"

const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
})

test("resolveEmbeddingDimensions maps known models", () => {
  expect(resolveEmbeddingDimensions("text-embedding-3-small")).toBe(1536)
  expect(resolveEmbeddingDimensions("unknown-model")).toBeUndefined()
})

test("posts to /embeddings with correct body and headers", async () => {
  let captured: { url: string; init: RequestInit } | null = null
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    captured = { url: String(url), init: init ?? {} }
    return new Response(
      JSON.stringify({ data: [{ embedding: [0.1, 0.2, 0.3] }] }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    )
  }) as typeof fetch

  const provider = createEmbeddingProvider({
    providerID: "openai",
    modelID: "text-embedding-3-small",
    apiKey: "sk-test",
    baseURL: "https://example.com/v1",
  })

  const vec = await provider.embed("hello world")
  expect(captured?.url).toBe("https://example.com/v1/embeddings")
  const body = JSON.parse(String(captured?.init.body)) as { model: string; input: string }
  expect(body.model).toBe("text-embedding-3-small")
  expect(body.input).toBe("hello world")
  const headers = (captured?.init.headers ?? {}) as Record<string, string>
  expect(headers.Authorization).toBe("Bearer sk-test")
  expect(vec).toBeInstanceOf(Float32Array)
  expect(vec.length).toBe(3)
})

test("normalizes returned vector to unit length", async () => {
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ data: [{ embedding: [3, 4] }] }),
      { status: 200 },
    )) as typeof fetch

  const provider = new OpenAICompatibleEmbeddingProvider({
    providerID: "openai",
    modelID: "text-embedding-3-small",
    apiKey: "sk-test",
  })
  const vec = await provider.embed("x")
  expect(Math.sqrt(vec[0]! ** 2 + vec[1]! ** 2)).toBeCloseTo(1, 5)
})

test("throws EmbeddingProviderError on non-OK response", async () => {
  globalThis.fetch = (async () =>
    new Response("bad key", { status: 401 })) as typeof fetch

  const provider = new OpenAICompatibleEmbeddingProvider({
    providerID: "openai",
    modelID: "text-embedding-3-small",
    apiKey: "sk-bad",
  })
  await expect(provider.embed("x")).rejects.toBeInstanceOf(EmbeddingProviderError)
})

test("throws on missing embedding data", async () => {
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ data: [] }), { status: 200 })) as typeof fetch

  const provider = new OpenAICompatibleEmbeddingProvider({
    providerID: "openai",
    modelID: "text-embedding-3-small",
    apiKey: "sk-test",
  })
  await expect(provider.embed("x")).rejects.toBeInstanceOf(EmbeddingProviderError)
})

test("defaults dimensions to 384 for unknown models", () => {
  const provider = new OpenAICompatibleEmbeddingProvider({
    providerID: "openai",
    modelID: "custom-embedding",
    apiKey: "sk-test",
  })
  expect(provider.dimensions).toBe(384)
})

