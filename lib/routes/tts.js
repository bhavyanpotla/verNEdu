const { getKeys, withKeys } = require("../keyPool");

const MAP = {
  en: "en-IN", hi: "hi-IN", bn: "bn-IN", mr: "mr-IN",
  te: "te-IN", ta: "ta-IN", gu: "gu-IN", kn: "kn-IN",
};

async function tts(text, code, key) {
  for (const field of ["target_language_code", "language_code"]) {
    const res = await fetch("https://api.sarvam.ai/text-to-speech", {
      method: "POST",
      signal: AbortSignal.timeout(30000),
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        [field]: code,
        speaker: "shubh",
        model: "bulbul:v3",
      }),
    });
    const data = await res.json();
    if (res.ok && data.audios && data.audios.length) return data.audios.join("");
    if (res.status !== 400 && res.status !== 422) {
      throw new Error((data && data.error && data.error.message) || "TTS error");
    }
  }
  throw new Error("TTS rejected the request");
}

module.exports = async function handler({ text, lang }) {
  try {
    if (!text || !MAP[lang]) return { status: 500, error: "Invalid input" };
    const audio = await withKeys(getKeys("SARVAM_KEYS", "SARVAM_API_KEY"), (k) =>
      tts(String(text).slice(0, 2000), MAP[lang], k)
    );
    return { audio };
  } catch (e) {
    return { status: 500, error: e instanceof Error ? e.message : "TTS failed" };
  }
};
