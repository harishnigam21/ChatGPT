import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import redisConnect from "./config/connect";
import { connectDB } from "./config/db";
import cookieParser from "cookie-parser";
import chatRouter from "./routes/Chat";

const app = express();
const PORT = process.env.PORT || 5010;
app.get("/health/ready", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ready });
});
app.use(express.json());
app.use(cookieParser());
app.use("/api/chat", chatRouter);
const server = app.listen(PORT, () => {
  console.log(`Chat Server is running on port ${PORT}`);
  connectDB();
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => {
      redisConnect.disconnect();
      void mongoose.disconnect();
    });
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  });
}
