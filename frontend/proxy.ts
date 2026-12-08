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
  const refreshToken = request.cookies.get("jwt")?.value;
  const backend = process.env.NEXT_PUBLIC_BACKEND_URL;
  if (
    !backend ||
    !refreshToken ||
    !accessTokenNeedsRefresh(request.cookies.get("actk")?.value)
  ) {
    return NextResponse.next();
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
    if (!refreshed.ok) return NextResponse.next();

    const cookies = refreshed.headers.getSetCookie();
    const accessCookie = cookies.find((cookie) => cookie.startsWith("actk="));
    if (!accessCookie) return NextResponse.next();

    // The current render and the browser both need the renewed access token.
    const headers = new Headers(request.headers);
    request.cookies.set("actk", accessCookie.split(";", 1)[0].slice("actk=".length));
    headers.set("cookie", request.cookies.toString());

    const response = NextResponse.next({ request: { headers } });
    for (const cookie of cookies) response.headers.append("Set-Cookie", cookie);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    console.error("Session refresh failed during navigation", error);
    return NextResponse.next();
  }
}

export const config = {
  matcher: ["/", "/((?!api/|_next/|.*\\.).*)"],
};
