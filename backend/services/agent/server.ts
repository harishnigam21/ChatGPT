import "dotenv/config";

import express from "express";
import cookieParser from "cookie-parser";
import redisConnect from "./config/connect";
import agentRouter from "./routes/Agent";

const app = express();
const PORT = process.env.PORT || 5011;
app.get("/health/ready", (_req, res) => {
  const provider = (process.env.AI_PROVIDER || "cloud").trim().toLowerCase();
  const modelReady = Boolean(process.env.GROQ_API_KEY) || provider === "ollama" || provider === "mock";
  const ready = Boolean(process.env.CHAT_SERVER && process.env.AUTH_SERVER &&
    process.env.AGENT_CHAT_WRITE_SECRET && modelReady);
  res.status(ready ? 200 : 503).json({ ready });
});
app.use(express.json());
app.use(cookieParser());
app.use("/api/agent", agentRouter);
const server = app.listen(PORT, () => {
  console.log(`Agent Server is running on port ${PORT}`);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => redisConnect.disconnect());
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  });
}
