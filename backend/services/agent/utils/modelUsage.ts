export type ModelUsage = {
  provider: string;
  model: string;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
};

function tokenCount(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? Math.round(value)
    : undefined;
}

function firstTokenCount(...values: unknown[]) {
  for (const value of values) {
    const count = tokenCount(value);
    if (count !== undefined) return count;
  }
  return undefined;
}

/** Normalizes token metadata across Groq and Google LangChain responses. */
export function readTokenUsage(response: unknown) {
  if (!response || typeof response !== "object") return {};
  const message = response as Record<string, any>;
  const usage = message.usage_metadata ?? message.usageMetadata ?? {};
  const responseMetadata = message.response_metadata ?? message.responseMetadata ?? {};
  const tokenUsage = responseMetadata.tokenUsage ?? responseMetadata.usageMetadata ?? {};
  const inputTokens = firstTokenCount(
    usage.input_tokens,
    usage.inputTokens,
    tokenUsage.promptTokens,
    tokenUsage.prompt_tokens,
    responseMetadata.promptTokenCount,
  );
  const outputTokens = firstTokenCount(
    usage.output_tokens,
    usage.outputTokens,
    tokenUsage.completionTokens,
    tokenUsage.completion_tokens,
    responseMetadata.candidatesTokenCount,
  );
  const totalTokens = firstTokenCount(
    usage.total_tokens,
    usage.totalTokens,
    tokenUsage.totalTokens,
    tokenUsage.total_tokens,
    responseMetadata.totalTokenCount,
  );
  return {
    ...(inputTokens !== undefined ? { inputTokens } : {}),
    ...(outputTokens !== undefined ? { outputTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}
