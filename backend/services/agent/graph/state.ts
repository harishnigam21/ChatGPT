import { Annotation } from "@langchain/langgraph";
import type { HistoryMessage } from "../config/memory";

export const agentState = Annotation.Root({
  prompt: Annotation<string>(),
  history: Annotation<HistoryMessage[]>(),
  memorySummary: Annotation<string>(),
  aiResponse: Annotation<string>(),
  agent: Annotation<"chat" | "search" | "coding">(),
  searchResults: Annotation<any[]>(),
  images: Annotation<string[]>(),
});

export type AgentState = typeof agentState.State;
