import { ChatGroq } from "@langchain/groq";
import { ChatGoogle } from "@langchain/google";
import { TavilySearch } from "@langchain/tavily";
import type { ModelPreference } from "../graph/state";

let groqModel: ChatGroq | undefined;
let geminiModel: ChatGoogle | undefined;
let tavilyModel: TavilySearch | undefined;

function getGroqModel() {
  if (!groqModel) {
    if (!process.env.GROQ_API_KEY)
      throw Object.assign(new Error("GROQ_API_KEY is not configured."), {
        code: "ai_configuration",
        status: 503,
      });
    groqModel = new ChatGroq({
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      temperature: 0,
    });
  }
  return groqModel;
}

function getGeminiModel() {
  if (!geminiModel) {
    if (!process.env.GOOGLE_API_KEY)
      throw Object.assign(new Error("GOOGLE_API_KEY is not configured."), {
        code: "ai_configuration",
        status: 503,
      });
    geminiModel = new ChatGoogle(
      process.env.GEMINI_MODEL || "gemini-3.6-flash",
    );
  }
  return geminiModel;
}

export function getTavilyModel() {
  if (!tavilyModel) {
    if (!process.env.TAVILY_API_KEY)
      throw Object.assign(new Error("TAVILY_API_KEY is not configured."), {
        code: "web_search_unavailable",
        status: 503,
      });
    tavilyModel = new TavilySearch({
      maxResults: 5,
      topic: "general",
      includeImages: true,
    });
  }
  return tavilyModel;
}

export function modelLabel(
  agent: string,
  options?: { multimodal?: boolean; preference?: ModelPreference },
) {
  if (agent === "search") return { provider: "tavily", model: "tavily-search" };
  if (options?.multimodal || options?.preference === "detailed") {
    return {
      provider: "google",
      model: process.env.GEMINI_MODEL || "gemini-3.6-flash",
    };
  }
  return {
    provider: "groq",
    model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
  };
}

export const getModel = async (
  agent: string,
  options?: { multimodal?: boolean; preference?: ModelPreference },
) => {
  if (options?.multimodal) return getGeminiModel();
  if (options?.preference === "detailed") return getGeminiModel();
  switch (agent) {
    case "chat":
      return getGroqModel();
    case "search":
      return getTavilyModel();
    default:
      return getGroqModel();
  }
};
