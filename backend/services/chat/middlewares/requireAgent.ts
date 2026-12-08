import { timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";

export const requireAgent: RequestHandler = (req, res, next) => {
  const credential = req.get("X-Agent-Write-Secret");
  if (!credential) {
    res.status(403).json({ message: "Agent authorization required" });
    return;
  }

  const secret = process.env.AGENT_CHAT_WRITE_SECRET;
  if (!secret) {
    res.status(503).json({ message: "Agent message writes are unavailable" });
    return;
  }

  const supplied = Buffer.from(credential);
  const expected = Buffer.from(secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    res.status(403).json({ message: "Agent authorization required" });
    return;
  }
  next();
};
