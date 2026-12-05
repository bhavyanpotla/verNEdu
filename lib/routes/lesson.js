const { askSarvamJSON, LANG_NAMES } = require("../sarvamChat");

module.exports = async function lesson({ topic, grade, language, question }) {
  try {
    if (!topic || !LANG_NAMES[language]) {
      return { status: 500, error: "Invalid input" };
    }
    const lang = LANG_NAMES[language];
    const prompt = `You are a friendly school teacher. Teach the topic "${topic}" to a Grade ${grade} student.
Write EVERYTHING in ${lang}, in its native script (no transliteration). Use simple words suited to Grade ${grade}. Be factually correct. Keep technical terms accurate (add the English term in brackets if there is no common word).
${question ? `The student also asks: "${question}". Answer it in the explanation.` : ""}
Return ONLY this JSON:
{"explanation": "string (3-5 short paragraphs)", "keyPoints": ["string", "string", "string", "string"], "example": "string (one real-life example)"}`;

    const out = await askSarvamJSON(prompt);
    return {
      explanation: String(out.explanation || ""),
      keyPoints: Array.isArray(out.keyPoints) ? out.keyPoints.map(String) : [],
      example: String(out.example || ""),
    };
  } catch (e) {
    return { status: 500, error: e instanceof Error ? e.message : "Lesson failed" };
  }
};
