import type { Response } from "express";
import mongoose, { isObjectIdOrHexString } from "mongoose";
import type { AuthRequest } from "../types/AuthRequest";
import Message from "../models/Message";
import Chat from "../models/Chat";
import Attachment from "../models/Attachment";
import redisConnect from "../config/connect";
import { getServerError } from "../utils/serverError";
import { publishChatRealtime } from "../utils/realtime";

const validRequestId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

const messageFields = "_id chatId role content images attachments sources usage requestId turnId variant";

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

function validAttachmentRefs(value: unknown) {
  return Array.isArray(value) && value.length <= 3 && value.every((attachment) => {
    if (!attachment || typeof attachment !== "object") return false;
    const item = attachment as Record<string, unknown>;
    return typeof item.attachmentId === "string" && isObjectIdOrHexString(item.attachmentId);
  });
}

function validUsage(value: unknown): value is {
  provider: string;
  model: string;
  durationMs: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
} {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  const validCount = (count: unknown) => count === undefined || (typeof count === "number" && Number.isInteger(count) && count >= 0 && count <= 100_000_000);
  return typeof item.provider === "string" && item.provider.length > 0 && item.provider.length <= 40 &&
    typeof item.model === "string" && item.model.length > 0 && item.model.length <= 160 &&
    typeof item.durationMs === "number" && Number.isInteger(item.durationMs) && item.durationMs >= 0 && item.durationMs <= 900_000 &&
    validCount(item.inputTokens) && validCount(item.outputTokens) && validCount(item.totalTokens);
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
    let messages = await Message.find({ chatId: id, requestId, active: { $ne: false } })
      .select(messageFields).sort({ _id: 1 }).lean();
    const originalUser = messages.find((message) => message.role === "user");
    if (originalUser?.turnId && !messages.some((message) => message.role === "ai")) {
      const activeResponse = await Message.findOne({ chatId: id, role: "ai", turnId: originalUser.turnId, active: { $ne: false } })
        .select(messageFields).lean();
      if (activeResponse) messages = [...messages, activeResponse].sort((left, right) => String(left._id).localeCompare(String(right._id)));
    }
    const promptMessage = messages.find((message) => message.role === "user") ??
      (messages[0]?.turnId
        ? await Message.findOne({ chatId: id, role: "user", turnId: messages[0].turnId, active: { $ne: false } })
          .select("content").lean()
        : null);
    return res.json({
      data: messages.length ? messages : null,
      prompt: promptMessage?.content,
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
  const { chatId, requestId, prompt, response, images, attachments, sources, usage, regenerateOf } = req.body ?? {};
  if (
    typeof chatId !== "string" || !isObjectIdOrHexString(chatId) ||
    !validRequestId(requestId) ||
    typeof prompt !== "string" || !prompt.trim() || prompt.length > 32_000 ||
    typeof response !== "string" || !response.trim() ||
    (regenerateOf != null && !validRequestId(regenerateOf)) ||
    (attachments != null && !validAttachmentRefs(attachments)) ||
    (images != null && (!Array.isArray(images) || images.some((image) => typeof image !== "string"))) ||
    (sources != null && !validSources(sources)) ||
    (usage != null && !validUsage(usage))
  ) {
    return res.status(400).json({ message: "Invalid chat turn" });
  }

  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const owned = await Chat.exists({ _id: chatId, userId }).session(session);
      if (!owned) return { status: 404, message: "Chat not found" };

      const existing = await Message.find({ chatId, requestId, active: { $ne: false } })
        .select(messageFields).sort({ _id: 1 }).session(session).lean();
      if (existing.length) {
        const existingPrompt = existing.find((message) => message.role === "user")?.content ??
          (existing[0].turnId
            ? (await Message.findOne({ chatId, role: "user", turnId: existing[0].turnId, active: { $ne: false } })
              .select("content").session(session).lean())?.content
            : undefined);
        return existingPrompt === prompt
          ? { status: 200, data: existing }
          : { status: 409, message: "This request ID already belongs to another prompt" };
      }

      let turnId = requestId;
      let variant = 0;
      let createdAt: Date | undefined;
      let savedAttachments: Array<{ attachmentId: string; kind: "document" | "image"; name: string; mimeType: string; size: number; pageCount?: number; width?: number; height?: number }> = [];
      if (regenerateOf) {
        const original = await Message.findOne({ chatId, role: "user", requestId: regenerateOf, active: { $ne: false } })
          .select("content turnId attachments").session(session).lean();
        if (!original || original.content !== prompt) {
          return { status: 409, message: "The original message for regeneration could not be found." };
        }
        turnId = original.turnId ?? regenerateOf;
        savedAttachments = original.attachments ?? [];
        const activeResponse = await Message.findOne({ chatId, role: "ai", turnId, active: { $ne: false } })
          .select("createdAt").session(session).lean();
        createdAt = activeResponse?.createdAt ?? new Date();
        const variants = await Message.find({ chatId, role: "ai", turnId })
          .select("variant").session(session).lean();
        variant = Math.max(-1, ...variants.map((item) => item.variant ?? 0)) + 1;
        await Message.updateMany({ chatId, role: "ai", turnId }, { $set: { active: false } }, { session });
      }

      if (!regenerateOf && attachments?.length) {
        const attachmentIds = [...new Set(attachments.map((item: { attachmentId: string }) => item.attachmentId))];
        const ownedAttachments = await Attachment.find({ _id: { $in: attachmentIds }, chatId, userId })
          .select("_id kind name mimeType size pageCount width height").session(session).lean();
        if (ownedAttachments.length !== attachmentIds.length) {
          return { status: 409, message: "One or more attachments are no longer available." };
        }
        savedAttachments = ownedAttachments.map((item) => ({
          attachmentId: String(item._id), kind: item.kind ?? "document", name: item.name, mimeType: item.mimeType,
          size: item.size, ...(item.pageCount ? { pageCount: item.pageCount } : {}),
          ...(item.width ? { width: item.width } : {}), ...(item.height ? { height: item.height } : {}),
        }));
      }

      // Lock the chat document so competing writes and deletion cannot race this turn.
      await Chat.updateOne({ _id: chatId, userId }, { $inc: { historyVersion: 1 } }, { session });
      const documents = regenerateOf
        ? [{ chatId, requestId, turnId, variant, role: "ai" as const, content: response, images, attachments: [], sources: sources ?? [], ...(usage && { usage }), ...(createdAt && { createdAt }) }]
        : [
            { chatId, requestId, turnId, variant, role: "user" as const, content: prompt, attachments: savedAttachments },
            { chatId, requestId, turnId, variant, role: "ai" as const, content: response, images, attachments: [], sources: sources ?? [], ...(usage && { usage }) },
          ];
      const saved = await Message.insertMany(documents, { session });
      const variantCount = regenerateOf ? variant + 1 : 1;
      return {
        status: 201,
        data: saved.map(({ _id, chatId, role, content, images, attachments, sources, usage, requestId, turnId, variant }) => ({
          _id, chatId, role, content, images, attachments, sources, usage, requestId, turnId, variant,
          ...(role === "ai" ? { variantIndex: variant, variantCount } : {}),
          ...(regenerateOf && role === "ai" ? { replacedRequestId: regenerateOf } : {}),
        })),
      };
    });
    if (result.data) {
      if (regenerateOf) {
        try {
          await redisConnect.del(`chat-history:${userId}:${chatId}`);
        } catch {
          console.warn("Regenerated chat history cache could not be removed");
        }
      }
      publishChatRealtime({ type: "turn", userId: String(userId), chatId: String(chatId) });
      return res.status(result.status).json({ data: result.data });
    }
    return res.status(result.status).json({ message: result.message });
  } catch (error) {
    return getServerError(res, error, "saveTurn");
  }
}

