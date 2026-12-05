/** Prompt builders — ported unchanged from lib/prompts.ts. */
const { LANGUAGES } = require("./languages");

function getLanguageDetails(code) {
  const found = LANGUAGES.find((l) => l.code === code);
  if (found) return { name: found.name, native: found.native };
  const fallbackMap = {
    en: { name: "English", native: "English" },
    hi: { name: "Hindi", native: "हिन्दी" },
    bn: { name: "Bengali", native: "বাংলা" },
    mr: { name: "Marathi", native: "मराठी" },
    te: { name: "Telugu", native: "తెలుగు" },
    ta: { name: "Tamil", native: "தமிழ்" },
    gu: { name: "Gujarati", native: "ગુજરાતી" },
    kn: { name: "Kannada", native: "ಕನ್ನಡ" },
  };
  return fallbackMap[code] || { name: code, native: code };
}

function buildTranslatePrompt(text, from, to) {
  const sourceLang = getLanguageDetails(from);
  const targetLang = getLanguageDetails(to);

  return `You are an expert educational translator for Indian school students.
Translate the following text from ${sourceLang.name} (${sourceLang.native}) to ${targetLang.name} (${targetLang.native}).

STRICT RULES:
1. Output ONLY the translated text in ${targetLang.name}'s native script (${targetLang.native}). Do NOT use Roman/Latin transliteration unless the target language is English.
2. Do NOT include any explanations, notes, quotes, labels, or markdown formatting.
3. Preserve the original meaning, tone, formatting (line breaks), and keep standard scientific/mathematical/technical terms accurate and natural for school students.

Text to translate:
${text}`;
}

function buildLessonPrompt(topic, grade, language, question) {
  const lang = getLanguageDetails(language);
  const followUpInstruction = question && question.trim()
    ? `\nThe student also asked a specific follow-up question: "${question.trim()}". Make sure the explanation directly and clearly answers this question while covering the topic.`
    : "";

  return `You are an encouraging, expert school teacher teaching a Grade ${grade} student in ${lang.name} (${lang.native}).

Create a clear, factually accurate lesson on the topic: "${topic}".${followUpInstruction}

STRICT RULES:
1. ALL text values in the JSON MUST be written ONLY in ${lang.name} using its native script (${lang.native}). Do NOT use Roman/Latin script unless the language is English (or for unavoidable standard symbols/formulas like H2O).
2. Adjust vocabulary, sentence length, and depth to match a Grade ${grade} student's comprehension level—use simple, everyday words while keeping scientific, historical, or technical terms accurate.
3. Return ONLY a valid JSON object matching this exact schema:
{
  "explanation": "A clear, engaging 2-3 paragraph explanation of the topic suitable for Grade ${grade}.",
  "keyPoints": [
    "Key takeaway 1",
    "Key takeaway 2",
    "Key takeaway 3",
    "Key takeaway 4"
  ],
  "example": "A relatable, real-world everyday example that helps a Grade ${grade} student understand this concept."
}`;
}

function buildQuizPrompt(topic, grade, language, count) {
  const lang = getLanguageDetails(language);

  return `You are an expert school teacher creating a Grade ${grade} multiple-choice quiz in ${lang.name} (${lang.native}) on the topic: "${topic}".

STRICT RULES:
1. Generate EXACTLY ${count} multiple-choice questions.
2. ALL text values ("q", "options", "explanation") MUST be written ONLY in ${lang.name} using its native script (${lang.native}). Do NOT use Roman/Latin transliteration unless the language is English.
3. Use simple, age-appropriate words for Grade ${grade}, while keeping technical/subject terms factually accurate.
4. Every question MUST have an array of EXACTLY 4 distinct options.
5. "answerIndex" MUST be an integer (0, 1, 2, or 3) corresponding to the single correct option in "options".
6. "explanation" must briefly and clearly explain why the correct answer is right.
7. Return ONLY a valid JSON object matching this exact schema:
{
  "questions": [
    {
      "q": "Question text in ${lang.name} native script",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answerIndex": 0,
      "explanation": "Clear explanation in ${lang.name} native script"
    }
  ]
}`;
}

module.exports = { buildTranslatePrompt, buildLessonPrompt, buildQuizPrompt, getLanguageDetails };
