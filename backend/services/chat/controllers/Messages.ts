import { Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import { AuthRequest } from "../types/AuthRequest";
import Message from "../models/Message";
import Chat from "../models/Chat";
import { getServerError } from "../utils/serverError";

export const saveMessage = async (req: AuthRequest, res: Response) => {
  const { chatId, role, content, images } = req.body ?? {};
  if (
    typeof chatId !== "string" ||
    !isObjectIdOrHexString(chatId) ||
    (role !== "user" && role !== "ai") ||
    typeof content !== "string" ||
    !content.trim() ||
    (images != null && (!Array.isArray(images) || images.some((image) => typeof image !== "string")))
  ) {
    return res.status(400).json({ message: "Invalid message payload" });
  }
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });

  try {
    if (!(await Chat.exists({ _id: chatId, userId }))) {
      return res.status(404).json({ message: "Chat not found" });
    }
    const message = await Message.create({ chatId, role, content, images });
    return res.status(201).json({
      data: {
        _id: message._id,
        chatId: message.chatId,
        role: message.role,
        content: message.content,
        images: message.images,
      },
    });
  } catch (error) {
    getServerError(res, error, "saveMessage");
  }
};
