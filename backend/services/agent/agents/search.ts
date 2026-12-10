import type { RunnableConfig } from "@langchain/core/runnables";
import { getTavilyModel } from "../config/llmModels";
import { AgentState, type SearchSource } from "../graph/state";
import { elapsedMs, trace, traceError } from "../utils/trace";

function normalizeSources(results: unknown): SearchSource[] {
  if (!Array.isArray(results)) return [];
  return results.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const result = item as Record<string, unknown>;
    const url = typeof result.url === "string" ? result.url.trim() : "";
    if (!/^https?:\/\//i.test(url) || url.length > 2048) return [];
    const title = typeof result.title === "string" && result.title.trim() ? result.title.trim() : url;
    const snippet = typeof result.content === "string" ? result.content.trim().slice(0, 500) : undefined;
    const publishedDate = typeof result.published_date === "string" ? result.published_date.trim().slice(0, 80) : undefined;
    return [{ title: title.slice(0, 200), url, ...(snippet && { snippet }), ...(publishedDate && { publishedDate }) }];
  }).slice(0, 8);
}

export const searchAgent = async (
  state: AgentState,
  config?: RunnableConfig,
): Promise<Partial<AgentState>> => {
  const started = performance.now();
  trace("agent.start", {
    requestId: state.requestId,
    agent: "search",
    provider: (process.env.AI_PROVIDER || "cloud").trim().toLowerCase(),
  });
  if (["ollama", "mock"].includes((process.env.AI_PROVIDER || "cloud").trim().toLowerCase())) {
    trace("agent.complete", { requestId: state.requestId, agent: "search", durationMs: elapsedMs(started), resultCount: 0, disabled: true });
    trace("handoff", { requestId: state.requestId, from: "search", to: "chat", reason: "local-provider-search-disabled" });
    return { ...state, searchResults: [], sources: [], images: [] };
  }
  try {
    const results = await getTavilyModel().invoke({
      query: state.prompt,
    }, config);
    if (results && typeof results === "object" && "error" in results && typeof results.error === "string") {
      throw new Error(results.error);
    }
    const normalized = {
      ...state,
      searchResults: results.results,
      sources: normalizeSources(results.results),
      images: Array.isArray(results.images) ? results.images.filter((image: unknown): image is string => typeof image === "string").slice(0, 8) : [],
    };
    trace("agent.complete", { requestId: state.requestId, agent: "search", durationMs: elapsedMs(started), resultCount: normalized.searchResults?.length ?? 0, sourceCount: normalized.sources.length });
    trace("handoff", { requestId: state.requestId, from: "search", to: "chat", reason: "search-results-ready" });
    return normalized;
  } catch (error) {
    traceError("agent.error", error, { requestId: state.requestId, agent: "search", durationMs: elapsedMs(started) });
    if (state.mode === "search") {
      const failure = new Error("Web search is currently unavailable. Please try again in a moment.");
      Object.assign(failure, { code: "web_search_unavailable", cause: error });
      throw failure;
    }
    return { ...state, searchResults: [], sources: [], images: [] };
  }
};
