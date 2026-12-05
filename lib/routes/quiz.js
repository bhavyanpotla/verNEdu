const { askSarvamJSON, LANG_NAMES } = require("../sarvamChat");

module.exports = async function quiz({ topic, grade, language, count }) {
  try {
    const n = Math.min(Math.max(Number(count) || 5, 1), 10);
    if (!topic || !LANG_NAMES[language]) {
      return { status: 500, error: "Invalid input" };
    }
    const lang = LANG_NAMES[language];
    const prompt = `Create exactly ${n} multiple-choice questions on "${topic}" for a Grade ${grade} student.
Write everything in ${lang}, in its native script. Keep wording simple. Each question must have exactly 4 options and one correct answer.
Return ONLY this JSON:
{"questions": [{"q": "string", "options": ["string","string","string","string"], "answerIndex": 0, "explanation": "string"}]}
answerIndex is the 0-based index (0 to 3) of the correct option.`;

    const out = await askSarvamJSON(prompt);
    const questions = (Array.isArray(out.questions) ? out.questions : [])
      .filter((q) => q && Array.isArray(q.options) && q.options.length === 4)
      .slice(0, n)
      .map((q) => ({
        q: String(q.q),
        options: q.options.map(String),
        answerIndex: Math.min(Math.max(Number(q.answerIndex) || 0, 0), 3),
        explanation: String(q.explanation || ""),
      }));

    if (questions.length === 0) throw new Error("No valid questions generated. Try again.");
    return { questions };
  } catch (e) {
    return { status: 500, error: e instanceof Error ? e.message : "Quiz failed" };
  }
};
