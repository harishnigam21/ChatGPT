import Redis from "ioredis";

const redisUrl = process.env.REDIS_URL;

if (!redisUrl) {
  throw new Error("REDIS_URL environment variable is not defined");
}

const redisConnect = new Redis(redisUrl, { commandTimeout: 1000, maxRetriesPerRequest: 0, enableOfflineQueue: false });

redisConnect.on("connect", () => {
  console.log("redis connected");
});

export default redisConnect;
