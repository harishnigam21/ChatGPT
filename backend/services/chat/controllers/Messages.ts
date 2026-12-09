import type { Response } from "express";
import mongoose, { isObjectIdOrHexString } from "mongoose";
import type { AuthRequest } from "../types/AuthRequest";
import Message from "../models/Message";
import Chat from "../models/Chat";
import { getServerError } from "../utils/serverError";

const validRequestId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

const messageFields = "_id chatId role content images sources";

function validSources(value: unknown) {
  return Array.isArray(value) && value.length <= 8 && value.every((source) => {
    if (!source || typeof source !== "object") return false;
    const item = source as Record<string, unknown>;
    return typeof item.title === "string" && item.title.trim().length <= 200 &&
      typeof item.url === "string" && /^https?:\/\//i.test(item.url) && item.url.length <= 2048 &&
      (item.snippet === undefined || (typeof item.snippet === "string" && item.snippet.length <= 500)) &&
      (item.publishedDate === undefined || (typeof item.publishedDate === "string" && item.publishedDate.length <= 80));
  });
}

export async function getTurn(req: AuthRequest, res: Response) {
  const { id, requestId } = req.params;
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  if (typeof id !== "string" || !isObjectIdOrHexString(id) || !validRequestId(requestId)) {
    return res.status(400).json({ message: "Invalid chat or request ID" });
  }

  try {
    const chat = await Chat.findOne({ _id: id, userId }).select("historyVersion memorySummary memorySummaryVersion").lean();
    if (!chat) {
      return res.status(404).json({ message: "Chat not found" });
    }
    const messages = await Message.find({ chatId: id, requestId })
      .select(messageFields).sort({ _id: 1 }).lean();
    return res.json({
      data: messages.length ? messages : null,
      historyVersion: chat.historyVersion ?? 0,
      memorySummary: chat.memorySummary ?? "",
      memorySummaryVersion: chat.memorySummaryVersion ?? 0,
    });
  } catch (error) {
    return getServerError(res, error, "getTurn");
  }
}

export async function saveMemorySummary(req: AuthRequest, res: Response) {
  const { id } = req.params;
  const { summary, version } = req.body ?? {};
  if (typeof id !== "string" || !isObjectIdOrHexString(id) ||
      typeof summary !== "string" || summary.length > 4_000 ||
      typeof version !== "number" || !Number.isInteger(version) || version < 0) {
    return res.status(400).json({ message: "Invalid conversation memory" });
  }
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });

  try {
    await Chat.updateOne(
      {
        _id: id,
        userId,
        $or: [
          { memorySummaryVersion: { $exists: false } },
          { memorySummaryVersion: { $lt: version } },
        ],
      },
      { $set: { memorySummary: summary, memorySummaryVersion: version } },
    );
    return res.status(204).end();
  } catch (error) {
    return getServerError(res, error, "saveMemorySummary");
  }
}

export async function saveTurn(req: AuthRequest, res: Response) {
  const { chatId, requestId, prompt, response, images, sources } = req.body ?? {};
  if (
    typeof chatId !== "string" || !isObjectIdOrHexString(chatId) ||
    !validRequestId(requestId) ||
    typeof prompt !== "string" || !prompt.trim() || prompt.length > 32_000 ||
    typeof response !== "string" || !response.trim() ||
    (images != null && (!Array.isArray(images) || images.some((image) => typeof image !== "string"))) ||
    (sources != null && !validSources(sources))
  ) {
    return res.status(400).json({ message: "Invalid chat turn" });
  }

  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const owned = await Chat.exists({ _id: chatId, userId }).session(session);
      if (!owned) return { status: 404, message: "Chat not found" };

      const existing = await Message.find({ chatId, requestId })
        .select(messageFields).sort({ _id: 1 }).session(session).lean();
      if (existing.length) {
        return existing[0].content === prompt
          ? { status: 200, data: existing }
          : { status: 409, message: "This request ID already belongs to another prompt" };
      }

      // Lock the chat document so competing writes and deletion cannot race this turn.
      await Chat.updateOne({ _id: chatId, userId }, { $inc: { historyVersion: 1 } }, { session });
      const saved = await Message.insertMany([
        { chatId, requestId, role: "user", content: prompt },
        { chatId, requestId, role: "ai", content: response, images, sources: sources ?? [] },
      ], { session });
      return {
        status: 201,
        data: saved.map(({ _id, chatId, role, content, images, sources }) => ({ _id, chatId, role, content, images, sources })),
      };
    });
    if (result.data) return res.status(result.status).json({ data: result.data });
    return res.status(result.status).json({ message: result.message });
  } catch (error) {
    return getServerError(res, error, "saveTurn");
  }
}
