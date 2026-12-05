const { getKeys, withKeys } = require("../keyPool");
const { LANG_NAMES } = require("../sarvamChat");

const MAP = {
  en: "en-IN", hi: "hi-IN", bn: "bn-IN", mr: "mr-IN",
  te: "te-IN", ta: "ta-IN", gu: "gu-IN", kn: "kn-IN",
};

async function sarvamTranslate(text, from, to, key) {
  const res = await fetch("https://api.sarvam.ai/translate", {
    method: "POST",
    signal: AbortSignal.timeout(25000),
    headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      input: text,
      source_language_code: MAP[from],
      target_language_code: MAP[to],
      model: "sarvam-translate:v1",
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.translated_text) {
    throw new Error((data && data.error && data.error.message) || "Sarvam error");
  }
  return data.translated_text;
}

async function geminiTranslate(text, from, to, key) {
  const prompt = `Translate from ${LANG_NAMES[from]} to ${LANG_NAMES[to]}. Use the native script of ${LANG_NAMES[to]}. Return ONLY the translation, nothing else.\n\n${text}`;
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent?key=${key}`,
    {
      method: "POST",
      signal: AbortSignal.timeout(25000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    }
  );
  const data = await res.json();
  const cand = data.candidates && data.candidates[0];
  const part = cand && cand.content && cand.content.parts && cand.content.parts[0];
  const out = part && part.text;
  if (!res.ok || !out) throw new Error((data && data.error && data.error.message) || "Gemini error");
  return String(out).trim();
}

const cache = new Map();

module.exports = async function translate({ text, from, to }) {
  try {
    if (!text || !MAP[from] || !MAP[to]) {
      return { status: 500, error: "Invalid input" };
    }
    if (from === to) return { translated: text };

    const ck = `${from}|${to}|${text}`;
    const hit = cache.get(ck);
    if (hit) return { translated: hit };

    let translated;
    try {
      translated = await withKeys(getKeys("SARVAM_KEYS", "SARVAM_API_KEY"), (k) =>
        sarvamTranslate(text, from, to, k)
      );
    } catch {
      translated = await withKeys(getKeys("GEMINI_KEYS", "GEMINI_API_KEY"), (k) =>
        geminiTranslate(text, from, to, k)
      );
    }
    cache.set(ck, translated);
    return { translated };
  } catch (e) {
    return { status: 500, error: e instanceof Error ? e.message : "Translation failed" };
  }
};
