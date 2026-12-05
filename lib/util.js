/** Small shared helpers for the auth + classroom routes. */

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  raw.split(";").forEach((part) => {
    const i = part.indexOf("=");
    if (i === -1) return;
    const k = part.slice(0, i).trim();
    try {
      out[k] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* ignore malformed cookie */
    }
  });
  return out;
}

function isHttps(req) {
  return !!(req.socket && req.socket.encrypted) || req.headers["x-forwarded-proto"] === "https";
}

function cookieHeader(req, name, value, maxAgeSec) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSec}`];
  if (isHttps(req)) parts.push("Secure");
  return parts.join("; ");
}

/** IP behind a proxy (Render, Railway, Fly, nginx …) arrives in X-Forwarded-For. */
function clientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (xff) return String(xff).split(",")[0].trim();
  return (req.socket && req.socket.remoteAddress) || "unknown";
}

/* ---- fixed-window rate limiter (in memory; resets on restart) ---------- */
const buckets = new Map();

/** Returns true if the action is allowed, false if the limit is exceeded. */
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.reset <= now) {
    b = { count: 0, reset: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return b.count <= max;
}

setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (b.reset <= now) buckets.delete(k);
}, 60 * 1000).unref();

module.exports = { parseCookies, cookieHeader, clientIp, rateLimit, isHttps };
