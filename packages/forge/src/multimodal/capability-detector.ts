import type { Provider } from "@/provider/provider"

export type ModalityType = "text" | "audio" | "image" | "video" | "pdf" | "embedding" | "image_generation" | "speech" | "transcription"

export interface ModelCapabilities {
  input: Record<string, boolean>
  output: Record<string, boolean>
  supportsEmbedding: boolean
  supportsImageGeneration: boolean
  supportsSpeech: boolean
  supportsTranscription: boolean
  embeddingDimensions?: number
  maxImageSize?: number
  supportedImageFormats?: string[]
}

const KNOWN_EMBEDDING_MODELS: Record<string, { dimensions: number; provider: string }> = {
  "text-embedding-3-small": { dimensions: 1536, provider: "openai" },
  "text-embedding-3-large": { dimensions: 3072, provider: "openai" },
  "text-embedding-ada-002": { dimensions: 1536, provider: "openai" },
  "mistral-embed": { dimensions: 1024, provider: "mistral" },
  "gemini-embedding-exp-03-07": { dimensions: 3072, provider: "google" },
  "embed-v4.0": { dimensions: 1024, provider: "cohere" },
  "step-embedding": { dimensions: 1024, provider: "stepfun" },
  "voyage-3-lite": { dimensions: 512, provider: "anthropic" },
}

const KNOWN_IMAGE_MODELS: Record<string, { provider: string; formats: string[] }> = {
  "dall-e-3": { provider: "openai", formats: ["png", "jpeg"] },
  "gpt-image-1": { provider: "openai", formats: ["png", "jpeg", "webp"] },
  "imagen-3": { provider: "google", formats: ["png", "jpeg"] },
  "flux-pro": { provider: "black-forest-labs", formats: ["png", "jpeg"] },
  "stable-diffusion-xl": { provider: "stability", formats: ["png", "jpeg", "webp"] },
}

const KNOWN_SPEECH_MODELS = new Set([
  "tts-1", "tts-1-hd", "gpt-4o-mini-tts",
])

const KNOWN_TRANSCRIPTION_MODELS = new Set([
  "whisper-1", "gpt-4o-transcribe", "gpt-4o-mini-transcribe",
])

export function detectCapabilities(model: Provider.Model): ModelCapabilities {
  const caps = model.capabilities
  const modelId = model.id.toLowerCase()
  const providerId = model.providerID.toLowerCase()

  const input: Record<string, boolean> = {
    text: caps.input.text ?? true,
    audio: caps.input.audio ?? false,
    image: caps.input.image ?? false,
    video: caps.input.video ?? false,
    pdf: caps.input.pdf ?? false,
  }

  const output: Record<string, boolean> = {
    text: caps.output.text ?? true,
    audio: caps.output.audio ?? false,
    image: caps.output.image ?? false,
    video: caps.output.video ?? false,
    pdf: caps.output.pdf ?? false,
  }

  let supportsEmbedding = false
  let embeddingDimensions: number | undefined
  const exactEmbed = Object.entries(KNOWN_EMBEDDING_MODELS).find(([key]) => modelId.includes(key))
  if (exactEmbed) {
    supportsEmbedding = true
    embeddingDimensions = exactEmbed[1].dimensions
  } else if (modelId.includes("embed")) {
    supportsEmbedding = true
    embeddingDimensions = Object.values(KNOWN_EMBEDDING_MODELS)[0]?.dimensions
  }

  let supportsImageGeneration = false
  let supportedImageFormats: string[] = []
  const exactImage = Object.entries(KNOWN_IMAGE_MODELS).find(([key]) => modelId.includes(key))
  if (exactImage) {
    supportsImageGeneration = true
    supportedImageFormats = exactImage[1].formats
  } else if (modelId.includes("image") || modelId.includes("flux") || modelId.includes("dall-e")) {
    supportsImageGeneration = true
    supportedImageFormats = ["png", "jpeg"]
  }
  if (!supportsImageGeneration && output.image) {
    supportsImageGeneration = true
    supportedImageFormats = ["png", "jpeg"]
  }

  const supportsSpeech = KNOWN_SPEECH_MODELS.has(modelId) ||
    (providerId === "openai" && modelId.includes("tts")) ||
    output.audio === true

  const supportsTranscription = KNOWN_TRANSCRIPTION_MODELS.has(modelId) ||
    (providerId === "openai" && modelId.includes("transcribe")) ||
    (providerId === "openai" && modelId.includes("whisper"))

  let maxImageSize: number | undefined
  if (input.image) {
    maxImageSize = 20 * 1024 * 1024
  }

  return {
    input,
    output,
    supportsEmbedding,
    supportsImageGeneration,
    supportsSpeech,
    supportsTranscription,
    embeddingDimensions,
    maxImageSize,
    supportedImageFormats,
  }
}

export function findBestEmbeddingModel(models: Provider.Model[]): Provider.Model | null {
  let best: Provider.Model | null = null
  let bestDims = 0
  for (const m of models) {
    const caps = detectCapabilities(m)
    if (caps.supportsEmbedding && (caps.embeddingDimensions ?? 0) > bestDims) {
      best = m
      bestDims = caps.embeddingDimensions ?? 0
    }
  }
  return best
}

export function findBestImageModel(models: Provider.Model[]): Provider.Model | null {
  for (const m of models) {
    const caps = detectCapabilities(m)
    if (caps.supportsImageGeneration) return m
  }
  return null
}

export function getMimeTypeForExtension(ext: string): string {
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    pdf: "application/pdf",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    ogg: "audio/ogg",
    flac: "audio/flac",
    mp4: "video/mp4",
    webm: "video/webm",
    txt: "text/plain",
    json: "application/json",
    ts: "text/typescript",
    js: "text/javascript",
    py: "text/x-python",
  }
  return map[ext.toLowerCase()] ?? "application/octet-stream"
}

export function isSupportedAttachmentMime(mime: string): boolean {
  return (
    mime.startsWith("image/") ||
    mime.startsWith("audio/") ||
    mime.startsWith("video/") ||
    mime === "application/pdf" ||
    mime.startsWith("text/")
  )
}

