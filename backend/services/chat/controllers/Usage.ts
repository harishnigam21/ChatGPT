import type { Response } from "express";
import type { AuthRequest } from "../types/AuthRequest";
import Chat from "../models/Chat";
import Message from "../models/Message";
import { getServerError } from "../utils/serverError";

type Totals = {
  responses: number;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

type ModelTotals = Totals & { provider: string; model: string };

export async function getUsage(req: AuthRequest, res: Response) {
  const userId = req.user?._id;
  if (!userId) return res.status(401).json({ message: "Authentication required" });

  try {
    const chatIds = await Chat.find({ userId }).distinct("_id");
    const [usage] = await Message.aggregate<{ summary: Totals[]; models: ModelTotals[] }>([
      {
        $match: { chatId: { $in: chatIds }, role: "ai", usage: { $exists: true } },
      },
      {
        $group: {
          _id: { provider: "$usage.provider", model: "$usage.model" },
          responses: { $sum: 1 },
          durationMs: { $sum: "$usage.durationMs" },
          inputTokens: { $sum: "$usage.inputTokens" },
          outputTokens: { $sum: "$usage.outputTokens" },
          totalTokens: { $sum: "$usage.totalTokens" },
        },
      },
      {
        $facet: {
          summary: [
            {
              $group: {
                _id: null,
                responses: { $sum: "$responses" },
                durationMs: { $sum: "$durationMs" },
                inputTokens: { $sum: "$inputTokens" },
                outputTokens: { $sum: "$outputTokens" },
                totalTokens: { $sum: "$totalTokens" },
              },
            },
            { $project: { _id: 0 } },
          ],
          models: [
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
          ],
        },
      },
    ]);

    return res.json({
      data: {
        ...(usage?.summary[0] ?? { responses: 0, durationMs: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 }),
        models: usage?.models ?? [],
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