export async function selectTurnVariant(req: AuthRequest, res: Response) {
  const { id, turnId } = req.params;
  const { variant } = req.body ?? {};
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  if (typeof id !== "string" || !isObjectIdOrHexString(id) ||
      !validRequestId(turnId) || typeof variant !== "number" || !Number.isInteger(variant) || variant < 0 || variant > 100) {
    return res.status(400).json({ message: "Invalid response version" });
  }

  try {
    const result = await mongoose.connection.transaction(async (session) => {
      const chat = await Chat.findOne({ _id: id, userId }).select("_id").session(session).lean();
      if (!chat) return { status: 404 as const, message: "Chat not found" };

      const target = await Message.findOne({ chatId: id, turnId, role: "ai", variant })
        .select(`${messageFields} active`).session(session).lean();
      if (!target) return { status: 404 as const, message: "Response version not found" };

      if (target.active !== true) {
        await Message.updateMany(
          { chatId: id, turnId, role: "ai", active: { $ne: false } },
          { $set: { active: false } },
          { session },
        );
        await Message.updateOne({ _id: target._id }, { $set: { active: true } }, { session });
        await Chat.updateOne({ _id: id, userId }, { $inc: { historyVersion: 1 } }, { session });
      }

      const variantCount = await Message.countDocuments({ chatId: id, turnId, role: "ai" }).session(session);
      const { active: _active, ...message } = target;
      return {
        status: 200 as const,
        data: { ...message, variantIndex: variant, variantCount },
      };
    });

    if (!result.data) return res.status(result.status).json({ message: result.message });
    try {
      await redisConnect.del(`chat-history:${userId}:${id}`);
    } catch {
      console.warn("Selected response version cache could not be removed");
    }
    publishChatRealtime({ type: "turn", userId: String(userId), chatId: id });
    return res.status(result.status).json({ data: result.data });
  } catch (error) {
    return getServerError(res, error, "selectTurnVariant");
  }
}
