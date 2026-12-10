import { trace, traceError } from "./trace";

type ModelInvokeOptions<T> = {
  primary: () => Promise<T>;
  fallback: () => Promise<T>;
  enabled: boolean;
  label: string;
  primaryModel?: { provider: string; model: string };
  fallbackModel?: { provider: string; model: string };
  onFallback?: () => void;
};

/** Runs a selected provider and optionally retries text-only requests on Fast. */
export async function invokeWithFallback<T>({
  primary,
  fallback,
  enabled,
  label,
  primaryModel,
  fallbackModel,
  onFallback,
}: ModelInvokeOptions<T>) {
  try {
    return await primary();
  } catch (error) {
    if (!enabled) throw error;
    onFallback?.();
    trace("model.fallback", {
      label,
      from: primaryModel,
      to: fallbackModel,
      reason: error instanceof Error ? error.message : String(error),
    });
    try {
      const response = await fallback();
      trace("model.fallback.complete", { label, provider: fallbackModel?.provider, model: fallbackModel?.model });
      return response;
    } catch (fallbackError) {
      traceError("model.fallback.error", fallbackError, { label });
      throw fallbackError;
    }
  }
}
