import redisConnect from "./connect";

export type HistoryMessage = { role: "ai" | "user"; content: string };

const historyKey = (userId: string, chatId: string) => `chat-history:${userId}:${chatId}`;

function boundedHistory(history: HistoryMessage[]) {
  let remaining = 16_000;
  const result: HistoryMessage[] = [];
  for (const message of history.slice(-20).reverse()) {
    if (!remaining) break;
    const content = message.content.slice(0, remaining);
    result.unshift({ role: message.role, content });
    remaining -= content.length;
  }
  return result;
}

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
        return boundedHistory(value.history);
      }
    }
  } catch {
    console.warn("Chat history cache read failed");
  }

  const history = boundedHistory(await loadHistory());
  try {
    await redisConnect.set(key, JSON.stringify({ version, history }), "EX", 24 * 60 * 60);
  } catch {
    console.warn("Chat history cache write failed");
  }
  return history;
}
