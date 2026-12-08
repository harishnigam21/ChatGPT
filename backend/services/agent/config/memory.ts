import redisConnect from "./connect";

export type HistoryMessage = { role: "ai" | "user"; content: string };

const historyKey = (userId: string, chatId: string) => `chat-history:${userId}:${chatId}`;

export async function getMemory(
  userId: string,
  chatId: string,
  loadHistory: () => Promise<HistoryMessage[]>,
) {
  const key = historyKey(userId, chatId);
  try {
    const cached = await redisConnect.get(key);
    if (cached) {
      const history: unknown = JSON.parse(cached);
      if (Array.isArray(history)) return history as HistoryMessage[];
    }
  } catch {
    console.warn("Chat history cache read failed");
  }

  const history = (await loadHistory()).slice(-20);
  try {
    await redisConnect.set(key, JSON.stringify(history), "EX", 24 * 60 * 60);
  } catch {
    console.warn("Chat history cache write failed");
  }
  return history;
}

export async function clearMemory(userId: string, chatId: string) {
  try {
    await redisConnect.del(historyKey(userId, chatId));
  } catch {
    console.warn("Chat history cache invalidation failed");
  }
}
