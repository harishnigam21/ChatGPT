import "dotenv/config";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";

import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import corsOptions from "./config/cors";
import { whitelist } from "./config/whitelist";
import cookieParser from "cookie-parser";
import jwtVerifier from "./middlewares/jwtVerifier";
import { eProxy } from "./utils/eProxy";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { WebSocket, WebSocketServer } from "ws";
import redisConnect from "./config/connect";

const app = express();
const PORT = process.env.PORT || 5008;
app.get("/health/ready", async (_req, res) => {
  const services = [process.env.AUTH_SERVER, process.env.CHAT_SERVER, process.env.AGENT_SERVER];
  const checks = await Promise.all(services.map(async (url) => {
    try {
      return Boolean(url && (await fetch(`${url}/health/ready`, {
        signal: AbortSignal.timeout(1500),
      })).ok);
    } catch {
      return false;
    }
  }));
  const ready = checks.every(Boolean);
  res.status(ready ? 200 : 503).json({ ready });
});
app.use("/api", (req, res, next) => {
  const requestId = randomUUID();
  const started = performance.now();
  req.headers["x-request-id"] = requestId;
  res.setHeader("X-Request-Id", requestId);
  res.once("finish", () => {
    console.info("API request", {
      requestId, method: req.method, status: res.statusCode,
      durationMs: Math.round(performance.now() - started),
    });
  });
  next();
});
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

app.get("/api/realtime-ticket", jwtVerifier, (req, res) => {
  try {
    const token = req.headers.authorization?.split(" ")[1];
    const payload = token ? jwt.verify(token, process.env.ACCESS_TOKEN_KEY as string) as JwtPayload : null;
    if (!payload?.id || typeof payload.id !== "string") {
      return res.status(401).json({ message: "Authentication required" });
    }
    const ticket = jwt.sign({ id: payload.id, type: "realtime" }, process.env.ACCESS_TOKEN_KEY as string, { expiresIn: "60s" });
    return res.json({ data: { ticket } });
  } catch {
    return res.status(401).json({ message: "Realtime authentication failed" });
  }
});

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

const server = createServer(app);
const webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 });
const clients = new Map<string, Set<WebSocket>>();

function parseCookie(header: string | undefined, name: string) {
  const value = header?.split(";").map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : undefined;
}

function rejectUpgrade(socket: import("node:stream").Duplex, status: number, message: string) {
  socket.write(`HTTP/1.1 ${status} ${message}\r\nConnection: close\r\n\r\n`);
  socket.destroy();
}

function addClient(userId: string, socket: WebSocket) {
  const current = clients.get(userId) ?? new Set<WebSocket>();
  current.add(socket);
  clients.set(userId, current);
  socket.once("close", () => {
    current.delete(socket);
    if (!current.size) clients.delete(userId);
  });
}

webSocketServer.on("connection", (socket, request: IncomingMessage) => {
  const userId = (request as IncomingMessage & { realtimeUserId?: string }).realtimeUserId;
  if (!userId) {
    socket.close(1008, "Authentication required");
    return;
  }
  addClient(userId, socket);
  socket.send(JSON.stringify({ type: "ready" }));
});

server.on("upgrade", (request, socket, head) => {
  let url: URL;
  try {
    url = new URL(request.url ?? "/", `http://${request.headers.host ?? "localhost"}`);
  } catch {
    rejectUpgrade(socket, 400, "Bad Request");
    return;
  }
  if (url.pathname !== "/realtime") {
    rejectUpgrade(socket, 404, "Not Found");
    return;
  }
  const origin = request.headers.origin;
  if (origin && !whitelist.includes(origin)) {
    rejectUpgrade(socket, 403, "Forbidden");
    return;
  }
  try {
    const ticket = url.searchParams.get("ticket");
    const cookieToken = parseCookie(request.headers.cookie, "actk");
    const token = ticket || cookieToken;
    const payload = token ? jwt.verify(token, process.env.ACCESS_TOKEN_KEY as string) as JwtPayload : null;
    if (!payload?.id || typeof payload.id !== "string" || (ticket && payload.type !== "realtime")) {
      rejectUpgrade(socket, 401, "Unauthorized");
      return;
    }
    (request as IncomingMessage & { realtimeUserId?: string }).realtimeUserId = payload.id;
    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      webSocketServer.emit("connection", client, request);
    });
  } catch {
    rejectUpgrade(socket, 401, "Unauthorized");
  }
});

const redisSubscriber = redisConnect.duplicate();
redisSubscriber.on("error", (error) => console.warn("Realtime Redis subscriber error", error.message));
void redisSubscriber.subscribe("chat:realtime").catch((error) => console.warn("Realtime Redis subscription failed", error));
redisSubscriber.on("message", (_channel, raw) => {
  let event: { userId?: string };
  try { event = JSON.parse(raw) as { userId?: string }; } catch { return; }
  if (!event.userId) return;
  const recipients = clients.get(event.userId);
  if (!recipients) return;
  const payload = JSON.stringify(event);
  for (const client of recipients) {
    if (client.readyState === WebSocket.OPEN) client.send(payload);
  }
});

server.listen(PORT, () => {
  console.log(`Gateway is running on port ${PORT}`);
});
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    webSocketServer.close();
    void redisSubscriber.quit();
    server.close(() => undefined);
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  });
}
