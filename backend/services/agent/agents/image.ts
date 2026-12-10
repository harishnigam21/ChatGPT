import type { RunnableConfig } from "@langchain/core/runnables";
import { AgentState } from "../graph/state";
import { generateAndStoreImage } from "../utils/imageGeneration";
import { elapsedMs, trace, traceError } from "../utils/trace";

export const imageAgent = async (
  state: AgentState,
  config?: RunnableConfig,
): Promise<Partial<AgentState>> => {
  const started = performance.now();
  const provider = (process.env.IMAGE_GENERATION_PROVIDER || "").trim().toLowerCase() || "google";
  trace("agent.start", {
    requestId: state.requestId,
    agent: "image",
    provider,
    model: provider === "mock" ? "mock-svg" : (process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image"),
  });
  try {
    const imageUrl = await generateAndStoreImage({
      prompt: state.prompt,
      userId: state.userId,
      chatId: state.chatId,
      requestId: state.requestId,
      signal: config?.signal,
    });
    const durationMs = elapsedMs(started);
    trace("agent.complete", {
      requestId: state.requestId,
      agent: "image",
      provider,
      model: provider === "mock" ? "mock-svg" : (process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image"),
      durationMs,
      imageCount: 1,
    });
    return {
      ...state,
      aiResponse: "Here is the image I generated from your prompt.",
      images: [imageUrl],
      modelUsage: { provider, model: provider === "mock" ? "mock-svg" : (process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image"), durationMs },
    };
  } catch (error) {
    traceError("agent.error", error, {
      requestId: state.requestId,
      agent: "image",
      provider,
      model: provider === "mock" ? "mock-svg" : (process.env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image"),
      durationMs: elapsedMs(started),
    });
    throw error;
  }
};
