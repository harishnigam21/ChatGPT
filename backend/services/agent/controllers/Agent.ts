import { Response } from "express";
import axios from "axios";
import { graph } from "../graph/graph";
import { AuthRequest } from "../types/AuthRequest";
import { getServerError } from "../utils/serverError";
import { clearMemory, getMemory } from "../config/memory";

export const Agent = async (req: AuthRequest, res: Response) => {
  const { chatId, prompt } = req.body ?? {};
  if (
    typeof chatId !== "string" ||
    !/^[0-9a-f]{24}$/i.test(chatId) ||
    typeof prompt !== "string" ||
    !prompt.trim() ||
    prompt.length > 32_000
  ) {
    return res.status(400).json({ message: "Invalid chat ID or prompt" });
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
    await chat.get(`/title/${id}`);
    const history = await getMemory(user._id, id, async () => {
      const { data } = await chat.get(`/${id}`);
      return data.data.messages;
    });
    const result = await graph.invoke({ prompt, history });

    const options = { headers: { "X-Agent-Write-Secret": secret } };
    try {
      const userMessage = await chat.post("/message", {
        chatId: id,
        content: prompt,
        role: "user",
      }, options);
      const assistantMessage = await chat.post("/message", {
        chatId: id,
        content: result.aiResponse,
        images: result.images,
        role: "ai",
      }, options);

      return res.status(200).json({ data: [userMessage.data.data, assistantMessage.data.data] });
    } finally {
      await clearMemory(user._id, id);
    }
  } catch (error) {
    if (axios.isAxiosError(error)) {
      const status = error.response?.status;
      if (status === 404) return res.status(404).json({ message: "Chat not found" });
      if (status === 401) return res.status(401).json({ message: "Session expired" });
      console.error("Chat service request failed", { status, code: error.code });
      return res.status(502).json({ message: "Chat service unavailable" });
    }
    return getServerError(res, error, "Agent");
  }
};
