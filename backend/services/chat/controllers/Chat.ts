import { AuthRequest } from "../types/AuthRequest";
import { Response } from "express";
import { getServerError } from "../utils/serverError";
import Chat from "../models/Chat";
import Message from "../models/Message";
import Attachment from "../models/Attachment";
import mongoose from "mongoose";
import { createHash } from "node:crypto";
import redisConnect from "../config/connect";
import { encodeCursor, parseCursor } from "../utils/cursor";
import { destroyPrivateImage } from "../utils/cloudinary";
import { publishChatRealtime } from "../utils/realtime";

export const newChat = async (req: AuthRequest, res: Response) => {
  const { message, requestId } = req.body ?? {};
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  if (
    typeof message !== "string" || !message.trim() ||
    (requestId !== undefined && (typeof requestId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requestId)))
  ) {
    return res.status(400).json({ message: "Invalid chat creation request" });
  }
  try {
    const title = message.trim().slice(0, 100);
    const now = new Date();
    const chat = requestId
      ? await Chat.findOneAndUpdate(
          {
            _id: createHash("sha256").update(`${userId}:${requestId}`).digest("hex").slice(0, 24),
          },
          { $setOnInsert: { title, userId, creationRequestId: requestId, pinned: false, createdAt: now, updatedAt: now } },
          { upsert: true, returnDocument: "after", timestamps: false },
        )
      : await Chat.create({ title, userId });
    if (requestId && (chat.userId.toString() !== userId || chat.creationRequestId !== requestId)) {
      return res.status(409).json({ message: "Chat creation request conflicts with an existing chat" });
    }
    publishChatRealtime({
      type: "chat-created",
      userId: String(userId),
      chat: {
        _id: String(chat._id), title: chat.title, pinned: chat.pinned, createdAt: chat.createdAt,
      },
    });
    return res.status(201).json({
      data: {
        _id: chat._id,
        title: chat.title,
        pinned: chat.pinned,
        createdAt: chat.createdAt,
        messages: [],
      },
    });
  } catch (error) {
    getServerError(res, error, "newChat");
  }
};

export const recentChatList = async (req: AuthRequest, res: Response) => {
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
  const cursor = parseCursor(req.query.before);
  if (req.query.before !== undefined && !cursor) {
    return res.status(400).json({ message: "Invalid history cursor" });
  }

  try {
    const query = Chat.find({
      userId,
      ...(cursor && { $or: cursor }),
      ...(search && { title: { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }),
    });
    const rows = await query.select("title pinned createdAt")
      .sort({ createdAt: -1, _id: -1 }).limit(31).lean();
    const page = rows.slice(0, 30);
    return res.json({ data: {
      recent: page.filter((item) => !item.pinned),
      pinned: page.filter((item) => item.pinned),
      nextCursor: rows.length > 30 ? encodeCursor(page[29]) : null,
    } });
  } catch (error) {
    return getServerError(res, error, "recentChatList");
  }
};

export const searchMessages = async (req: AuthRequest, res: Response) => {
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const cursor = parseCursor(req.query.before);
  if (query.length < 2 || query.length > 100 || (req.query.before !== undefined && !cursor)) {
    return res.status(400).json({ message: "Invalid message search" });
  }

  try {
    const chats = await Chat.find({ userId }).select("title").lean().maxTimeMS(3000);
    const titles = new Map(chats.map(({ _id, title }) => [String(_id), title]));
    const pattern = query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const rows = await Message.find({
      chatId: { $in: chats.map(({ _id }) => _id) },
      active: { $ne: false },
      content: { $regex: pattern, $options: "i" },
      ...(cursor && { $or: cursor }),
    }).select("chatId content role createdAt").sort({ createdAt: -1, _id: -1 })
      .limit(21).lean().maxTimeMS(3000);
    const matcher = new RegExp(pattern, "i");
    const matches = rows.slice(0, 20).map(({ _id, chatId, role, content }) => {
      const index = Math.max(0, content.search(matcher));
      const start = Math.max(0, index - 45);
      const end = Math.min(content.length, index + query.length + 65);
      return {
        _id, chatId, role, title: titles.get(String(chatId)),
        snippet: `${start ? "…" : ""}${content.slice(start, end)}${end < content.length ? "…" : ""}`,
      };
    });
    return res.json({ data: { matches, nextCursor: rows.length > 20 ? encodeCursor(rows[19]) : null } });
  } catch (error) {
    return getServerError(res, error, "searchMessages");
  }
};

export const renameChat = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id) || !title || title.length > 100) {
    return res.status(400).json({ message: "Provide a title of 1 to 100 characters" });
  }
  if (!req.user?._id) return res.status(401).json({ message: "Authentication required" });

  try {
    const chat = await Chat.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      { $set: { title } },
      { returnDocument: "after" },
    ).select("title pinned createdAt");
    if (!chat) return res.status(404).json({ message: "Chat not found" });
    publishChatRealtime({
      type: "chat-updated", userId: String(req.user._id),
      chat: { _id: String(chat._id), title: chat.title, pinned: chat.pinned, createdAt: chat.createdAt }, change: "rename",
    });
    return res.json({ data: chat });
  } catch (error) {
    return getServerError(res, error, "renameChat");
  }
};

