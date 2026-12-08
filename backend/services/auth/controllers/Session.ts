import { randomUUID } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { isValidObjectId } from "mongoose";
import User from "../models/User";
import { getServerError } from "../utils/serverError";

function sessionCookieOptions(): CookieOptions {
  const secure = process.env.IN_PRODUCTION === "true";
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? "none" : "lax",
    domain: process.env.TOP_DOMAIN,
    path: "/",
  };
}

export async function refreshSession(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (req.get("X-Session-Refresh") !== "1") {
    return res.status(403).json({ message: "Invalid refresh request" });
  }

  const credential: unknown = req.cookies.jwt;
  if (typeof credential !== "string") {
    return res.status(401).json({ message: "Session expired" });
  }

  try {
    const decoded = jwt.verify(credential, process.env.REFRESH_TOKEN_KEY as string, {
      algorithms: ["HS256"],
    });
    if (
      typeof decoded === "string" ||
      typeof decoded.id !== "string" ||
      !isValidObjectId(decoded.id) ||
      typeof decoded.exp !== "number"
    ) {
      return res.status(401).json({ message: "Session expired" });
    }

    const now = new Date();
    const nextCredential = jwt.sign(
      { id: decoded.id, exp: decoded.exp },
      process.env.REFRESH_TOKEN_KEY as string,
      { jwtid: randomUUID() },
    );
    const rotated = await User.findOneAndUpdate(
      { _id: decoded.id, refreshToken: credential },
      {
        $set: {
          refreshToken: nextCredential,
          previousRefreshToken: credential,
          previousRefreshUntil: new Date(now.getTime() + 10_000),
        },
      },
      { returnDocument: "after" },
    ).select("+refreshToken +sessionId");

    // Concurrent requests can reuse the result of the same rotation briefly.
    const session = rotated ?? await User.findOne({
      _id: decoded.id,
      previousRefreshToken: credential,
      previousRefreshUntil: { $gt: now },
    }).select("+refreshToken +sessionId");

    if (!session?.refreshToken) {
      return res.status(401).json({ message: "Session expired" });
    }

    const accessToken = jwt.sign(
      { id: decoded.id, sessionId: session.sessionId },
      process.env.ACCESS_TOKEN_KEY as string,
      { expiresIn: "1d" },
    );
    const cookieOptions = sessionCookieOptions();
    res.cookie("actk", accessToken, { ...cookieOptions, maxAge: 86_400_000 });
    res.cookie("jwt", session.refreshToken, {
      ...cookieOptions,
      expires: new Date(decoded.exp * 1000),
    });
    return res.status(204).end();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ message: "Session expired" });
    }
    return getServerError(res, error, "Session refresh");
  }
}

function readLogoutCredential(value: unknown, secret: string | undefined) {
  if (typeof value !== "string" || !secret) return null;

  try {
    const claims = jwt.verify(value, secret, {
      algorithms: ["HS256"],
      ignoreExpiration: true,
    });
    if (typeof claims !== "string" && typeof claims.id === "string" && isValidObjectId(claims.id)) {
      return claims;
    }
    return null;
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) return null;
    throw error;
  }
}

export async function logoutSession(req: Request, res: Response) {
  res.set("Cache-Control", "no-store");
  if (req.get("X-Session-Request") !== "1") {
    return res.status(403).json({ message: "Invalid sign-out request" });
  }

  try {
    const refresh = readLogoutCredential(req.cookies.jwt, process.env.REFRESH_TOKEN_KEY);
    const access = readLogoutCredential(req.cookies.actk, process.env.ACCESS_TOKEN_KEY);
    const matches = [];

    if (refresh) {
      matches.push(
        { _id: refresh.id, refreshToken: req.cookies.jwt },
        { _id: refresh.id, previousRefreshToken: req.cookies.jwt },
      );
    }
    if (access && typeof access.sessionId === "string") {
      matches.push({ _id: access.id, sessionId: access.sessionId });
    }
    if (matches.length > 0) {
      await User.updateOne(
        { $or: matches },
        {
          $set: { refreshToken: "" },
          $unset: { sessionId: "", previousRefreshToken: "", previousRefreshUntil: "" },
        },
      );
    }
    res.clearCookie("actk", sessionCookieOptions());
    res.clearCookie("jwt", sessionCookieOptions());
    return res.status(204).end();
  } catch (error) {
    return getServerError(res, error, "Session logout");
  }
}
