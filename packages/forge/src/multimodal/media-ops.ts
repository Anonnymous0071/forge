import { OpenAICompatibleEmbeddingProvider } from "./embedding-provider"
import { createOpenAI } from "@ai-sdk/openai"
import { generateText, generateImage, experimental_transcribe as transcribe } from "ai"
import fs from "fs/promises"
import path from "path"

export interface MediaConfig {
  apiKey: string
  baseURL?: string
  model: string
}

export interface EmbedResult {
  id: string
  dimensions: number
  vector: number[]
  hash: string
}

export interface VisionResult {
  text: string
  model: string
}

export interface TranscriptionResult {
  text: string
  model: string
}

export interface GenerateImageResult {
  path: string
  mimeType: string
  bytes: number
}

export async function embedText(text: string, cfg: MediaConfig): Promise<EmbedResult> {
  const provider = new OpenAICompatibleEmbeddingProvider({
    providerID: "media",
    modelID: cfg.model,
    apiKey: cfg.apiKey,
    baseURL: cfg.baseURL,
  })
  const vector = await provider.embed(text)
  const hash = Array.from(vector.slice(0, 8))
    .map((v) => (v < 0 ? 0 : 1))
    .join("")
  return {
    id: provider.id,
    dimensions: provider.dimensions,
    vector: Array.from(vector),
    hash,
  }
}

export async function visionAnalyze(
  imagePath: string,
  prompt: string,
  cfg: MediaConfig,
): Promise<VisionResult> {
  const data = await fs.readFile(imagePath)
  const openai = createOpenAI({
    apiKey: cfg.apiKey,
    ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
  })
  const result = await generateText({
    model: openai.chat(cfg.model),
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: prompt },
          { type: "image", image: data },
        ],
      },
    ],
  })
  return { text: result.text, model: cfg.model }
}

export async function transcribeAudio(
  audioPath: string,
  cfg: MediaConfig,
): Promise<TranscriptionResult> {
  const data = await fs.readFile(audioPath)
  const openai = createOpenAI({
    apiKey: cfg.apiKey,
    ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
  })
  const result = await transcribe({
    model: openai.transcription(cfg.model),
    audio: data,
  })
  return { text: result.text, model: cfg.model }
}

export async function generateImageTo(
  prompt: string,
  cfg: MediaConfig,
  outputPath?: string,
): Promise<GenerateImageResult> {
  const openai = createOpenAI({
    apiKey: cfg.apiKey,
    ...(cfg.baseURL ? { baseURL: cfg.baseURL } : {}),
  })
  const result = await generateImage({
    model: openai.image(cfg.model),
    prompt,
  })
  const mimeType = result.image.mimeType ?? "image/png"
  const ext = mimeType.split("/")[1] ?? "png"
  const target = outputPath ?? `media_${Date.now()}.${ext}`
  await fs.mkdir(path.dirname(path.resolve(target)), { recursive: true })
  await fs.writeFile(target, Buffer.from(result.image.base64, "base64"))
  return { path: target, mimeType, bytes: result.image.base64.length }
}

export function mimeFromPath(filePath: string): string {
  const map: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
  }
  return map[path.extname(filePath).slice(1).toLowerCase()] ?? "application/octet-stream"
}