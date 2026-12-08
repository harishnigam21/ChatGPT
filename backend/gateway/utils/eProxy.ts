import proxy from "express-http-proxy";

export const eProxy = (target: string, basePath: string) => {
  return proxy(target, {
    timeout: basePath === "/api/agent" ? 90_000 : 10_000,
    proxyReqPathResolver: (req) => {
      return `${basePath}${req.url}`;
    },
  });
};
