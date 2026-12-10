import type { RunnableConfig } from "@langchain/core/runnables";
import { AgentState } from "../graph/state";
import { generateAndStoreImage } from "../utils/imageGeneration";
import { elapsedMs, trace, traceError } from "../utils/trace";

export const imageAgent = async (
  state: AgentState,
  config?: RunnableConfig,
): Promise<Partial<AgentState>> => {
  const started = performance.now();
  trace("agent.start", {
    requestId: state.requestId,
    agent: "image",
    provider: process.env.IMAGE_GENERATION_PROVIDER || ((process.env.AI_PROVIDER || "cloud").trim().toLowerCase() === "cloud" ? "google" : "mock"),
  });
  try {
    const imageUrl = await generateAndStoreImage({
      prompt: state.prompt,
      userId: state.userId,
      chatId: state.chatId,
      requestId: state.requestId,
      signal: config?.signal,
    });
    trace("agent.complete", { requestId: state.requestId, agent: "image", durationMs: elapsedMs(started), imageCount: 1 });
    return {
      ...state,
      aiResponse: "Here is the image I generated from your prompt.",
      images: [imageUrl],
    };
  } catch (error) {
    traceError("agent.error", error, { requestId: state.requestId, agent: "image", durationMs: elapsedMs(started) });
    throw error;
  }
};
