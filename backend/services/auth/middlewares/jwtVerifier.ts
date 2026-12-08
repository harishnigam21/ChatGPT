import type { NextFunction, Response } from "express";
import { isObjectIdOrHexString } from "mongoose";
import jwt from "jsonwebtoken";
import User from "../models/User";
import type { AuthRequest } from "../types/AuthRequest";
import { profileFields, publicProfile } from "../utils/publicProfile";

export default async function jwtVerifier(req: AuthRequest, res: Response, next: NextFunction) {
  const [scheme, token] = req.get("Authorization")?.split(" ") ?? [];
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Authentication required", issue: "not authenticated" });
  }

  try {
    const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_KEY as string, { algorithms: ["HS256"] });
    if (typeof decoded === "string" || typeof decoded.id !== "string" || !isObjectIdOrHexString(decoded.id) ||
        (decoded.sessionId !== undefined && typeof decoded.sessionId !== "string")) {
      return res.status(401).json({ message: "Invalid session", issue: "invalid token" });
    }

    const user = await User.findOne({
      _id: decoded.id,
      sessionId: decoded.sessionId ?? { $exists: false },
      refreshToken: { $exists: true, $nin: ["", null] },
    }).select(profileFields).lean();
    if (!user) return res.status(401).json({ message: "Session expired", issue: "not authenticated" });

    req.user = publicProfile(user);
    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      return res.status(401).json({ message: "Session expired", issue: "token expired" });
    }
    if (error instanceof jwt.JsonWebTokenError) {
      return res.status(401).json({ message: "Invalid session", issue: "invalid token" });
    }
    console.error("Session lookup failed", error);
    return res.status(500).json({ message: "Internal Server Error" });
  }
}
