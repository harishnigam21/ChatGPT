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
    console.warn(`${label} failed; retrying with fast model`, error instanceof Error ? error.message : error);
    return fallback();
  }
}
