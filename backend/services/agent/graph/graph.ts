import { END, START, StateGraph } from "@langchain/langgraph";

import { agentState } from "./state";
import { router } from "./router";

import { chatAgent } from "../agents/chat";
import { searchAgent } from "../agents/search";
import { codingAgent } from "../agents/coding";

const workflow = new StateGraph(agentState)
  .addNode("router", router)
  .addNode("chat", chatAgent)
  .addNode("search", searchAgent)
  .addNode("coding", codingAgent);

workflow.addEdge(START, "router");

workflow.addConditionalEdges(
  "router",
  (state) => {
    switch (state.agent) {
      case "chat":
        return "chat";

      case "search":
        return "search";

      case "coding":
        return "coding";

      default:
        return "chat";
    }
  },
  ["chat", "search", "coding"],
);

workflow.addEdge("search", "chat");

workflow.addEdge("chat", END);
workflow.addEdge("coding", END);

export const graph = workflow.compile();
