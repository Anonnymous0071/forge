import type { ModelCapabilities } from "./capability-detector"

export interface MediaAttachment {
  type: "image" | "audio" | "video" | "pdf" | "file"
  data: string | Uint8Array
  mimeType: string
  filename?: string
}

export interface ContentPart {
  type: "text" | "image" | "audio" | "file"
  text?: string
  image?: string | Uint8Array
  audio?: string | Uint8Array
  data?: string | Uint8Array
  mimeType?: string
  filename?: string
}

export interface BuiltMessage {
  role: "user" | "assistant" | "system"
  content: ContentPart[]
}

const IMAGE_MIMES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"])
const AUDIO_MIMES = new Set(["audio/mpeg", "audio/wav", "audio/ogg", "audio/flac", "audio/mp3"])
const VIDEO_MIMES = new Set(["video/mp4", "video/webm"])

export function buildContentParts(
  text: string,
  attachments: MediaAttachment[],
  capabilities: ModelCapabilities,
): ContentPart[] {
  const parts: ContentPart[] = []

  if (text) {
    parts.push({ type: "text", text })
  }

  for (const att of attachments) {
    if (att.type === "image" && IMAGE_MIMES.has(att.mimeType)) {
      if (capabilities.input.image) {
        parts.push({ type: "image", image: att.data, mimeType: att.mimeType })
      } else {
        parts.push({ type: "text", text: `[Image attachment omitted: model does not support vision (${att.filename ?? att.mimeType})]` })
      }
    } else if (att.type === "audio" && AUDIO_MIMES.has(att.mimeType)) {
      if (capabilities.input.audio) {
        parts.push({ type: "audio", audio: att.data, mimeType: att.mimeType })
      } else {
        parts.push({ type: "text", text: `[Audio attachment omitted: model does not support audio input (${att.filename ?? att.mimeType})]` })
      }
    } else if (att.type === "video" && VIDEO_MIMES.has(att.mimeType)) {
      if (capabilities.input.video) {
        parts.push({ type: "file", data: att.data, mimeType: att.mimeType, filename: att.filename })
      } else {
        parts.push({ type: "text", text: `[Video attachment omitted: model does not support video input (${att.filename ?? att.mimeType})]` })
      }
    } else if (att.type === "pdf" && att.mimeType === "application/pdf") {
      if (capabilities.input.pdf) {
        parts.push({ type: "file", data: att.data, mimeType: att.mimeType, filename: att.filename })
      } else {
        parts.push({ type: "text", text: `[PDF attachment omitted: model does not support PDF input (${att.filename ?? "document.pdf"})]` })
      }
    } else if (att.type === "file") {
      parts.push({ type: "file", data: att.data, mimeType: att.mimeType, filename: att.filename })
    }
  }

  return parts
}

export function validateAttachmentSize(
  attachment: MediaAttachment,
  maxSizeBytes: number,
): { valid: boolean; error?: string } {
  const size = typeof attachment.data === "string"
    ? Math.ceil(attachment.data.length * 0.75)
    : attachment.data.byteLength

  if (size > maxSizeBytes) {
    return {
      valid: false,
      error: `Attachment ${attachment.filename ?? "unnamed"} exceeds max size (${size} > ${maxSizeBytes} bytes)`,
    }
  }
  return { valid: true }
}

export function classifyMime(mimeType: string): MediaAttachment["type"] {
  if (IMAGE_MIMES.has(mimeType)) return "image"
  if (AUDIO_MIMES.has(mimeType)) return "audio"
  if (VIDEO_MIMES.has(mimeType)) return "video"
  if (mimeType === "application/pdf") return "pdf"
  return "file"
}

export function dataUrlToBuffer(dataUrl: string): { data: Uint8Array; mimeType: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/)
  if (!match) throw new Error("Invalid data URL format")
  const mimeType = match[1]!
  const binary = atob(match[2]!)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return { data: bytes, mimeType }
}

