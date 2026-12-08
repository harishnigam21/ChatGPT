import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";

function cookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: process.env.IN_PRODUCTION !== "false" &&
      (process.env.NODE_ENV === "production" || process.env.IN_PRODUCTION === "true"),
    sameSite: "lax",
    path: "/",
  };
}

function clearLegacyCookies(res: Response, options: CookieOptions) {
  const domain = process.env.TOP_DOMAIN?.trim();
  if (!domain) return;
  res.clearCookie("actk", { ...options, domain });
  res.clearCookie("jwt", { ...options, domain });
}

export function writeSessionCookies(res: Response, access: string, refresh: string) {
  const options = cookieOptions();
  const tokens = [["actk", access], ["jwt", refresh]] as const;
  clearLegacyCookies(res, options);
  for (const [name, token] of tokens) {
    const payload = jwt.decode(token);
    if (!payload || typeof payload === "string" || typeof payload.exp !== "number") {
      throw new Error("Missing session token expiry");
    }
    res.cookie(name, token, { ...options, expires: new Date(payload.exp * 1000) });
  }
}

export function clearSessionCookies(res: Response) {
  const options = cookieOptions();
  clearLegacyCookies(res, options);
  res.clearCookie("actk", options);
  res.clearCookie("jwt", options);
}
