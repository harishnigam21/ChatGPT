import { Annotation } from "@langchain/langgraph";
import type { HistoryMessage } from "../config/memory";
import type { ModelUsage } from "../utils/modelUsage";

export type SearchSource = {
  title: string;
  url: string;
  snippet?: string;
  publishedDate?: string;
};
export type AgentMode = "auto" | "chat" | "search" | "coding" | "image";
export type ModelPreference = "fast" | "detailed";
export type AgentAttachment = {
  id: string;
  kind: "document" | "image";
  name: string;
  mimeType: string;
  pageCount?: number;
  text: string;
  imageUrl?: string;
};

export const agentState = Annotation.Root({
  prompt: Annotation<string>(),
  mode: Annotation<AgentMode>(),
  modelPreference: Annotation<ModelPreference>(),
  history: Annotation<HistoryMessage[]>(),
  memorySummary: Annotation<string>(),
  attachments: Annotation<AgentAttachment[]>(),
  aiResponse: Annotation<string>(),
  agent: Annotation<"chat" | "search" | "coding" | "image">(),
  userId: Annotation<string>(),
  chatId: Annotation<string>(),
  requestId: Annotation<string>(),
  modelUsage: Annotation<ModelUsage | undefined>(),
  searchResults: Annotation<any[]>(),
  sources: Annotation<SearchSource[]>(),
  images: Annotation<string[]>(),
});

export type AgentState = typeof agentState.State;
