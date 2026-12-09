import type { RunnableConfig } from "@langchain/core/runnables";
import { getModel } from "../config/llmModels";
import { AgentState } from "./state";

export const router = async (
  state: AgentState,
  config?: RunnableConfig,
): Promise<Partial<AgentState>> => {
  if (state.mode && state.mode !== "auto") return { agent: state.mode };
  const model = await getModel("router");
  const prompt = `You are an intent-classification router for an AI assistant network. Your sole task is to analyze the user's input context and select the single most appropriate agent to handle the request.

Available Agents:
1. chat: General conversation, open-ended discussion, creative writing, advice, or general knowledge reasoning that does  ot require web search.
2. search: Queries requiring up-to-date, real-time, or time-sensitive information, recent news, or factual verification using web data.
3. coding: Writing, debugging, reviewing, refactoring, or explaining code, software development, data structures, algorithms, or technical syntax.

Rules & Constraints:
1. Output ONLY the single, exact string matching the chosen agent name (chat, search, or coding).
2. Do NOT include any preamble, explanations, punctuation, markdown code blocks, or additional characters.
3. If an input spans multiple capabilities, choose the primary deliverable requested.

Context Input:${state.prompt}`;

  const started = performance.now();
  const response = await (model as any).invoke(prompt, config);
  console.info("Agent routing", { durationMs: Math.round(performance.now() - started) });
  const route = String(response.content).trim().toLowerCase();
  return { agent: route === "coding" || route === "search" ? route : "chat" };
};
