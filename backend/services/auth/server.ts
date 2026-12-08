import "dotenv/config";

import express from "express";
import mongoose from "mongoose";
import { connectDB } from "./config/db";
import routerAuth from "./routes/Auth";
import cookieParser from "cookie-parser";
import routerUser from "./routes/User";

const app = express();
const PORT = process.env.PORT || 5009;
app.get("/health/ready", (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ready });
});
app.use(express.json());
app.use(cookieParser());

app.use("/api/auth", routerAuth);
app.use("/api/auth", routerUser);

const server = app.listen(PORT, () => {
  console.log(`Auth Server is running on port ${PORT}`);
  connectDB();
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => void mongoose.disconnect());
    setTimeout(() => server.closeAllConnections(), 10_000).unref();
  });
}