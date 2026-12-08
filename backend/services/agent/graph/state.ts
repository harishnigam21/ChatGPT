import { Annotation } from "@langchain/langgraph";
import type { HistoryMessage } from "../config/memory";

export const agentState = Annotation.Root({
  prompt: Annotation<string>(),
  history: Annotation<HistoryMessage[]>(),
  aiResponse: Annotation<string>(),
  agent: Annotation<"chat" | "search" | "coding" | "image" | "pdf" | "ppt">(),
  searchResults: Annotation<any[]>(),
  images: Annotation<string[]>(),
});

export type AgentState = typeof agentState.State;
