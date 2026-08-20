import { test, expect } from "bun:test"
import { detectCapabilities, findBestEmbeddingModel, getMimeTypeForExtension, isSupportedAttachmentMime } from "./capability-detector"
import type { Provider } from "@/provider/provider"

function makeModel(overrides: Partial<Provider.Model> & { id: string; providerID: string }): Provider.Model {
  return {
    api: { id: overrides.id, url: "", npm: "" },
    name: overrides.id,
    capabilities: {
      temperature: true,
      reasoning: false,
      attachment: false,
      toolcall: true,
      input: { text: true, audio: false, image: false, video: false, pdf: false },
      output: { text: true, audio: false, image: false, video: false, pdf: false },
      interleaved: false,
    },
    cost: { input: 0, output: 0, cache: { read: 0, write: 0 } },
    limit: { context: 128000, output: 4096 },
    status: "active",
    options: {},
    headers: {},
    release_date: "2025-01-01",
    ...overrides,
  } as Provider.Model
}

test("detects vision capability from input modalities", () => {
  const model = makeModel({
    id: "gpt-4o",
    providerID: "openai",
    capabilities: {
      temperature: true,
      reasoning: false,
      attachment: true,
      toolcall: true,
      input: { text: true, audio: false, image: true, video: false, pdf: true },
      output: { text: true, audio: false, image: false, video: false, pdf: false },
      interleaved: false,
    },
  })
  const caps = detectCapabilities(model)
  expect(caps.input.image).toBe(true)
  expect(caps.input.pdf).toBe(true)
  expect(caps.input.audio).toBe(false)
})

test("detects embedding model by name match", () => {
  const model = makeModel({ id: "text-embedding-3-small", providerID: "openai" })
  const caps = detectCapabilities(model)
  expect(caps.supportsEmbedding).toBe(true)
  expect(caps.embeddingDimensions).toBe(1536)
})

test("detects image generation model", () => {
  const model = makeModel({ id: "dall-e-3", providerID: "openai" })
  const caps = detectCapabilities(model)
  expect(caps.supportsImageGeneration).toBe(true)
  expect(caps.supportedImageFormats).toContain("png")
})

test("detects speech and transcription models", () => {
  const tts = makeModel({ id: "tts-1-hd", providerID: "openai" })
  const whisper = makeModel({ id: "whisper-1", providerID: "openai" })
  expect(detectCapabilities(tts).supportsSpeech).toBe(true)
  expect(detectCapabilities(whisper).supportsTranscription).toBe(true)
})

test("findBestEmbeddingModel picks highest dimensions", () => {
  const models: any[] = [
    { id: "text-embedding-3-small", providerID: "openai", capabilities: { input: { text: true, audio: false, image: false, video: false, pdf: false }, output: { text: true, audio: false, image: false, video: false, pdf: false } } },
    { id: "text-embedding-3-large", providerID: "openai", capabilities: { input: { text: true, audio: false, image: false, video: false, pdf: false }, output: { text: true, audio: false, image: false, video: false, pdf: false } } },
    { id: "gpt-4o", providerID: "openai", capabilities: { input: { text: true, audio: false, image: true, video: false, pdf: false }, output: { text: true, audio: false, image: false, video: false, pdf: false } } },
  ]
  const best = findBestEmbeddingModel(models as any)
  expect(best?.id).toBe("text-embedding-3-large")
})

test("getMimeTypeForExtension returns correct types", () => {
  expect(getMimeTypeForExtension("png")).toBe("image/png")
  expect(getMimeTypeForExtension("pdf")).toBe("application/pdf")
  expect(getMimeTypeForExtension("mp3")).toBe("audio/mpeg")
  expect(getMimeTypeForExtension("xyz")).toBe("application/octet-stream")
})

test("isSupportedAttachmentMime filters correctly", () => {
  expect(isSupportedAttachmentMime("image/png")).toBe(true)
  expect(isSupportedAttachmentMime("audio/wav")).toBe(true)
  expect(isSupportedAttachmentMime("application/pdf")).toBe(true)
  expect(isSupportedAttachmentMime("application/zip")).toBe(false)
})

