import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { RunnableLambda, type RunnableConfig } from "@langchain/core/runnables";
import { elapsedMs, trace, traceError } from "../utils/trace";

type LocalModelOptions = {
  vision?: boolean;
};

type OllamaMessage = {
  role: "system" | "user" | "assistant";
  content: string;
  images?: string[];
};

// Ollama running locally can spend most of its time pre-filling a large
// prompt. Keep the default small enough for interactive replies; users can
// raise it with OLLAMA_CONTEXT_CHARS when their machine has more headroom.
const DEFAULT_CONTEXT_CHARS = 8_000;

const localModels = new Map<string, ReturnType<typeof RunnableLambda.from>>();

function provider() {
  return (process.env.AI_PROVIDER || "cloud").trim().toLowerCase();
}

function textContent(content: unknown) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content ?? "");
  return content.flatMap((part) => {
    if (typeof part === "string") return [part];
    if (part && typeof part === "object" && typeof (part as Record<string, unknown>).text === "string") {
      return [(part as Record<string, string>).text];
    }
    return [];
  }).join("\n");
}

function roleForMessage(message: BaseMessage) {
  if (message.type === "system") return "system" as const;
  if (message.type === "ai") return "assistant" as const;
  return "user" as const;
}

async function imageAsBase64(url: string, signal?: AbortSignal) {
  if (url.startsWith("data:")) return url.split(",", 2)[1] || "";
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Could not load an attached image (${response.status}).`);
  return Buffer.from(await response.arrayBuffer()).toString("base64");
}

async function ollamaMessages(input: unknown, signal?: AbortSignal): Promise<OllamaMessage[]> {
  const messages = Array.isArray(input) ? input : [input];
  return Promise.all(messages.map(async (value) => {
    const message = value as BaseMessage;
    const rawContent = message && typeof message === "object" && "content" in message
      ? (message as BaseMessage).content
      : value;
    const images = Array.isArray(rawContent)
      ? await Promise.all(rawContent.flatMap((part) => {
          if (!part || typeof part !== "object") return [];
          const image = (part as Record<string, unknown>).image_url;
          const url = typeof image === "string" ? image : image && typeof image === "object" && typeof (image as Record<string, unknown>).url === "string"
            ? (image as Record<string, string>).url : "";
          return url ? [imageAsBase64(url, signal)] : [];
        }))
      : [];
    return {
      role: message && typeof message === "object" && "type" in message ? roleForMessage(message) : "user",
      content: textContent(rawContent),
      ...(images.length ? { images } : {}),
    };
  }));
}

function boundedMessages(messages: OllamaMessage[]) {
  const limit = Math.max(4_000, Number(process.env.OLLAMA_CONTEXT_CHARS || DEFAULT_CONTEXT_CHARS));
  const system = messages.filter((message) => message.role === "system");
  const conversation = messages.filter((message) => message.role !== "system");
  let remaining = Math.max(1_000, limit - system.reduce((total, message) => total + message.content.length, 0));
  const kept: OllamaMessage[] = [];

  for (const message of conversation.reverse()) {
    if (!remaining) break;
    // Preserve the beginning of the newest message (the actual question),
    // while retaining the tail of older turns where the latest answer lives.
    const content = kept.length === 0
      ? message.content.slice(0, remaining)
      : message.content.slice(-remaining);
    kept.unshift({ ...message, content });
    remaining -= content.length;
  }

  return [...system, ...kept];
}

function mockResponse(input: unknown) {
  const text = textContent(input).replace(/\s+/g, " ").trim();
  if (/select the single|chosen agent name|intent-classification router/i.test(text)) return "chat";
  const prompt = text.slice(-180);
  return `Mock local response for testing. I received: ${prompt}`;
}

async function invokeLocal(input: unknown, config: RunnableConfig, vision: boolean) {
  const started = performance.now();
  const currentProvider = provider();
  if (currentProvider === "mock") {
    const response = new AIMessage(mockResponse(input));
    trace("model.complete", { provider: "mock", durationMs: elapsedMs(started), responseChars: String(response.content).length });
    return response;
  }

  const baseUrl = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
  const model = vision && process.env.OLLAMA_VISION_MODEL
    ? process.env.OLLAMA_VISION_MODEL
    : (process.env.OLLAMA_MODEL || "qwen3:8b");
  trace("model.start", { provider: "ollama", model, vision });
  if (config.signal) {
    config.signal.addEventListener("abort", () => {
      trace("model.abort", {
        provider: "ollama",
        model,
        reason: config.signal?.reason instanceof Error ? config.signal.reason.message : String(config.signal?.reason ?? "unknown"),
      });
    }, { once: true });
  }
  let response: Response;
  try {
    const messages = boundedMessages(await ollamaMessages(input, config.signal));
    trace("model.request", {
      provider: "ollama",
      model,
      messageCount: messages.length,
      promptChars: messages.reduce((total, message) => total + message.content.length, 0),
    });
    response = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages,
        think: false,
        stream: false,
        options: {
          temperature: 0.2,
          num_predict: Number(process.env.OLLAMA_NUM_PREDICT || 256),
        },
      }),
      signal: config.signal,
    });
  } catch (error) {
    if (config.signal?.aborted) throw error;
    const failure = new Error("The local Ollama model could not be reached. Start Ollama and try again.");
    Object.assign(failure, { code: "local_model_unavailable", status: 503, cause: error });
    traceError("model.error", failure, { provider: "ollama", model, durationMs: elapsedMs(started) });
    throw failure;
  }
  const payload = await response.json().catch(() => null) as Record<string, any> | null;
  if (!response.ok) {
    const failure = new Error(typeof payload?.error === "string" ? payload.error : `Ollama request failed (${response.status}).`);
    Object.assign(failure, { code: response.status === 404 ? "local_model_missing" : "local_model_unavailable", status: response.status });
    traceError("model.error", failure, { provider: "ollama", model, status: response.status, durationMs: elapsedMs(started) });
    throw failure;
  }
  const content = typeof payload?.message?.content === "string"
    ? payload.message.content.replace(/<think>[\s\S]*?<\/think>\s*/gi, "").trim()
    : payload?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    const failure = new Error("The local model returned an empty reply.");
    Object.assign(failure, { code: "local_model_empty", status: 502 });
    traceError("model.error", failure, { provider: "ollama", model, durationMs: elapsedMs(started) });
    throw failure;
  }
  trace("model.complete", { provider: "ollama", model, vision, durationMs: elapsedMs(started), responseChars: content.length });
  return new AIMessage(content);
}

export function getLocalModel(options: LocalModelOptions = {}) {
  const key = `${provider()}:${options.vision ? "vision" : "text"}`;
  const existing = localModels.get(key);
  if (existing) return existing;
  const model = RunnableLambda.from((input: unknown, config: RunnableConfig) => invokeLocal(input, config, Boolean(options.vision)));
  localModels.set(key, model);
  return model;
}
