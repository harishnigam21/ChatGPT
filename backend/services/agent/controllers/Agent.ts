import { Response } from "express";
import axios from "axios";
import { graph } from "../graph/graph";
import { isImageGenerationPrompt } from "../graph/router";
import { AuthRequest } from "../types/AuthRequest";
import { getMemory, type HistoryMessage, type StoredMemory } from "../config/memory";
import { replyFailure } from "../utils/replyFailure";
import type { AgentAttachment, AgentMode, AgentState, ModelPreference } from "../graph/state";
import { elapsedMs, trace, traceError, traceRequestEnd, traceRequestStart } from "../utils/trace";

function visibleText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((part) =>
    part && part.type === "text" && typeof part.text === "string" ? [part.text] : [],
  ).join("");
}

function historyMessages(value: unknown): HistoryMessage[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const message = item as Record<string, unknown>;
    if ((message.role !== "user" && message.role !== "ai") || typeof message.content !== "string") return [];
    const attachments = Array.isArray(message.attachments)
      ? message.attachments.flatMap((attachment) => {
          if (!attachment || typeof attachment !== "object") return [];
          const id = (attachment as Record<string, unknown>).attachmentId;
          return typeof id === "string" ? [id] : [];
        })
      : [];
    return [{ role: message.role, content: message.content, ...(attachments.length ? { attachments } : {}) }];
  });
}

