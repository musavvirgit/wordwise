import "./word.js";
export const DEFAULTS = {provider: "free", translations: true, language: "all"};
// Both AI providers must return this same small response contract.
export const AI_RESPONSE_SCHEMA = Object.freeze({
  type: "object",
  additionalProperties: false,
  required: ["meaning", "sentences"],
  properties: {
    meaning: {type: "string", minLength: 1},
    sentences: {type: "array", minItems: 2, maxItems: 2, items: {type: "string", minLength: 1}}
  }
});
export function parseAIResponse(raw) {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("AI returned an empty response.");
  const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  let value;
  try { value = JSON.parse(cleaned); } catch { throw new Error("AI returned invalid JSON."); }
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("AI response must be a JSON object.");
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== "meaning" || keys[1] !== "sentences") throw new Error("AI response has unexpected fields.");
  if (typeof value.meaning !== "string" || !value.meaning.trim()) throw new Error("AI meaning is missing.");
  if (!Array.isArray(value.sentences) || value.sentences.length !== 2 || value.sentences.some(sentence => typeof sentence !== "string" || !sentence.trim())) throw new Error("AI response must contain exactly two sample sentences.");
  return {meaning: value.meaning.trim(), sentences: value.sentences.map(sentence => sentence.trim())};
}
export function settingsOf(value = {}) {
  const legacy = ["gemini","deepseek"].includes(value.aiProvider) ? value.aiProvider : (value.aiMeaning ? "gemini" : "none");
  return {provider:value.provider === "dev" ? "dev" : "free", translations:value.translations !== false, language:typeof value.language === "string" ? value.language : "all",
    aiDictionary:typeof value.aiDictionary === "boolean" ? value.aiDictionary : legacy !== "none",
    geminiEnabled:typeof value.geminiEnabled === "boolean" ? value.geminiEnabled : legacy === "gemini",
    deepseekEnabled:typeof value.deepseekEnabled === "boolean" ? value.deepseekEnabled : legacy === "deepseek",
    geminiKey:typeof value.geminiKey === "string" ? value.geminiKey : "", fireworksKey:typeof value.fireworksKey === "string" ? value.fireworksKey : ""};
}
export const cleanWord = globalThis.WordwiseText.cleanWord;
export function requestURL(word, settings) {
  const s = settingsOf(settings), w = encodeURIComponent(cleanWord(word));
  return s.provider === "dev" ? `https://api.dictionaryapi.dev/api/v2/entries/en/${w}` : `https://freedictionaryapi.com/api/v1/entries/en/${w}?translations=${s.translations}`;
}
export function normalize(data, provider, word) {
  const result = {word, phonetic: "", meanings: [], sources: []};
  if (provider === "dev") {
    if (!Array.isArray(data)) throw new Error("The provider returned an unexpected response.");
    for (const entry of data) {
      result.word = entry.word || word;
      result.phonetic ||= entry.phonetic || entry.phonetics?.find(p => p.text)?.text || "";
      for (const meaning of entry.meanings || []) result.meanings.push({part: meaning.partOfSpeech, senses: (meaning.definitions || []).map(d => ({definition: d.definition, examples: d.example ? [d.example] : [], translations: []}))});
      for (const url of entry.sourceUrls || []) result.sources.push({url, license: entry.license});
    }
  } else {
    if (!Array.isArray(data?.entries)) throw new Error("The provider returned an unexpected response.");
    result.word = data.word || word;
    const flatten = (senses, depth = 0) => depth > 10 ? [] : senses.flatMap(s => [{definition: s.definition, examples: s.examples || [], translations: (s.translations || []).filter(t => t.language?.code && typeof t.word === "string")}, ...flatten(s.subsenses || [], depth + 1)]);
    for (const entry of data.entries.filter(e => e.language?.code === "en")) {
      result.phonetic ||= entry.pronunciations?.find(p => p.text)?.text || "";
      result.meanings.push({part: entry.partOfSpeech, senses: flatten(entry.senses || [])});
    }
    if (data.source) result.sources.push(data.source);
  }
  if (!result.meanings.some(m => m.senses.length)) throw new Error("No English definitions were found for this word.");
  result.sources = result.sources.filter((s, i, a) => a.findIndex(x => x.url === s.url) === i);
  return result;
}
export async function fetchDefinition(word, settings, fetcher = fetch) {
  const s = settingsOf(settings), response = await fetcher(requestURL(word, s), {signal: AbortSignal.timeout(15000), credentials: "omit", referrerPolicy: "no-referrer"});
  if (response.status === 404) throw new Error("Word not found. Try another spelling or switch providers.");
  if (response.status === 429) throw new Error("The dictionary is busy. Please wait a moment and try again.");
  if (!response.ok) throw new Error(`Dictionary service unavailable (${response.status}). Try again later.`);
  return normalize(await response.json(), s.provider, cleanWord(word));
}