export const pinChat = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const chat = await Chat.findOneAndUpdate(
      { userId: req.user?._id, _id: id },
      {
        $set: {
          pinned: true,
        },
      },
      {
        new: true,
        projection: {
          _id: 1,
          pinned: 1,
          title: 1,
          createdAt: 1,
        },
      },
    );
    if (!chat) {
      return res.status(404).json({ message: "Chat not found" });
    }
    publishChatRealtime({
      type: "chat-updated", userId: String(req.user?._id),
      chat: { _id: String(chat._id), title: chat.title, pinned: chat.pinned, createdAt: chat.createdAt }, change: "pin",
    });
    return res.status(200).json({ data: chat });
  } catch (error) {
    getServerError(res, error, "pinChat");
  }
};

export const unpinChat = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const chat = await Chat.findOneAndUpdate(
      { userId: req.user?._id, _id: id },
      {
        $set: {
          pinned: false,
        },
      },
      {
        new: true,
        projection: {
          _id: 1,
          pinned: 1,
          title: 1,
          createdAt: 1,
        },
      },
    );
    if (!chat) {
      return res.status(404).json({ message: "Chat not found" });
    }
    publishChatRealtime({
      type: "chat-updated", userId: String(req.user?._id),
      chat: { _id: String(chat._id), title: chat.title, pinned: chat.pinned, createdAt: chat.createdAt }, change: "pin",
    });
    return res.status(200).json({ data: chat });
  } catch (error) {
    getServerError(res, error, "pinChat");
  }
};

