import type { Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import type { AuthRequest } from "../types/AuthRequest";
import Attachment from "../models/Attachment";
import Chat from "../models/Chat";
import { getServerError } from "../utils/serverError";
import { AttachmentInputError, parseAttachmentUpload } from "../utils/attachmentUpload";

const metadata = (attachment: { _id: unknown; name: string; mimeType: string; size: number; pageCount?: number; extractedText?: string }) => ({
  id: String(attachment._id),
  name: attachment.name,
  mimeType: attachment.mimeType,
  size: attachment.size,
  pageCount: attachment.pageCount,
  charCount: attachment.extractedText?.length ?? undefined,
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
    const attachment = await Attachment.create({ chatId: id, userId, ...parsed });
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
      .select("name mimeType size pageCount extractedText").lean();
    if (!attachment) return res.status(404).json({ message: "Attachment not found" });
    return res.json({ data: { ...metadata(attachment), text: attachment.extractedText } });
  } catch (error) {
    return getServerError(res, error, "getAttachmentForAgent");
  }
}
