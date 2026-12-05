/**
 * Key pool with a 60s cooldown per key, so one exhausted key does not break
 * the request. Same behaviour as the original lib/keyPool.ts.
 */
const cooldown = new Map();

function getKeys(...envNames) {
  const all = envNames
    .flatMap((n) => (process.env[n] || "").split(","))
    .map((k) => k.trim())
    .filter(Boolean);
  return Array.from(new Set(all));
}

async function withKeys(keys, fn) {
  const now = Date.now();
  const ready = keys.filter((k) => (cooldown.get(k) || 0) <= now);
  const resting = keys.filter((k) => (cooldown.get(k) || 0) > now);
  let last = new Error("No API keys configured");
  for (const k of [...ready, ...resting]) {
    try {
      return await fn(k);
    } catch (e) {
      cooldown.set(k, Date.now() + 60_000);
      last = e;
    }
  }
  throw last;
}

module.exports = { getKeys, withKeys };
