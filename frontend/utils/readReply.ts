export async function readReply<T>(
  response: Response,
  onDelta?: (delta: string) => void,
  onPhase?: (phase: "thinking" | "generating-image" | "saving") => void,
): Promise<T> {
  if (!response.body) throw new Error("The reply stream was empty.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result: T | undefined;

  function readLine(line: string) {
    if (!line.trim()) return;
    const event = JSON.parse(line);
    if (typeof event.error === "string") {
      throw new ReplyStreamError(
        event.error,
        typeof event.status === "number" ? event.status : undefined,
        typeof event.code === "string" ? event.code : undefined,
        event.retryable !== false,
        typeof event.retryAfterSeconds === "number" ? event.retryAfterSeconds : undefined,
      );
    }
    if (typeof event.delta === "string") onDelta?.(event.delta);
    if (event.phase === "thinking" || event.phase === "generating-image" || event.phase === "saving") onPhase?.(event.phase);
    if (Array.isArray(event.data)) result = event as T;
  }

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newline = buffer.indexOf("\n");
      while (newline !== -1) {
        readLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
      if (buffer.length > 2_000_000) throw new Error("The reply exceeded the response limit.");
    }
    readLine(buffer + decoder.decode());
    if (!result) throw new ReplyStreamError("The reply was interrupted. Please retry.", 502, "reply_interrupted");
    return result;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
export class ReplyStreamError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryable: boolean;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status = 502,
    code?: string,
    retryable = true,
    retryAfterSeconds?: number,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryable = retryable;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
