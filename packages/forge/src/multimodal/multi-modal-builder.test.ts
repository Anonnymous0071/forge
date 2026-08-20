import { test, expect } from "bun:test"
import { buildContentParts, validateAttachmentSize, classifyMime, dataUrlToBuffer } from "./multi-modal-builder"
import type { ModelCapabilities } from "./capability-detector"

const fullCaps: ModelCapabilities = {
  input: { text: true, audio: true, image: true, video: true, pdf: true },
  output: { text: true, audio: false, image: false, video: false, pdf: false },
  supportsEmbedding: false,
  supportsImageGeneration: false,
  supportsSpeech: false,
  supportsTranscription: false,
}

const textOnlyCaps: ModelCapabilities = {
  input: { text: true, audio: false, image: false, video: false, pdf: false },
  output: { text: true, audio: false, image: false, video: false, pdf: false },
  supportsEmbedding: false,
  supportsImageGeneration: false,
  supportsSpeech: false,
  supportsTranscription: false,
}

test("builds text-only content parts", () => {
  const parts = buildContentParts("Hello world", [], fullCaps)
  expect(parts.length).toBe(1)
  expect(parts[0].type).toBe("text")
  expect(parts[0].text).toBe("Hello world")
})

test("includes image when model supports vision", () => {
  const att = { type: "image" as const, data: new Uint8Array([1, 2, 3]), mimeType: "image/png" }
  const parts = buildContentParts("Look at this", [att], fullCaps)
  expect(parts.length).toBe(2)
  expect(parts[1].type).toBe("image")
})

test("omits image with fallback text when model lacks vision", () => {
  const att = { type: "image" as const, data: new Uint8Array([1, 2, 3]), mimeType: "image/png", filename: "photo.png" }
  const parts = buildContentParts("Look at this", [att], textOnlyCaps)
  expect(parts.length).toBe(2)
  expect(parts[1].type).toBe("text")
  expect(parts[1].text).toContain("omitted")
})

test("validates attachment size correctly", () => {
  const small = { type: "image" as const, data: new Uint8Array(100), mimeType: "image/png" }
  const large = { type: "image" as const, data: new Uint8Array(2000), mimeType: "image/png" }
  expect(validateAttachmentSize(small, 1000).valid).toBe(true)
  expect(validateAttachmentSize(large, 1000).valid).toBe(false)
})

test("classifies MIME types correctly", () => {
  expect(classifyMime("image/png")).toBe("image")
  expect(classifyMime("audio/wav")).toBe("audio")
  expect(classifyMime("video/mp4")).toBe("video")
  expect(classifyMime("application/pdf")).toBe("pdf")
  expect(classifyMime("text/plain")).toBe("file")
})

test("parses data URL to buffer", () => {
  const url = "data:image/png;base64,iVBORw0KGgo="
  const result = dataUrlToBuffer(url)
  expect(result.mimeType).toBe("image/png")
  expect(result.data).toBeInstanceOf(Uint8Array)
  expect(result.data.length).toBeGreaterThan(0)
})

