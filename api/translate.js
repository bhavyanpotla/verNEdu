/**
 * Vercel serverless adapter for /api/translate.
 * The request logic lives in lib/routes/translate.js and is shared with
 * server.js and the Netlify function.
 */
const route = require("../lib/routes/translate");

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body || "{}");
    } catch {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }
  }
  try {
    const result = (await route(body || {})) || {};
    const { status = 200, ...payload } = result;
    res.status(status).json(payload);
  } catch (e) {
    res.status(500).json({ error: e instanceof Error ? e.message : "Request failed" });
  }
};
