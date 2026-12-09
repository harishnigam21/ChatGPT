import { Response } from "express";
import axios from "axios";
import { graph } from "../graph/graph";
import { AuthRequest } from "../types/AuthRequest";
import { getServerError } from "../utils/serverError";
import { getMemory } from "../config/memory";
import type { AgentState } from "../graph/state";

function visibleText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((part) =>
    part && part.type === "text" && typeof part.text === "string" ? [part.text] : [],
  ).join("");
}

export const Agent = async (req: AuthRequest, res: Response) => {
  const { chatId, requestId, prompt } = req.body ?? {};
  if (
    typeof chatId !== "string" ||
    !/^[0-9a-f]{24}$/i.test(chatId) ||
    typeof requestId !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > 32_000
  ) {
    return res.status(400).json({ message: "Invalid chat ID, request ID or prompt" });
  }

  const user = req.user;
  if (!user?._id || !user.actk) {
    return res.status(401).json({ message: "Authentication required" });
  }

  const secret = process.env.AGENT_CHAT_WRITE_SECRET;
  if (!secret) {
    return res.status(503).json({ message: "Agent message writes are unavailable" });
  }

  const id = chatId.toLowerCase();
  const disconnect = new AbortController();
  const deadline = AbortSignal.timeout(85_000);
  const signal = AbortSignal.any([disconnect.signal, deadline]);
  const onClose = () => { if (!res.writableEnded) disconnect.abort(); };
  res.once("close", onClose);
  const chat = axios.create({
    baseURL: `${process.env.CHAT_SERVER}/api/chat`,
    headers: { Authorization: `Bearer ${user.actk}` },
    timeout: 8000,
    maxRedirects: 0,
    signal,
  });

  try {
    // Check ownership on every request, including when Redis has the history.
    const { data: previous } = await chat.get(`/turn/${id}/${requestId}`);
    if (previous.data) {
      if (previous.data[0]?.content !== prompt) {
        return res.status(409).json({ message: "This request ID already belongs to another prompt" });
      }
      return res.json(previous);
    }
    const history = await getMemory(user._id, id, previous.historyVersion, async () => {
      const { data } = await chat.get(`/${id}`);
      return data.data.messages;
    });
    const generationStarted = performance.now();
    let result: Partial<AgentState> = {};
    const streamReply = req.get("Accept") === "application/x-ndjson";
    if (streamReply) {
      res.set({
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      res.write(JSON.stringify({ phase: "thinking" }) + "\n");
      const chunks = await graph.stream({ prompt, history }, { signal, streamMode: ["messages", "values"] });
      let firstDelta = true;
      for await (const [mode, value] of chunks) {
        if (mode === "values") {
          result = value;
        } else {
          const [message, metadata] = value;
          if (metadata.langgraph_node !== "chat" && metadata.langgraph_node !== "coding") continue;
          const delta = visibleText(message.content);
          if (!delta) continue;
          if (firstDelta) {
            console.info("Agent first response token", { durationMs: Math.round(performance.now() - generationStarted) });
            firstDelta = false;
          }
          res.write(JSON.stringify({ delta }) + "\n");
        }
      }
    } else {
      result = await graph.invoke({ prompt, history }, { signal });
    }
    signal.throwIfAborted();
    if (streamReply) res.write(JSON.stringify({ phase: "saving" }) + "\n");
    console.info("Agent generation", { durationMs: Math.round(performance.now() - generationStarted) });

    const { data: turn } = await chat.post("/turn", {
      chatId: id,
      requestId,
      prompt,
      response: visibleText(result.aiResponse),
      images: result.images,
    }, { headers: { "X-Agent-Write-Secret": secret } });
    if (streamReply) return res.end(JSON.stringify(turn) + "\n");
    return res.json(turn);
  } catch (error) {
    if (disconnect.signal.aborted) return;
    if (res.headersSent) {
      const message = deadline.aborted ? "The reply timed out. Please retry." : "Could not finish the reply. Please retry.";
      return res.end(JSON.stringify({ error: message }) + "\n");
    }
    if (deadline.aborted) return res.status(504).json({ message: "The reply timed out. Please retry." });
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 404) return res.status(404).json({ message: "Chat not found" });
      if (status === 401) {
        return res.status(401).json({ message: "Session expired", issue: "not authenticated" });
      }
      if (status === 409) return res.status(409).json({ message: "This request ID already belongs to another prompt" });
      console.error("Chat service request failed", { status, code: error.code });
      return res.status(502).json({ message: "Chat service unavailable" });
    }
    return getServerError(res, error, "Agent");
  } finally {
    res.off("close", onClose);
  }
};
