import {settingsOf, cleanWord, fetchDefinition, parseAIResponse, AI_RESPONSE_SCHEMA} from "./api.js";
// Bounded, short-lived cache. Only settings are persisted to disk.
const cache = new Map();
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (message?.type === "AI_LOOKUP") {
    (async () => {
      const provider = message.provider === "deepseek" ? "deepseek" : "gemini";
      const key = String(message.apiKey || "").trim(), word = cleanWord(message.word);
      if (!key) throw new Error(`Enter your ${provider === "deepseek" ? "Fireworks" : "Gemini"} API key to use AI meaning.`);
      const providerName = provider === "deepseek" ? "Fireworks" : "Gemini";
      const startedAt = performance.now();
      const metrics = {provider, success:false, validJsonFirstAttempt:false, attempts:0, latencyMs:0, inputTokens:0, outputTokens:0, totalTokens:0, usageReportedAttempts:0};
      const addUsage = payload => {
        const usage = provider === "deepseek" ? payload?.usage : payload?.usageMetadata;
        if (!usage) return;
        const input = Number(provider === "deepseek" ? usage.prompt_tokens : usage.promptTokenCount);
        const output = Number(provider === "deepseek" ? usage.completion_tokens : usage.candidatesTokenCount);
        const total = Number(provider === "deepseek" ? usage.total_tokens : usage.totalTokenCount);
        if ([input, output, total].some(Number.isFinite)) {
          if (Number.isFinite(input)) metrics.inputTokens += input;
          if (Number.isFinite(output)) metrics.outputTokens += output;
          if (Number.isFinite(total)) metrics.totalTokens += total;
          metrics.usageReportedAttempts++;
        }
      };
      const schemaInstruction = `Return JSON only, matching this schema exactly: ${JSON.stringify(AI_RESPONSE_SCHEMA)}. Do not add fields, markdown, or commentary.`;
      try {
        let data, parseError;
        for (let attempt = 1; attempt <= 3; attempt++) {
          metrics.attempts = attempt;
          const retryInstruction = attempt === 1 ? "" : ` Your previous response failed schema validation. This is retry ${attempt} of 3; return only the corrected JSON object.`;
          let response, raw;
          if (provider === "deepseek") {
            response = await fetch("https://api.fireworks.ai/inference/v1/chat/completions", {method:"POST",headers:{"Content-Type":"application/json","Authorization":`Bearer ${key}`},credentials:"omit",referrerPolicy:"no-referrer",body:JSON.stringify({model:"accounts/fireworks/models/deepseek-v4p1-flash-1214",messages:[{role:"system",content:`You are a concise English dictionary assistant. Give the most common meaning of the English word and exactly two natural, different sample sentences. ${schemaInstruction}`},{role:"user",content:`Give the meaning and two sample sentences for the English word: ${word}.${retryInstruction}`}],temperature:0.2,response_format:{type:"json_object"}}),signal:AbortSignal.timeout(30000)});
            if ([400,401,403].includes(response.status)) throw new Error("Fireworks rejected the API key, model, or request. Check your Fireworks key and model access.");
            if (response.status === 429) throw new Error("Fireworks rate limit reached. Try again shortly.");
            if (!response.ok) throw new Error(`Fireworks service unavailable (${response.status}).`);
            const payload = await response.json(); addUsage(payload); raw = payload.choices?.[0]?.message?.content;
          } else {
            response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(key)}`, {method:"POST",headers:{"Content-Type":"application/json"},credentials:"omit",referrerPolicy:"no-referrer",body:JSON.stringify({contents:[{role:"user",parts:[{text:`You are a concise English dictionary assistant. For the English word "${word}", give the most common meaning and exactly two natural, different sample sentences. ${schemaInstruction}${retryInstruction}`}]}],generationConfig:{temperature:0.2,responseMimeType:"application/json"}}),signal:AbortSignal.timeout(30000)});
            if ([400,401,403].includes(response.status)) throw new Error("Gemini rejected the API key or request. Check the key and model access.");
            if (response.status === 429) throw new Error("Gemini rate limit reached. Try again shortly.");
            if (!response.ok) throw new Error(`Gemini service unavailable (${response.status}).`);
            const payload = await response.json(); addUsage(payload); raw = payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("");
          }
          try {
            data = parseAIResponse(raw);
            metrics.validJsonFirstAttempt = attempt === 1;
            parseError = null;
            break;
          } catch (error) { parseError = error; }
        }
        if (!data) throw new Error(`${providerName} returned an invalid response after 3 attempts: ${parseError?.message || "schema validation failed"}`);
        metrics.success = true;
        metrics.latencyMs = Math.round(performance.now() - startedAt);
        reply({ok:true,data:{word, ...data},metrics});
      } catch (error) {
        metrics.latencyMs = Math.round(performance.now() - startedAt);
        reply({ok:false,error:error.name==="TimeoutError"?"The AI provider took too long. Please try again.":error.message,metrics});
      }
    })().catch(error=>reply({ok:false,error:error.name==="TimeoutError"?"The AI provider took too long. Please try again.":error.message,metrics:null})); return true;
  }
  if (message?.type !== "LOOKUP") return;
  (async () => {
    const word = cleanWord(message.word);
    const {settings} = await chrome.storage.local.get("settings");
    const s = settingsOf(settings);
    const key = `${s.provider}:${s.provider === "free" && s.translations}:${word}`;
    let item = cache.get(key);
    if (!item || Date.now() - item.time > 3600000) {
      const data = await fetchDefinition(word, s);
      item = {time: Date.now(), data};
      if (cache.size >= 80) cache.delete(cache.keys().next().value);
      cache.set(key, item);
    }
    reply({ok: true, data: item.data, provider: s.provider, translations: s.provider === "free" && s.translations});
  })().catch(error => reply({ok: false, error: error.name === "TimeoutError" ? "The dictionary took too long. Please try again." : error instanceof TypeError ? "Could not reach the dictionary. Check your internet connection." : error.message}));
  return true;
});
