import { cookies } from "next/headers";

export async function serverFetch<T>(
  url: string,
  method?: string,
  body?: unknown,
  customHeaders?: Record<string, string>,
): Promise<{ success: boolean; data: T | null; status: number }> {
  const cookieStore = await cookies();
  const token = cookieStore.get("actk")?.value;
  const headers = new Headers(customHeaders);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (!headers.has("Content-Type") && !(body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }

  let response: Response;
  try {
    response = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/${url}`, {
      method,
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : null,
    });
  } catch (error) {
    console.error("API request failed", { url, error });
    return { success: false, data: null, status: 503 };
  }

  if (!response.ok) {
    return { success: false, data: null, status: response.status };
  }

  try {
    const data: T = await response.json();
    return { success: true, data, status: response.status };
  } catch (error) {
    console.error("Failed to read API response as JSON", { url, error });
    return { success: false, data: null, status: 502 };
  }
}
