/**
 * Netlify function for /api/translate.
 * The request logic lives in lib/routes/translate.js and is shared with
 * server.js and the Vercel handler.
 */
const route = require("../../lib/routes/translate");

const JSON_HEADERS = { "Content-Type": "application/json; charset=utf-8" };

exports.handler = async function (event) {
  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers: JSON_HEADERS, body: JSON.stringify({ error: "Method not allowed" }) };
  }

  let body = {};
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, headers: JSON_HEADERS, body: JSON.stringify({ error: "Invalid JSON body" }) };
  }

  try {
    const result = (await route(body)) || {};
    const { status = 200, ...payload } = result;
    return { statusCode: status, headers: JSON_HEADERS, body: JSON.stringify(payload) };
  } catch (e) {
    return {
      statusCode: 500,
      headers: JSON_HEADERS,
      body: JSON.stringify({ error: e instanceof Error ? e.message : "Request failed" }),
    };
  }
};
