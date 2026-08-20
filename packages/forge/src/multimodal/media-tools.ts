import { Effect, Schema } from "effect"
import * as Tool from "@/tool/tool"
import { Auth } from "@/auth"
import { Env } from "@/env"
import { Config } from "@/config/config"
import { embedText, visionAnalyze, transcribeAudio, generateImageTo, mimeFromPath } from "./media-ops"
import { FSUtil } from "@forge-ai/core/fs-util"
import DESCRIPTION_EMBED from "./embed.txt"
import DESCRIPTION_VISION from "./vision.txt"
import DESCRIPTION_TRANSCRIBE from "./transcribe.txt"
import DESCRIPTION_IMAGE from "./generate-image.txt"

function providerOptions(config: Config.Info, providerID: string) {
  return config.provider?.[providerID]?.options ?? {}
}

function resolveApiKey(
  argKey: string | undefined,
  envKey: string | undefined,
  authInfo: Auth.Info | undefined,
  cfgKey: unknown,
): string | undefined {
  if (argKey) return argKey
  if (envKey) return envKey
  if (authInfo?.type === "api") return authInfo.key
  if (authInfo?.type === "oauth") return authInfo.access
  return typeof cfgKey === "string" && cfgKey ? cfgKey : undefined
}

export const EmbedTool = Tool.define(
  "embed",
  Effect.gen(function* () {
    const auth = yield* Auth.Service
    const env = yield* Env.Service
    const config = yield* Config.Service

    return {
      description: DESCRIPTION_EMBED,
      parameters: Schema.Struct({
        text: Schema.String.annotate({ description: "The text to embed into a vector" }),
        provider: Schema.optional(Schema.String).annotate({
          description: "Provider ID to use for embeddings (default: openai)",
        }),
        model: Schema.optional(Schema.String).annotate({
          description: "Embedding model ID (default: text-embedding-3-small)",
        }),
        apiKey: Schema.optional(Schema.String).annotate({
          description: "API key override (falls back to env FORGE_MEDIA_API_KEY or provider auth)",
        }),
        baseURL: Schema.optional(Schema.String).annotate({
          description: "Base URL override for the embedding endpoint",
        }),
      }),
      execute: (params: { text: string; provider?: string; model?: string; apiKey?: string; baseURL?: string }) =>
        Effect.gen(function* () {
          const providerID = params.provider ?? "openai"
          const authInfo = yield* auth.get(providerID)
          const cfgOpts = providerOptions(yield* config.get(), providerID)
          const apiKey = resolveApiKey(
            params.apiKey,
            yield* env.get("FORGE_MEDIA_API_KEY"),
            authInfo,
            cfgOpts.apiKey,
          )
          if (!apiKey) {
            return { error: `No API key for embeddings provider "${providerID}"` }
          }
          const baseURL = params.baseURL ?? (typeof cfgOpts.baseURL === "string" ? cfgOpts.baseURL : undefined)
          const model = params.model ?? "text-embedding-3-small"
          try {
            const result = yield* Effect.promise(() =>
              embedText(params.text, { apiKey, baseURL, model }),
            )
            return result
          } catch (err) {
            return { error: err instanceof Error ? err.message : String(err) }
          }
        }),
    }
  }),
)

export const VisionTool = Tool.define(
  "vision",
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const auth = yield* Auth.Service
    const env = yield* Env.Service
    const config = yield* Config.Service

    return {
      description: DESCRIPTION_VISION,
      parameters: Schema.Struct({
        image: Schema.String.annotate({ description: "Path to the image file to analyze" }),
        prompt: Schema.optional(Schema.String).annotate({
          description: "Analysis prompt (default: describe the image in detail)",
        }),
        provider: Schema.optional(Schema.String).annotate({
          description: "Vision provider ID (default: openai)",
        }),
        model: Schema.optional(Schema.String).annotate({
          description: "Vision model ID (default: gpt-4o)",
        }),
        apiKey: Schema.optional(Schema.String).annotate({
          description: "API key override (falls back to env FORGE_MEDIA_API_KEY or provider auth)",
        }),
        baseURL: Schema.optional(Schema.String).annotate({
          description: "Base URL override",
        }),
      }),
      execute: (params: {
        image: string
        prompt?: string
        provider?: string
        model?: string
        apiKey?: string
        baseURL?: string
      }) =>
        Effect.gen(function* () {
          const providerID = params.provider ?? "openai"
          const authInfo = yield* auth.get(providerID)
          const cfgOpts = providerOptions(yield* config.get(), providerID)
          const apiKey = resolveApiKey(
            params.apiKey,
            yield* env.get("FORGE_MEDIA_API_KEY"),
            authInfo,
            cfgOpts.apiKey,
          )
          if (!apiKey) {
            return { error: `No API key for vision provider "${providerID}"` }
          }
          const baseURL = params.baseURL ?? (typeof cfgOpts.baseURL === "string" ? cfgOpts.baseURL : undefined)
          const model = params.model ?? "gpt-4o"
          const exists = yield* fs.exists(params.image)
          if (!exists) return { error: `Image not found: ${params.image}` }
          try {
            const result = yield* Effect.promise(() =>
              visionAnalyze(params.image, params.prompt ?? "Describe this image in detail.", {
                apiKey,
                baseURL,
                model,
              }),
            )
            return result
          } catch (err) {
            return { error: err instanceof Error ? err.message : String(err) }
          }
        }),
    }
  }),
)

