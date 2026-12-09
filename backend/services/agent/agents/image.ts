import type { RunnableConfig } from "@langchain/core/runnables";
import { AgentState } from "../graph/state";
import { generateAndStoreImage } from "../utils/imageGeneration";

export const imageAgent = async (
  state: AgentState,
  config?: RunnableConfig,
): Promise<Partial<AgentState>> => {
  const imageUrl = await generateAndStoreImage({
    prompt: state.prompt,
    userId: state.userId,
    chatId: state.chatId,
    requestId: state.requestId,
    signal: config?.signal,
  });
  return {
    ...state,
    aiResponse: "Here is the image I generated from your prompt.",
    images: [imageUrl],
  };
};
