import { trace, traceError } from "./trace";

type ModelInvokeOptions<T> = {
  primary: () => Promise<T>;
  fallback: () => Promise<T>;
  enabled: boolean;
  label: string;
};

/** Runs a selected provider and optionally retries text-only requests on Fast. */
export async function invokeWithFallback<T>({ primary, fallback, enabled, label }: ModelInvokeOptions<T>) {
  try {
    return await primary();
  } catch (error) {
    if (!enabled) throw error;
    trace("model.fallback", { label, reason: error instanceof Error ? error.message : String(error) });
    try {
      const response = await fallback();
      trace("model.fallback.complete", { label });
      return response;
    } catch (fallbackError) {
      traceError("model.fallback.error", fallbackError, { label });
      throw fallbackError;
    }
  }
}