export const TranscribeTool = Tool.define(
  "transcribe",
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const auth = yield* Auth.Service
    const env = yield* Env.Service
    const config = yield* Config.Service

    return {
      description: DESCRIPTION_TRANSCRIBE,
      parameters: Schema.Struct({
        audio: Schema.String.annotate({ description: "Path to the audio file to transcribe" }),
        provider: Schema.optional(Schema.String).annotate({
          description: "Provider ID (default: openai)",
        }),
        model: Schema.optional(Schema.String).annotate({
          description: "Transcription model (default: whisper-1)",
        }),
        apiKey: Schema.optional(Schema.String).annotate({
          description: "API key override (falls back to env FORGE_MEDIA_API_KEY or provider auth)",
        }),
        baseURL: Schema.optional(Schema.String).annotate({
          description: "Base URL override",
        }),
      }),
      execute: (params: {
        audio: string
        provider?: string
        model?: string
        apiKey?: string
        baseURL?: string
      }) =>
        Effect.gen(function* () {
          const providerID = params.provider ?? "openai"
          const authInfo = yield* auth.get(providerID)
          const cfgOpts = providerOptions(yield* config.get(), providerID)
          const apiKey = resolveApiKey(
            params.apiKey,
            yield* env.get("FORGE_MEDIA_API_KEY"),
            authInfo,
            cfgOpts.apiKey,
          )
          if (!apiKey) {
            return { error: `No API key for transcription provider "${providerID}"` }
          }
          const baseURL = params.baseURL ?? (typeof cfgOpts.baseURL === "string" ? cfgOpts.baseURL : undefined)
          const model = params.model ?? "whisper-1"
          const exists = yield* fs.exists(params.audio)
          if (!exists) return { error: `Audio not found: ${params.audio}` }
          try {
            const result = yield* Effect.promise(() =>
              transcribeAudio(params.audio, { apiKey, baseURL, model }),
            )
            return result
          } catch (err) {
            return { error: err instanceof Error ? err.message : String(err) }
          }
        }),
    }
  }),
)

export const GenerateImageTool = Tool.define(
  "generate-image",
  Effect.gen(function* () {
    const fs = yield* FSUtil.Service
    const auth = yield* Auth.Service
    const env = yield* Env.Service
    const config = yield* Config.Service

    return {
      description: DESCRIPTION_IMAGE,
      parameters: Schema.Struct({
        prompt: Schema.String.annotate({ description: "The image generation prompt" }),
        output: Schema.optional(Schema.String).annotate({
          description: "Output file path (default: media_<timestamp>.<ext> in cwd)",
        }),
        provider: Schema.optional(Schema.String).annotate({
          description: "Provider ID (default: openai)",
        }),
        model: Schema.optional(Schema.String).annotate({
          description: "Image model (default: dall-e-3)",
        }),
        apiKey: Schema.optional(Schema.String).annotate({
          description: "API key override (falls back to env FORGE_MEDIA_API_KEY or provider auth)",
        }),
        baseURL: Schema.optional(Schema.String).annotate({
          description: "Base URL override",
        }),
      }),
      execute: (params: {
        prompt: string
        output?: string
        provider?: string
        model?: string
        apiKey?: string
        baseURL?: string
      }) =>
        Effect.gen(function* () {
          const providerID = params.provider ?? "openai"
          const authInfo = yield* auth.get(providerID)
          const cfgOpts = providerOptions(yield* config.get(), providerID)
          const apiKey = resolveApiKey(
            params.apiKey,
            yield* env.get("FORGE_MEDIA_API_KEY"),
            authInfo,
            cfgOpts.apiKey,
          )
          if (!apiKey) {
            return { error: `No API key for image provider "${providerID}"` }
          }
          const baseURL = params.baseURL ?? (typeof cfgOpts.baseURL === "string" ? cfgOpts.baseURL : undefined)
          const model = params.model ?? "dall-e-3"
          try {
            const result = yield* Effect.promise(() =>
              generateImageTo(params.prompt, { apiKey, baseURL, model }, params.output),
            )
            const mime = mimeFromPath(result.path)
            return {
              path: result.path,
              mimeType: result.mimeType,
              bytes: result.bytes,
              attachments: [
                {
                  type: "image",
                  filename: result.path.split("/").pop(),
                  mime,
                  data: result.path,
                },
              ],
            }
          } catch (err) {
            return { error: err instanceof Error ? err.message : String(err) }
          }
        }),
    }
  }),
)

export const mediaTools = {
  embed: EmbedTool,
  vision: VisionTool,
  transcribe: TranscribeTool,
  "generate-image": GenerateImageTool,
}