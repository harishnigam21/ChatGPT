import type { Response } from "express";
import type { AuthRequest } from "../types/AuthRequest";
import Chat from "../models/Chat";
import Message from "../models/Message";
import { getServerError } from "../utils/serverError";

export async function getUsage(req: AuthRequest, res: Response) {
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });

  try {
    const chatIds = await Chat.find({ userId }).distinct("_id");
    const match = {
      chatId: { $in: chatIds },
      role: "ai",
      active: { $ne: false },
      usage: { $exists: true },
    };
    const [summary, models] = await Promise.all([
      Message.aggregate([
        { $match: match },
        {
          $group: {
            _id: null,
            responses: { $sum: 1 },
            durationMs: { $sum: { $ifNull: ["$usage.durationMs", 0] } },
            inputTokens: { $sum: { $ifNull: ["$usage.inputTokens", 0] } },
            outputTokens: { $sum: { $ifNull: ["$usage.outputTokens", 0] } },
            totalTokens: { $sum: { $ifNull: ["$usage.totalTokens", 0] } },
          },
        },
        { $project: { _id: 0, responses: 1, durationMs: 1, inputTokens: 1, outputTokens: 1, totalTokens: 1 } },
      ]),
      Message.aggregate([
        { $match: match },
        {
          $group: {
            _id: { provider: "$usage.provider", model: "$usage.model" },
            responses: { $sum: 1 },
            durationMs: { $sum: { $ifNull: ["$usage.durationMs", 0] } },
            inputTokens: { $sum: { $ifNull: ["$usage.inputTokens", 0] } },
            outputTokens: { $sum: { $ifNull: ["$usage.outputTokens", 0] } },
            totalTokens: { $sum: { $ifNull: ["$usage.totalTokens", 0] } },
          },
        },
        { $sort: { responses: -1, durationMs: -1 } },
        { $limit: 50 },
        {
          $project: {
            _id: 0,
            provider: "$_id.provider",
            model: "$_id.model",
            responses: 1,
            durationMs: 1,
            inputTokens: 1,
            outputTokens: 1,
            totalTokens: 1,
          },
        },
      ]),
    ]);
    return res.json({
      data: {
        ...(summary[0] ?? { responses: 0, durationMs: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 }),
        models,
        billing: {
          status: "provider-managed",
          message: "Billing and quota limits are managed by the configured AI providers.",
        },
      },
    });
  } catch (error) {
    return getServerError(res, error, "getUsage");
  }
}