export const Agent = async (req: AuthRequest, res: Response) => {
  const { chatId, requestId, prompt, mode, model, regenerateOf, attachmentIds } = req.body ?? {};
  const selectedMode: AgentMode = mode === undefined ? "auto" : mode;
  const selectedModel: ModelPreference = model === "detailed" ? "detailed" : "fast";
  if (
    typeof chatId !== "string" ||
    !/^[0-9a-f]{24}$/i.test(chatId) ||
    typeof requestId !== "string" ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId) ||
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > 32_000 ||
    (regenerateOf !== undefined && (typeof regenerateOf !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(regenerateOf))) ||
    (model !== undefined && !["fast", "detailed"].includes(model)) ||
    (attachmentIds !== undefined && (!Array.isArray(attachmentIds) || attachmentIds.length > 3 || attachmentIds.some((id) => typeof id !== "string" || !/^[0-9a-f]{24}$/i.test(id)))) ||
    !["auto", "chat", "search", "coding", "image"].includes(selectedMode)
  ) {
    return res.status(400).json({ message: "Invalid chat ID, request ID or prompt" });
  }

  const user = req.user;
  if (!user?._id || !user.actk) {
    return res.status(401).json({ message: "Authentication required" });
  }

  const secret = process.env.AGENT_CHAT_WRITE_SECRET;
  if (!secret) {
    return res.status(503).json({
      code: "chat_configuration", retryable: false,
      message: "Chat is unavailable because message storage is not configured. Contact the app administrator.",
    });
  }

  const id = chatId.toLowerCase();
  const requestStarted = performance.now();
  traceRequestStart(requestId);
  trace("request.start", {
    requestId,
    chatId: id,
    mode: selectedMode,
    modelPreference: selectedModel,
    provider: (process.env.AI_PROVIDER || "cloud").trim().toLowerCase(),
    promptChars: prompt.length,
    attachmentCount: Array.isArray(attachmentIds) ? attachmentIds.length : 0,
  });
  const disconnect = new AbortController();
  const deadline = AbortSignal.timeout(85_000);
  const signal = AbortSignal.any([disconnect.signal, deadline]);
  const onClose = () => {
    if (!res.writableEnded && !disconnect.signal.aborted) {
      trace("request.aborted", {
        requestId,
        chatId: id,
        reason: "client-disconnected",
        durationMs: elapsedMs(requestStarted),
      });
      disconnect.abort(new Error("Client disconnected before the reply completed."));
    }
  };
  res.once("close", onClose);
  const chat = axios.create({
    baseURL: `${process.env.CHAT_SERVER}/api/chat`,
    headers: { Authorization: `Bearer ${user.actk}` },
    timeout: 8000,
    maxRedirects: 0,
    signal,
  });

  let stage: "history" | "generation" | "saving" = "history";
  try {
    // Check ownership on every request, including when Redis has the history.
    const { data: previous } = await chat.get(`/turn/${id}/${requestId}`);
    if (previous.data) {
      const previousPrompt = typeof previous.prompt === "string"
        ? previous.prompt
        : previous.data[0]?.content;
      if (previousPrompt !== prompt) {
        return res.status(409).json({ message: "This request ID already belongs to another prompt" });
      }
      trace("request.complete", { requestId, chatId: id, reason: "idempotent-replay", durationMs: elapsedMs(requestStarted) });
      return res.json(previous);
    }
    const historyVersion = typeof previous.historyVersion === "number" ? previous.historyVersion : 0;
    const storedMemory: StoredMemory | null =
      typeof previous.memorySummary === "string" && typeof previous.memorySummaryVersion === "number"
        ? { summary: previous.memorySummary, version: previous.memorySummaryVersion }
        : null;
    const loadRecentHistory = async (): Promise<HistoryMessage[]> => {
      const { data } = await chat.get(`/${id}`);
      return historyMessages(data.data.messages);
    };
    const loadHistory = async (): Promise<HistoryMessage[]> => {
      const all: HistoryMessage[] = [];
      let before: string | null = null;
      const seenCursors = new Set<string>();
      for (let page = 0; page < 250; page += 1) {
        const suffix: string = before ? `?before=${encodeURIComponent(before)}` : "";
        const response = await chat.get<{ data?: { messages?: HistoryMessage[]; nextCursor?: string | null } }>(`/${id}${suffix}`);
        const result = response.data.data;
        if (!result || !Array.isArray(result.messages)) break;
        all.unshift(...historyMessages(result.messages));
        const next: string | null = typeof result.nextCursor === "string" ? result.nextCursor : null;
        if (!next || seenCursors.has(next)) break;
        seenCursors.add(next);
        before = next;
      }
      return all;
    };
    const memory = await getMemory(user._id, id, historyVersion, {
      stored: storedMemory,
      loadRecentHistory,
      loadHistory,
      saveSummary: async (summary, version) => {
        await chat.patch(`/memory/${id}`, { summary, version }, {
          headers: { "X-Agent-Write-Secret": secret },
        });
      },
    });
    const requestedAttachmentIds = [...new Set([
      ...((attachmentIds ?? []) as string[]),
      ...memory.history.flatMap((message) => message.attachments ?? []),
    ])].slice(0, 3);
    const attachments: AgentAttachment[] = [];
    let attachmentCharacters = 100_000;
    try {
      for (const attachmentId of requestedAttachmentIds) {
        const response = await chat.get<{ data?: AgentAttachment }>(`/${id}/attachments/${attachmentId}`, {
          headers: { "X-Agent-Write-Secret": secret },
        });
        const attachment = response.data.data;
        if (!attachment || typeof attachment.text !== "string") {
          return res.status(409).json({ message: "One or more attachments are no longer available." });
        }
        if (!attachmentCharacters) break;
        const text = attachment.text.slice(0, attachmentCharacters);
        attachments.push({ ...attachment, text });
        attachmentCharacters -= text.length;
      }
    } catch {
      if (disconnect.signal.aborted) return;
      return res.status(409).json({ code: "attachment_unavailable", retryable: false, message: "One or more attachments are no longer available. Please attach them again." });
    }
    stage = "generation";
    const generationStarted = performance.now();
    trace("generation.start", { requestId, chatId: id, mode: selectedMode, modelPreference: selectedModel });
    let result: Partial<AgentState> = {};
    const streamReply = req.get("Accept") === "application/x-ndjson";
    if (streamReply) {
      const initialPhase = selectedMode === "image" || (selectedMode === "auto" && isImageGenerationPrompt(prompt))
        ? "generating-image" as const
        : "thinking" as const;
      res.set({
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
      res.write(JSON.stringify({ phase: initialPhase }) + "\n");
      // Some local proxies close an otherwise healthy streaming response after
      // a short idle period. Keep the connection alive while the provider works.
      const heartbeat = setInterval(() => {
        if (!res.writableEnded && !disconnect.signal.aborted) {
          res.write(JSON.stringify({ phase: initialPhase }) + "\n");
        }
      }, 8_000);
      res.once("close", () => clearInterval(heartbeat));
      const chunks = await graph.stream({
        prompt,
        mode: selectedMode,
        modelPreference: selectedModel,
        userId: String(user._id),
        chatId: id,
        requestId,
        history: memory.history,
        memorySummary: memory.summary,
        attachments,
      }, { signal, streamMode: ["messages", "values"] });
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
      result = await graph.invoke({
        prompt,
        mode: selectedMode,
        modelPreference: selectedModel,
        userId: String(user._id),
        chatId: id,
        requestId,
        history: memory.history,
        memorySummary: memory.summary,
        attachments,
      }, { signal });
    }
    signal.throwIfAborted();
    const reply = visibleText(result.aiResponse);
    if (!reply.trim()) throw new Error("The provider returned an empty reply");
    trace("generation.complete", {
      requestId,
      chatId: id,
      agent: result.agent,
      modelUsage: result.modelUsage,
      durationMs: elapsedMs(generationStarted),
      responseChars: reply.length,
      imageCount: Array.isArray(result.images) ? result.images.length : 0,
    });
    stage = "saving";
    if (streamReply) res.write(JSON.stringify({ phase: "saving" }) + "\n");
    console.info("Agent generation", { durationMs: Math.round(performance.now() - generationStarted) });

    const turnPayload = {
      chatId: id,
      requestId,
      prompt,
      attachments: (attachmentIds ?? []).map((attachmentId: string) => ({ attachmentId })),
      response: reply,
      ...(regenerateOf ? { regenerateOf } : {}),
      sources: result.sources,
      images: result.images,
      usage: result.modelUsage,
    };
    let turnResponse;
    try {
      turnResponse = await chat.post("/turn", turnPayload, { headers: { "X-Agent-Write-Secret": secret } });
    } catch (error) {
      const upstream = axios.isAxiosError(error) ? error.response?.data as Record<string, any> | undefined : undefined;
      trace("turn.persist.error", {
        requestId,
        chatId: id,
        status: axios.isAxiosError(error) ? error.response?.status : undefined,
        message: typeof upstream?.message === "string" ? upstream.message : undefined,
        errors: upstream?.errors && typeof upstream.errors === "object" ? upstream.errors : undefined,
      });
      const usageRejected = Boolean(turnPayload.usage && axios.isAxiosError(error) && error.response?.status === 400 && (
        upstream?.message === "Invalid chat turn" ||
        upstream?.message === "Validation Failed" ||
        Boolean(upstream?.errors?.usage)
      ));
      if (!usageRejected) throw error;
      trace("usage.persist.fallback", {
        requestId,
        chatId: id,
        reason: "chat-service-rejected-usage-metadata",
      });
      const { usage: _usage, ...legacyTurnPayload } = turnPayload;
      try {
        turnResponse = await chat.post("/turn", legacyTurnPayload, { headers: { "X-Agent-Write-Secret": secret } });
      } catch (fallbackError) {
        const fallbackUpstream = axios.isAxiosError(fallbackError) ? fallbackError.response?.data as Record<string, any> | undefined : undefined;
        trace("turn.persist.fallback.error", {
          requestId,
          chatId: id,
          status: axios.isAxiosError(fallbackError) ? fallbackError.response?.status : undefined,
          message: typeof fallbackUpstream?.message === "string" ? fallbackUpstream.message : undefined,
          errors: fallbackUpstream?.errors && typeof fallbackUpstream.errors === "object" ? fallbackUpstream.errors : undefined,
        });
        throw fallbackError;
      }
    }
    const { data: turn } = turnResponse;
    trace("request.complete", { requestId, chatId: id, agent: result.agent, durationMs: elapsedMs(requestStarted) });
    if (streamReply) return res.end(JSON.stringify(turn) + "\n");
    return res.json(turn);
  } catch (error) {
    if (disconnect.signal.aborted) {
      traceError("request.aborted", error, {
        requestId,
        chatId: id,
        stage,
        reason: deadline.aborted ? "deadline" : "client-disconnected",
        durationMs: elapsedMs(requestStarted),
      });
      return;
    }
    const { status, code, message, retryable, retryAfterSeconds, upstreamStatus, upstreamCode } =
      replyFailure(error, stage, deadline.aborted);
    const requestHeaderId = req.get("X-Request-Id");
    traceError("request.error", error, { requestId: requestId || requestHeaderId || undefined, chatId: id, stage, code, status, durationMs: elapsedMs(requestStarted) });
    console.warn("Chat reply failed", { requestId: requestHeaderId || requestId, stage, code, status, upstreamStatus, upstreamCode, retryAfterSeconds });
    if (res.headersSent) {
      return res.end(JSON.stringify({ error: message, code, status, retryable, retryAfterSeconds, requestId }) + "\n");
    }
    if (retryAfterSeconds) res.set("Retry-After", String(retryAfterSeconds));
    return res.status(status).json({
      message, code, retryable, retryAfterSeconds, requestId: requestHeaderId || requestId,
      ...(status === 401 && { issue: "not authenticated" }),
    });
  } finally {
    res.off("close", onClose);
    traceRequestEnd(requestId, elapsedMs(requestStarted));
  }
};
