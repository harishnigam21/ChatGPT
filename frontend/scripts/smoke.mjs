import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

const frontend = process.env.SMOKE_FRONTEND_URL ?? "http://localhost:3000";
const gateway = process.env.SMOKE_GATEWAY_URL ?? "http://localhost:5008";

async function request(url, init) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(12_000) });
}

const timings = [];
for (let attempt = 0; attempt < 10; attempt++) {
  const start = performance.now();
  const response = await request(frontend);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Continue with Google/);
  timings.push(performance.now() - start);
}
const cold = timings.shift();
timings.sort((a, b) => a - b);
const percentile = (fraction) => timings[Math.ceil(fraction * timings.length) - 1];
console.log("Signed-out SSR home response", {
  firstMs: Math.round(cold),
  warmP50Ms: Math.round(percentile(0.5)),
  warmP95Ms: Math.round(percentile(0.95)),
});

const stale = await request(frontend, { headers: { Cookie: "actk=stale; jwt=stale" } });
assert.equal(stale.status, 200);
assert.match(await stale.text(), /Your session expired/);

for (const [path, status] of [
  ["/api/auth/user", 401],
  ["/api/chat/recent", 401],
  ["/api/unknown", 404],
]) {
  const response = await request(gateway + path);
  assert.equal(response.status, status);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.ok(response.headers.get("x-request-id"));
}
console.log("Guest, stale-session and API contract checks passed");
