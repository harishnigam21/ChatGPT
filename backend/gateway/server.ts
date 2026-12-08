import "dotenv/config";

import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import corsOptions from "./config/cors";
import { whitelist } from "./config/whitelist";
import cookieParser from "cookie-parser";
import jwtVerifier from "./middlewares/jwtVerifier";
import { eProxy } from "./utils/eProxy";

const app = express();
const PORT = process.env.PORT || 5008;
app.use(express.json());
app.use(cookieParser());
app.use("/api", (req, res, next) => {
  delete req.headers["x-agent-write-secret"];
  const origin = req.get("Origin");
  if (origin && !whitelist.includes(origin)) {
    res.status(403).json({ message: "Origin is not allowed" });
    return;
  }
  next();
});
app.use(cors(corsOptions));

// gateways
// auth and user
app.use(
  "/api/auth/user",
  jwtVerifier,
  eProxy(process.env.AUTH_SERVER as string, "/api/auth/user"),
);
app.use("/api/auth", eProxy(process.env.AUTH_SERVER as string, "/api/auth"));

//chat
app.use(
  "/api/chat",
  jwtVerifier,
  eProxy(process.env.CHAT_SERVER as string, "/api/chat"),
);

//agent
app.use(
  "/api/agent",
  jwtVerifier,
  eProxy(process.env.AGENT_SERVER as string, "/api/agent"),
);

app.use("/api", (_req, res) => {
  res.status(404).json({ message: "API route not found" });
});

const handleApiError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error.type === "entity.parse.failed") {
    res.status(400).json({ message: "Invalid JSON request" });
    return;
  }
  console.error("Gateway request failed", error.message);
  res.status(502).json({ message: "Upstream service unavailable" });
};
app.use(handleApiError);

app.listen(PORT, () => {
  console.log(`Gateway is running on port ${PORT}`);
});
