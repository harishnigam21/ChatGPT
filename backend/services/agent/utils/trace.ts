type TraceFields = Record<string, unknown>;

export function trace(event: string, fields: TraceFields = {}) {
  console.info("[agent-trace]", {
    event,
    at: new Date().toISOString(),
    ...fields,
  });
}

export function traceError(event: string, error: unknown, fields: TraceFields = {}) {
  const value = error instanceof Error ? error : new Error(String(error));
  trace(event, {
    ...fields,
    error: value.message,
    code: (error as { code?: unknown } | null)?.code,
  });
}

export function elapsedMs(started: number) {
  return Math.round(performance.now() - started);
}
