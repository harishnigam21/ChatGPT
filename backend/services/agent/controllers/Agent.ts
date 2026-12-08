import { Response } from "express";
import axios from "axios";
import { graph } from "../graph/graph";
import { AuthRequest } from "../types/AuthRequest";
import { getServerError } from "../utils/serverError";
import { getMemory } from "../config/memory";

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
  const chat = axios.create({
    baseURL: `${process.env.CHAT_SERVER}/api/chat`,
    headers: { Authorization: `Bearer ${user.actk}` },
    timeout: 8000,
    maxRedirects: 0,
  });

  try {
    // Check ownership on every request, including when Redis has the history.
    const { data: chatInfo } = await chat.get(`/title/${id}`);
    const { data: previous } = await chat.get(`/turn/${id}/${requestId}`);
    if (previous.data) {
      if (previous.data[0]?.content !== prompt) {
        return res.status(409).json({ message: "This request ID already belongs to another prompt" });
      }
      return res.json(previous);
    }
    const history = await getMemory(user._id, id, chatInfo.historyVersion, async () => {
      const { data } = await chat.get(`/${id}`);
      return data.data.messages;
    });
    const result = await graph.invoke({ prompt, history });

    const { data: turn } = await chat.post("/turn", {
      chatId: id,
      requestId,
      prompt,
      response: result.aiResponse,
      images: result.images,
    }, { headers: { "X-Agent-Write-Secret": secret } });
    return res.json(turn);
  } catch (error) {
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
  }
};
