export interface EmbeddingProvider {
  readonly id: string
  readonly dimensions: number
  embed(text: string): Promise<Float32Array>
}

export interface EmbeddingProviderConfig {
  readonly providerID: string
  readonly modelID: string
  readonly apiKey: string
  readonly baseURL?: string
  readonly dimensions?: number
  readonly headers?: Record<string, string>
  readonly timeoutMs?: number
}

export class EmbeddingProviderError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message)
    this.name = "EmbeddingProviderError"
  }
}

export class OpenAICompatibleEmbeddingProvider implements EmbeddingProvider {
  readonly id: string
  readonly dimensions: number
  private readonly config: EmbeddingProviderConfig

  constructor(config: EmbeddingProviderConfig) {
    this.config = config
    this.id = `${config.providerID}:${config.modelID}`
    this.dimensions = config.dimensions ?? resolveEmbeddingDimensions(config.modelID) ?? 384
  }

  async embed(text: string): Promise<Float32Array> {
    const baseURL = (this.config.baseURL ?? "https://api.openai.com/v1").replace(/\/+$/, "")
    const url = `${baseURL}/embeddings`
    const controller = new AbortController()
    const timeoutMs = this.config.timeoutMs ?? 30000
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
          ...this.config.headers,
        },
        body: JSON.stringify({
          model: this.config.modelID,
          input: text.slice(0, 8192),
        }),
        signal: controller.signal,
      })
      if (!res.ok) {
        throw new EmbeddingProviderError(
          `Embedding request failed: ${res.status} ${res.statusText} (${await res.text().catch(() => "")})`,
          res.status,
        )
      }
      const data = (await res.json()) as { data?: Array<{ embedding?: number[] }> }
      const vec = data.data?.[0]?.embedding
      if (!vec || vec.length === 0) {
        throw new EmbeddingProviderError("Embedding response missing data[0].embedding")
      }
      const arr = new Float32Array(vec.length)
      for (let i = 0; i < vec.length; i++) arr[i] = vec[i]!
      return normalize(arr)
    } catch (err) {
      if (err instanceof EmbeddingProviderError) throw err
      if (err instanceof Error && err.name === "AbortError") {
        throw new EmbeddingProviderError(`Embedding request timed out after ${timeoutMs}ms`)
      }
      throw err
    } finally {
      clearTimeout(timer)
    }
  }
}

export function createEmbeddingProvider(config: EmbeddingProviderConfig): EmbeddingProvider {
  return new OpenAICompatibleEmbeddingProvider(config)
}

function normalize(arr: Float32Array): Float32Array {
  let norm = 0
  for (let i = 0; i < arr.length; i++) norm += arr[i]! * arr[i]!
  const mag = Math.sqrt(norm) || 1
  for (let i = 0; i < arr.length; i++) arr[i] = arr[i]! / mag
  return arr
}

export function resolveEmbeddingDimensions(modelID: string): number | undefined {
  const map: Record<string, number> = {
    "text-embedding-3-small": 1536,
    "text-embedding-3-large": 3072,
    "text-embedding-ada-002": 1536,
    "mistral-embed": 1024,
    "gemini-embedding-exp-03-07": 3072,
    "embed-v4.0": 1024,
    "step-embedding": 1024,
    "voyage-3-lite": 512,
  }
  const id = modelID.toLowerCase()
  for (const [key, dims] of Object.entries(map)) {
    if (id.includes(key)) return dims
  }
  return undefined
}

