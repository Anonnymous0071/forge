export interface ModelLimits {
  context: number
  input: number
  output: number
}

const KNOWN_LIMITS: Record<string, ModelLimits> = {
  "claude-opus-5": { context: 200_000, input: 200_000, output: 32_768 },
  "claude-opus-4-8": { context: 200_000, input: 200_000, output: 32_768 },
  "claude-sonnet-4": { context: 200_000, input: 200_000, output: 16_384 },
  "gpt-5.6-luna": { context: 128_000, input: 128_000, output: 16_384 },
  "gpt-5.6-sol": { context: 128_000, input: 128_000, output: 16_384 },
  "deepseek-v4-flash": { context: 128_000, input: 128_000, output: 8_192 },
  "deepseek-v4-flash-0731": { context: 128_000, input: 128_000, output: 8_192 },
  "kimi-k2.6": { context: 128_000, input: 128_000, output: 8_192 },
  "minimax-m2.7": { context: 128_000, input: 128_000, output: 8_192 },
  "laguna-s-2.1": { context: 128_000, input: 128_000, output: 8_192 },
  "mercury-2": { context: 128_000, input: 128_000, output: 8_192 },
  "mercury-edit-2": { context: 128_000, input: 128_000, output: 8_192 },
  "nemotron-3-ultra-free": { context: 128_000, input: 128_000, output: 8_192 },
  "hy3-free": { context: 128_000, input: 128_000, output: 8_192 },
}

const DEFAULT_LIMITS: ModelLimits = { context: 128_000, input: 128_000, output: 8_192 }

function fuzzyMatch(modelId: string): ModelLimits | undefined {
  const lower = modelId.toLowerCase()
  for (const [key, limits] of Object.entries(KNOWN_LIMITS)) {
    if (lower.includes(key) || key.includes(lower)) return limits
  }
  return undefined
}

export function resolveModelLimits(
  providerReported: Partial<ModelLimits> | undefined,
  modelId: string,
): ModelLimits {
  const known = fuzzyMatch(modelId)
  const base = known ?? DEFAULT_LIMITS

  const context = providerReported?.context && providerReported.context > 0
    ? providerReported.context
    : base.context

  const output = providerReported?.output && providerReported.output > 0
    ? providerReported.output
    : base.output

  const input = providerReported?.input && providerReported.input > 0
    ? providerReported.input
    : Math.max(0, context - output)

  return { context, input, output }
}