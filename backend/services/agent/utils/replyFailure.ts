type Stage = "history" | "generation" | "saving";

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

export function replyFailure(error: unknown, stage: Stage, timedOut = false) {
  const outer = record(error);
  const cause = record(outer.cause);
  const response = record(outer.response ?? cause.response);
  const responseData = record(response.data);
  const providerData = record(outer.data ?? cause.data ?? responseData);
  const providerError = record(providerData.error);
  const body = record(outer.error ?? cause.error ?? (Object.keys(providerError).length ? providerError : providerData));
  const upstreamCode = body.status ?? body.code ?? body.type ?? providerData.status ?? outer.code ?? cause.code;
  const message = [body.message, providerData.message, outer.message, cause.message, body.status]
    .filter((item) => typeof item === "string").join(" ");
  const statusPrefix = /^(402|413|429|503|504)\b/.exec(message.trim());
  const rawStatus = [outer.status, outer.statusCode, response.status, cause.status, cause.statusCode, body.code, providerData.code]
    .find((value) => typeof value === "number" || (typeof value === "string" && /^\d{3}$/.test(value)));
  const upstreamStatus = rawStatus !== undefined
    ? Number(rawStatus)
    : statusPrefix ? Number(statusPrefix[1]) : undefined;
  const diagnostic = {
    upstreamStatus: typeof upstreamStatus === "number" ? upstreamStatus : undefined,
    upstreamCode: typeof upstreamCode === "string" && /^[a-z0-9_-]{1,64}$/i.test(upstreamCode) ? upstreamCode : undefined,
  };
  const failure = (status: number, code: string, message: string, retryable = true, retryAfterSeconds?: number) => ({
    status, code, message, retryable, retryAfterSeconds, ...diagnostic,
  });

  if (upstreamCode === "image_generation_configuration" || upstreamCode === "image_storage_configuration") {
    return failure(503, upstreamCode, "Image generation is not configured for this app yet. Contact the app administrator.", false);
  }
  if (upstreamCode === "image_generation_quota") {
    return failure(402, "image_generation_quota", "Image generation credits or quota have been exhausted. Try again later or contact the app administrator.", false);
  }
  if (upstreamCode === "image_storage_unavailable") {
    return failure(503, "image_storage_unavailable", "The image was generated but could not be saved. Please try again.");
  }
  if (upstreamCode === "image_generation_empty") {
    return failure(502, "image_generation_empty", "No image was returned for that prompt. Try describing the scene in more detail.", false);
  }
  if (upstreamCode === "image_generation_unavailable") {
    return failure(503, "image_generation_unavailable", "The image generation service is temporarily unavailable. Please try again shortly.");
  }
  if (upstreamCode === "local_model_missing") {
    return failure(503, "local_model_missing", "The selected local model is not installed. Pull it in Ollama and try again.", false);
  }
  if (upstreamCode === "local_model_unavailable") {
    return failure(503, "local_model_unavailable", "The local model could not be reached. Start Ollama and try again.");
  }
  if (upstreamCode === "local_model_empty") {
    return failure(502, "local_model_empty", "The local model returned an empty reply. Please try again.");
  }

  if (upstreamCode === "web_search_unavailable" || /web search is currently unavailable/i.test(message)) {
    return failure(503, "web_search_unavailable", "Web search is currently unavailable. Try again or turn off Search web to continue without live sources.");
  }

  if (timedOut || upstreamStatus === 504 || upstreamStatus === 408 ||
      upstreamCode === "ETIMEDOUT" || upstreamCode === "ECONNABORTED") {
    const localProvider = ["ollama", "mock"].includes((process.env.AI_PROVIDER || "cloud").trim().toLowerCase());
    return failure(504, "reply_timeout", localProvider
      ? "The local model took too long to reply. Your message is still here; try a shorter prompt or start a new chat."
      : "The request timed out. Your message is still here.");
  }
  if (stage === "generation") {
    if (/fetch failed|network error|ECONNREFUSED|ENOTFOUND|EAI_AGAIN/i.test(message)) {
      return failure(503, "ai_provider_unreachable", "The selected AI model could not be reached. Switch models or try again in a moment.");
    }
    if (upstreamStatus === 402 || ["insufficient_quota", "insufficient_credits", "billing_hard_limit_reached", "budget_exceeded", "RESOURCE_EXHAUSTED"].includes(String(upstreamCode)) ||
        /insufficient (?:credits?|quota)|(?:credit|spend(?:ing)?|billing) limit|out of credits?|credit balance (?:is )?(?:too low|exhausted)|quota (?:is )?exhausted|payment required/i.test(message)) {
      return failure(402, "ai_quota_exhausted", "The AI provider’s credits, quota, or spending limit has been reached. Contact the app administrator to restore access.", false);
    }
    if (
      upstreamStatus === 413 ||
      ["context_length_exceeded", "max_context_length_exceeded", "prompt_too_long", "input_too_long"].includes(String(upstreamCode)) ||
      /maximum context length|context (?:length|window|limit).{0,60}(?:exceed|too long)|(?:prompt|input|conversation) (?:is )?too (?:long|large)|too many input tokens|request too large for model/i.test(message)
    ) {
      return failure(413, "ai_input_too_long", "The AI can’t fit this message and the recent chat history into one request. Shorten the message or start a new chat.", false);
    }
    if (upstreamStatus === 429 || upstreamCode === "rate_limit_exceeded") {
      const headers = outer.headers ?? response.headers ?? cause.headers;
      const value = headers instanceof Headers ? headers.get("retry-after") : record(headers)["retry-after"];
      const seconds = typeof value === "string" && !/^\d+(\.\d+)?$/.test(value.trim())
        ? (Date.parse(value) - Date.now()) / 1000
        : Number(value);
      const wait = Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) : 15;
      return failure(429, "ai_rate_limit", "The AI service has reached its request limit. Your message is saved as a draft.", true, wait);
    }
    if (upstreamStatus === 401 || upstreamStatus === 403 || upstreamStatus === 404) {
      return failure(503, "ai_configuration", "The AI model is unavailable for this app. Contact the app administrator.", false);
    }
    return failure(502, "ai_unavailable", "The AI service couldn’t generate a reply. Please try again.");
  }
  if (upstreamStatus === 401) return failure(401, "session_expired", "Your session expired. Sign in again.");
  if (upstreamStatus === 404) return failure(404, "chat_not_found", "This conversation could not be found. Open another chat or start a new one.", false);
  if (upstreamStatus === 409) return failure(409, "request_conflict", "This request ID belongs to a different message. Edit the message before sending.", false);
  if (stage === "saving") return failure(502, "reply_save_failed", "The reply couldn’t be confirmed as saved. Retry will reuse the same request ID.");
  return failure(502, "history_unavailable", "Couldn’t load this conversation’s history. Please try again.");
}
