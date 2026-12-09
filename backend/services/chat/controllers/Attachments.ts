import type { Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { randomUUID } from "node:crypto";
import type { AuthRequest } from "../types/AuthRequest";
import Attachment from "../models/Attachment";
import Chat from "../models/Chat";
import { getServerError } from "../utils/serverError";
import { AttachmentInputError, parseAttachmentUpload } from "../utils/attachmentUpload";
import { destroyPrivateImage, imageStorageConfigured, signedImageUrl, uploadPrivateImage } from "../utils/cloudinary";

const metadata = (attachment: { _id: unknown; kind?: "document" | "image"; name: string; mimeType: string; size: number; pageCount?: number; extractedText?: string; width?: number; height?: number }) => ({
  id: String(attachment._id),
  kind: attachment.kind ?? "document",
  name: attachment.name,
  mimeType: attachment.mimeType,
  size: attachment.size,
  pageCount: attachment.pageCount,
  charCount: attachment.extractedText?.length ?? undefined,
  width: attachment.width,
  height: attachment.height,
});

export async function uploadAttachment(req: AuthRequest, res: Response) {
  const { id } = req.params;
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  if (typeof id !== "string" || !isObjectIdOrHexString(id)) return res.status(400).json({ message: "Invalid chat ID" });
  try {
    const owned = await Chat.exists({ _id: id, userId });
    if (!owned) return res.status(404).json({ message: "Chat not found" });
    const parsed = await parseAttachmentUpload(req);
    let storageKey: string | undefined;
    let dimensions: { width?: number; height?: number } = {};
    if (parsed.kind === "image") {
      if (!imageStorageConfigured()) return res.status(503).json({ code: "image_storage_unavailable", message: "Image uploads are not configured yet. Contact the app administrator." });
      // User-owned image assets always live under chatGPT/attachments/{userId}/{chatId}/.
      const root = (process.env.CLOUDINARY_ROOT || "chatGPT").replace(/^\/+|\/+$/g, "");
      const uploaded = await uploadPrivateImage(parsed.buffer as Buffer, `${root}/attachments/${userId}/${id}/${randomUUID()}`);
      storageKey = uploaded.publicId;
      dimensions = { width: uploaded.width, height: uploaded.height };
    }
    const { buffer: _buffer, ...stored } = parsed;
    let attachment;
    try {
      attachment = await Attachment.create({ chatId: id, userId, ...stored, ...dimensions, ...(storageKey ? { storageKey } : {}) });
    } catch (error) {
      if (storageKey) await destroyPrivateImage(storageKey).catch(() => undefined);
      throw error;
    }
    return res.status(201).json({ data: metadata(attachment) });
  } catch (error) {
    if (error instanceof AttachmentInputError) return res.status(error.status).json({ message: error.message });
    return getServerError(res, error, "uploadAttachment");
  }
}

export async function getAttachmentForAgent(req: AuthRequest, res: Response) {
  const { id, attachmentId } = req.params;
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  if (!isObjectIdOrHexString(id) || !isObjectIdOrHexString(attachmentId)) {
    return res.status(400).json({ message: "Invalid attachment ID" });
  }
  try {
    const attachment = await Attachment.findOne({ _id: attachmentId, chatId: id, userId })
      .select("kind name mimeType size pageCount extractedText storageKey width height").lean();
    if (!attachment) return res.status(404).json({ message: "Attachment not found" });
    if (attachment.kind === "image" && (!attachment.storageKey || !imageStorageConfigured())) {
      return res.status(503).json({ message: "Image storage is unavailable" });
    }
    return res.json({ data: { ...metadata(attachment), text: attachment.extractedText, ...(attachment.kind === "image" && attachment.storageKey ? { imageUrl: signedImageUrl(attachment.storageKey, attachment.mimeType) } : {}) } });
  } catch (error) {
    return getServerError(res, error, "getAttachmentForAgent");
  }
}

export async function getAttachmentUrl(req: AuthRequest, res: Response) {
  const { id, attachmentId } = req.params;
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });
  if (!isObjectIdOrHexString(id) || !isObjectIdOrHexString(attachmentId)) return res.status(400).json({ message: "Invalid attachment ID" });
  try {
    const attachment = await Attachment.findOne({ _id: attachmentId, chatId: id, userId })
      .select("kind mimeType storageKey").lean();
    if (!attachment || attachment.kind !== "image" || !attachment.storageKey) return res.status(404).json({ message: "Image attachment not found" });
    if (!imageStorageConfigured()) return res.status(503).json({ message: "Image storage is unavailable" });
    return res.json({ data: { url: signedImageUrl(attachment.storageKey, attachment.mimeType) } });
  } catch (error) {
    return getServerError(res, error, "getAttachmentUrl");
  }
}
