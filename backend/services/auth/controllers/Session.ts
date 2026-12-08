import { randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { isValidObjectId } from "mongoose";
import User from "../models/User";
import { getServerError } from "../utils/serverError";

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
    ).select("+refreshToken");

    // Concurrent requests can reuse the result of the same rotation briefly.
    const session = rotated ?? await User.findOne({
      _id: decoded.id,
      previousRefreshToken: credential,
      previousRefreshUntil: { $gt: now },
    }).select("+refreshToken");

    if (!session?.refreshToken) {
      return res.status(401).json({ message: "Session expired" });
    }

    const accessToken = jwt.sign(
      { id: decoded.id },
      process.env.ACCESS_TOKEN_KEY as string,
      { expiresIn: "1d" },
    );
    const secure = process.env.IN_PRODUCTION === "true";
    const cookieOptions = {
      httpOnly: true,
      secure,
      sameSite: secure ? "none" as const : "lax" as const,
      domain: process.env.TOP_DOMAIN,
      path: "/",
    };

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
