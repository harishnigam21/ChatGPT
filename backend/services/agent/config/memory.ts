import redisConnect from "./connect";

export type HistoryMessage = { role: "ai" | "user"; content: string };

const historyKey = (userId: string, chatId: string) => `chat-history:${userId}:${chatId}`;

export async function getMemory(
  userId: string,
  chatId: string,
  version: number,
  loadHistory: () => Promise<HistoryMessage[]>,
) {
  const key = historyKey(userId, chatId);
  try {
    const cached = await redisConnect.get(key);
    if (cached) {
      const value = JSON.parse(cached);
      if (value?.version === version && Array.isArray(value.history)) {
        return value.history as HistoryMessage[];
      }
    }
  } catch {
    console.warn("Chat history cache read failed");
  }

  const history = (await loadHistory()).slice(-20);
  try {
    await redisConnect.set(key, JSON.stringify({ version, history }), "EX", 24 * 60 * 60);
  } catch {
    console.warn("Chat history cache write failed");
  }
  return history;
}
