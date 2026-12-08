import type { RunnableConfig } from "@langchain/core/runnables";
import { TavilyModel } from "../config/llmModels";
import { AgentState } from "../graph/state";

export const searchAgent = async (
  state: AgentState,
  config?: RunnableConfig,
): Promise<Partial<AgentState>> => {
  try {
    const results = await TavilyModel.invoke({
      query: state.prompt,
    }, config);
    return { ...state, searchResults: results.results, images: results.images };
  } catch (error) {
    return { ...state, searchResults: [], images: [] };
  }
};