export const getChat = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: "Invalid chat ID" });
  }
  if (!req.user?._id) return res.status(401).json({ message: "Authentication required" });
  try {
    const chatExist = await Chat.findOne({
      _id: id as string,
      userId: req.user?._id,
    });
    if (!chatExist) {
      return res.status(404).json({ message: "Chat not found" });
    }
    const around = req.query.around;
    if (around !== undefined) {
      if (typeof around !== "string" || !mongoose.isObjectIdOrHexString(around)) {
        return res.status(400).json({ message: "Invalid message ID" });
      }
      const visible = { chatId: chatExist._id, active: { $ne: false } };
      const fields = "chatId role content images attachments sources createdAt";
      const target = await Message.findOne({ ...visible, _id: around }).select(fields).lean();
      if (!target) return res.status(404).json({ message: "Message not found" });
      const [older, newer] = await Promise.all([
        Message.find({ ...visible, $or: [
          { createdAt: { $lt: target.createdAt } },
          { createdAt: target.createdAt, _id: { $lt: target._id } },
        ] }).select(fields).sort({ createdAt: -1, _id: -1 }).limit(8).lean(),
        Message.find({ ...visible, $or: [
          { createdAt: { $gt: target.createdAt } },
          { createdAt: target.createdAt, _id: { $gt: target._id } },
        ] }).select(fields).sort({ createdAt: 1, _id: 1 }).limit(8).lean(),
      ]);
      return res.json({ data: {
        _id: chatExist._id, title: chatExist.title, pinned: chatExist.pinned,
        messages: [...older.reverse(), target, ...newer],
      } });
    }
    const cursor = parseCursor(req.query.before);
    if (req.query.before !== undefined && !cursor) return res.status(400).json({ message: "Invalid message cursor" });
    const rows = await Message.find({ chatId: chatExist._id, active: { $ne: false }, ...(cursor && { $or: cursor }) })
      .select("chatId role content images attachments sources usage requestId turnId variant createdAt")
      .sort({ createdAt: -1, _id: -1 })
      .limit(41)
      .lean();
    const visibleRows = rows.slice(0, 40).reverse();
    const turnIds = [...new Set(visibleRows
      .filter((message) => message.role === "ai" && typeof message.turnId === "string")
      .map((message) => message.turnId as string))];
    const variantRows = turnIds.length
      ? await Message.find({ chatId: chatExist._id, role: "ai", turnId: { $in: turnIds } })
        .select("_id turnId variant")
        .sort({ variant: 1, _id: 1 })
        .lean()
      : [];
    const variantsByTurn = new Map<string, typeof variantRows>();
    for (const variant of variantRows) {
      if (!variant.turnId) continue;
      const current = variantsByTurn.get(variant.turnId) ?? [];
      current.push(variant);
      variantsByTurn.set(variant.turnId, current);
    }
    const messages = visibleRows.map((message) => {
      if (message.role !== "ai" || !message.turnId) return message;
      const variants = variantsByTurn.get(message.turnId) ?? [];
      const variantIndex = variants.findIndex((item) => String(item._id) === String(message._id));
      return {
        ...message,
        variantIndex: variantIndex >= 0 ? variantIndex : message.variant ?? 0,
        variantCount: variants.length || 1,
      };
    });
    return res.status(200).json({
      data: {
        _id: chatExist._id,
        title: chatExist.title,
        pinned: chatExist.pinned,
        messages,
        nextCursor: rows.length > 40 ? encodeCursor(rows[39]) : null,
      },
    });
  } catch (error) {
    getServerError(res, error, "getChat");
  }
};

export const getTitle = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  if (typeof id !== "string" || !mongoose.isObjectIdOrHexString(id)) {
    return res.status(400).json({ message: "Invalid chat ID" });
  }
  if (!req.user?._id) return res.status(401).json({ message: "Authentication required" });
  try {
    const chatExist = await Chat.findOne({
      _id: id as string,
      userId: req.user?._id,
    });
    if (!chatExist) {
      return res.status(404).json({ message: "Chat not found" });
    }
    return res.status(200).json({
      title: chatExist.title,
      historyVersion: chatExist.historyVersion ?? 0,
    });
  } catch (error) {
    getServerError(res, error, "getChat");
  }
};
export const deleteChat = async (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const session = await mongoose.startSession();
  try {
    session.startTransaction();
    const chatExist = await Chat.findOne({
      userId: req.user?._id,
      _id: id,
    }).session(session);
    if (!chatExist) {
      await session.abortTransaction();
      return res.status(404).json({ message: "Chat doesn't exist" });
    }
    const imageAttachments = await Attachment.find({ chatId: chatExist._id, userId: req.user?._id, kind: "image" })
      .select("storageKey").session(session).lean();
    await Chat.deleteOne({ _id: chatExist._id }).session(session);
    await Message.deleteMany({ chatId: chatExist._id }).session(session);
    await Attachment.deleteMany({ chatId: chatExist._id, userId: req.user?._id }).session(session);
    await session.commitTransaction();
    try {
      await redisConnect.del(`chat-history:${req.user?._id}:${chatExist._id}`);
    } catch {
      console.warn("Deleted chat history cache could not be removed");
    }
    await Promise.all(imageAttachments.flatMap(({ storageKey }) => storageKey ? [destroyPrivateImage(storageKey).catch(() => undefined)] : []));
    publishChatRealtime({ type: "chat-deleted", userId: String(req.user?._id), chatId: String(chatExist._id) });
    return res.status(200).json({ id: chatExist._id });
  } catch (error) {
    await session.abortTransaction();
    getServerError(res, error, "deleteChat");
  } finally {
    await session.endSession();
  }
};
