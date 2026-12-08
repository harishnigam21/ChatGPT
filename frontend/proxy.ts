import { NextRequest, NextResponse } from "next/server";

function accessTokenNeedsRefresh(token: string | undefined) {
  if (!token) return true;

  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
    return typeof payload.exp !== "number" || payload.exp <= Date.now() / 1000 + 30;
  } catch {
    return true;
  }
}

export async function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.delete("x-app-refresh-unavailable");
  const proceed = () => NextResponse.next({ request: { headers } });
  const unavailable = () => {
    headers.set("x-app-refresh-unavailable", "1");
    return proceed();
  };
  const refreshToken = request.cookies.get("jwt")?.value;
  const backend = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (
    !backend ||
    !refreshToken ||
    !accessTokenNeedsRefresh(request.cookies.get("actk")?.value)
  ) {
    return proceed();
  }

  try {
    const refreshed = await fetch(`${backend}/api/auth/refresh`, {
      method: "POST",
      headers: {
        Cookie: `jwt=${encodeURIComponent(refreshToken)}`,
        "X-Session-Refresh": "1",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!refreshed.ok) return refreshed.status === 401 ? proceed() : unavailable();

    const cookies = refreshed.headers.getSetCookie();
    const accessCookie = cookies.findLast((cookie) => cookie.startsWith("actk="));
    if (!accessCookie) return unavailable();

    // The current render and the browser both need the renewed access token.
    request.cookies.set("actk", accessCookie.split(";", 1)[0].slice("actk=".length));
    headers.set("cookie", request.cookies.toString());

    const response = NextResponse.next({ request: { headers } });
    for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    console.error("Session refresh failed during navigation", error);
    return unavailable();
  }
}

export const config = {
  matcher: ["/", "/((?!api/|_next/|.*\\.).*)"],
};
