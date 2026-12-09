import { ChatGroq } from "@langchain/groq";
import { ChatGoogle } from "@langchain/google";
import { TavilySearch } from "@langchain/tavily";
import type { ModelPreference } from "../graph/state";

const GroqModel = new ChatGroq({
  model: "openai/gpt-oss-120b",
  temperature: 0,
});

const GeminiModel = new ChatGoogle(process.env.GEMINI_MODEL || "gemini-3.6-flash");

export const TavilyModel = new TavilySearch({
  maxResults: 5,
  topic: "general",
  // includeAnswer: false,
  // includeRawContent: false,
  includeImages: true,
  // includeImageDescriptions: false,
  // searchDepth: "basic",
  // timeRange: "day",
  // includeDomains: [],
  // excludeDomains: [],
});
export const getModel = async (agent: string, options?: { multimodal?: boolean; preference?: ModelPreference }) => {
  if (options?.multimodal) return GeminiModel;
  if (options?.preference === "detailed") return GeminiModel;
  switch (agent) {
    case "chat":
      return GroqModel;
    case "search":
      return TavilyModel;
    default:
      return GroqModel;
  }
};
