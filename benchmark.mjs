import {emitKeypressEvents} from "node:readline";
import {stdin, stdout} from "node:process";
import {readFile, writeFile} from "node:fs/promises";

const words = [
  "abandon", "accurate", "ancient", "benefit", "brave", "capture", "curious", "decide", "eager", "fragile",
  "generous", "habit", "improve", "journey", "knowledge", "launch", "measure", "notice", "ordinary", "patient",
  "quality", "rapid", "simple", "thoughtful", "unique", "various", "whisper", "yearning", "zealous", "boundary"
];
const schema = {type:"object",additionalProperties:false,required:["meaning","sentences"],properties:{meaning:{type:"string",minLength:1},sentences:{type:"array",minItems:2,maxItems:2,items:{type:"string",minLength:1}}}};
const models = [
  {id:"gemini",label:"Gemini",model:"gemini-3.5-flash-lite"},
  {id:"fireworks-deepseek",label:"DeepSeek (Fireworks)",model:"accounts/fireworks/models/deepseek-v4p1-flash-1214"}
];

function readSecret(prompt) {
  return new Promise((resolve, reject) => {
    stdout.write(prompt);
    const chars = [];
    const onKey = (_str, key) => {
      if (key.ctrl && key.name === "c") { cleanup(); reject(new Error("Cancelled.")); return; }
      if (key.name === "return") { cleanup(); stdout.write("\n"); resolve(chars.join("")); return; }
      if (key.name === "backspace") chars.pop();
      else if (key.sequence && !key.ctrl && !key.meta) chars.push(key.sequence);
    };
    const cleanup = () => { stdin.off("keypress", onKey); if (stdin.isTTY) stdin.setRawMode(false); };
    if (!stdin.isTTY) { reject(new Error("Run this command in a local interactive terminal.")); return; }
    stdin.setRawMode(true); stdin.resume(); stdin.on("keypress", onKey);
  });
}

function parseResponse(raw) {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("empty response");
  const value = JSON.parse(raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  if (!value || Array.isArray(value) || typeof value !== "object") throw new Error("response is not an object");
  const keys = Object.keys(value).sort();
  if (keys.length !== 2 || keys[0] !== "meaning" || keys[1] !== "sentences") throw new Error("unexpected fields");
  if (typeof value.meaning !== "string" || !value.meaning.trim()) throw new Error("meaning is missing");
  if (!Array.isArray(value.sentences) || value.sentences.length !== 2 || value.sentences.some(s => typeof s !== "string" || !s.trim())) throw new Error("expected two non-empty sentences");
  return value;
}

function promptFor(word, retry) {
  return `You are a concise English dictionary assistant. For the English word "${word}", give the most common meaning and exactly two natural, different sample sentences. Return JSON only, matching this schema exactly: ${JSON.stringify(schema)}. Do not add fields, markdown, or commentary.${retry ? ` Your previous response failed schema validation. This is retry ${retry} of 3; return only the corrected JSON object.` : ""}`;
}

async function lookup(model, word, key) {
  const started = performance.now();
  let inputTokens = 0, outputTokens = 0, totalTokens = 0, usageReportedAttempts = 0, validJsonFirstAttempt = false, attempts = 0, error = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    attempts = attempt;
    try {
      let response, raw, payload;
      if (model.id === "gemini") {
        response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.model}:generateContent?key=${encodeURIComponent(key)}`, {
          method:"POST", headers:{"Content-Type":"application/json"}, credentials:"omit", referrerPolicy:"no-referrer",
          body:JSON.stringify({contents:[{role:"user",parts:[{text:promptFor(word, attempt - 1)}]}],generationConfig:{temperature:0.2,responseMimeType:"application/json"}}),
          signal:AbortSignal.timeout(30000)
        });
      } else {
        response = await fetch("https://api.fireworks.ai/inference/v1/chat/completions", {
          method:"POST", headers:{"Content-Type":"application/json",Authorization:`Bearer ${key}`}, credentials:"omit", referrerPolicy:"no-referrer",
          body:JSON.stringify({model:model.model,messages:[{role:"user",content:promptFor(word, attempt - 1)}],temperature:0.2,response_format:{type:"json_object"}}),
          signal:AbortSignal.timeout(30000)
        });
      }
      if (!response.ok) {
        const status = response.status;
        error = status === 429 ? "rate limited" : [400,401,403].includes(status) ? "key, model, or request rejected" : `HTTP ${status}`;
        break;
      }
      payload = await response.json();
      const usage = model.id === "gemini" ? payload?.usageMetadata : payload?.usage;
      const input = Number(model.id === "gemini" ? usage?.promptTokenCount : usage?.prompt_tokens);
      const output = Number(model.id === "gemini" ? usage?.candidatesTokenCount : usage?.completion_tokens);
      const total = Number(model.id === "gemini" ? usage?.totalTokenCount : usage?.total_tokens);
      if ([input, output, total].some(Number.isFinite)) {
        if (Number.isFinite(input)) inputTokens += input;
        if (Number.isFinite(output)) outputTokens += output;
        if (Number.isFinite(total)) totalTokens += total;
        usageReportedAttempts++;
      }
      raw = model.id === "gemini" ? payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") : payload.choices?.[0]?.message?.content;
      try {
        parseResponse(raw);
        validJsonFirstAttempt = attempt === 1;
        error = "";
        break;
      } catch (e) { error = e.message; }
    } catch (e) { error = e.name === "TimeoutError" ? "timeout" : "network error"; break; }
  }
  return {success:!error,validJsonFirstAttempt,attempts,latencyMs:Math.round(performance.now()-started),inputTokens,outputTokens,totalTokens,usageReportedAttempts,error};
}

async function main() {
  if (!stdin.isTTY || !stdout.isTTY) throw new Error("Run this command in a local interactive terminal.");
  emitKeypressEvents(stdin);
  const keys = {};
    for (const model of models) {
      while (true) {
        const key = await readSecret(`Enter ${model.label} API key (input hidden): `);
        if (key.trim()) { keys[model.id] = key.trim(); break; }
        stdout.write("A key is required to run this provider.\n");
      }
    }
    const results = {};
    for (const model of models) {
      const rows = [];
      stdout.write(`\nRunning ${model.label} on ${words.length} words...\n`);
      for (let i = 0; i < words.length; i++) {
        const row = await lookup(model, words[i], keys[model.id]);
        rows.push(row);
        stdout.write(`  ${i + 1}/${words.length} ${words[i]}: ${row.success ? "valid" : `failed (${row.error})`}, ${row.attempts} attempt(s), ${row.latencyMs} ms\n`);
      }
      const sum = key => rows.reduce((n, row) => n + row[key], 0);
      results[model.id] = {
        label:model.label, model:model.model, lookups:rows.length, successes:sum("success"), firstAttemptValidJson:sum("validJsonFirstAttempt"),
        averageLatencyMs:Math.round(sum("latencyMs")/rows.length), inputTokens:sum("inputTokens"), outputTokens:sum("outputTokens"), totalTokens:sum("totalTokens"),
        usageReportedAttempts:sum("usageReportedAttempts"), attempts:sum("attempts"), failures:rows.filter(row=>!row.success).length
      };
    }
    const report = {measuredAt:new Date().toISOString(),wordCount:words.length,attemptLimit:3,words,results};
    await writeFile(new URL("./benchmark-results.json", import.meta.url), JSON.stringify(report, null, 2) + "\n", {flag:"w"});
    await writeFile(new URL("./index.html", import.meta.url), renderReport(report), {flag:"w"});
  stdout.write("\nSaved aggregate results to benchmark-results.json and generated index.html. API keys were not saved.\n");
}

function renderReport(report) {
  const rows = Object.values(report.results).map(result => `<tr><th scope="row">${result.label}</th><td>${(100*result.successes/result.lookups).toFixed(1)}% <small>${result.successes}/${result.lookups}</small></td><td>${(100*result.firstAttemptValidJson/result.lookups).toFixed(1)}% <small>${result.firstAttemptValidJson}/${result.lookups}</small></td><td>${(result.averageLatencyMs/1000).toFixed(2)} s</td><td>${result.inputTokens.toLocaleString("en-US")}</td><td>${result.outputTokens.toLocaleString("en-US")}</td><td>${result.totalTokens.toLocaleString("en-US")}</td></tr>`).join("");
  const list = report.words.join(", ");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Wordwise AI Benchmark</title>
<style>
:root{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#182623;background:#f6f8f5;font-synthesis:none;text-rendering:optimizeLegibility}*{box-sizing:border-box}body{margin:0}.top{background:#173b35;color:#f5f8f2;padding:36px max(24px,calc((100vw - 1000px)/2)) 32px}.brand{font-size:13px;font-weight:700;color:#b4d1b7}.top h1{font-size:32px;line-height:1.15;margin:15px 0 9px}.top p{color:#d6e4dc;margin:0;font-size:14px}.main{max-width:1000px;margin:0 auto;padding:32px 24px 48px}.meta{font-size:12px;color:#62706b;margin-bottom:20px}.table-wrap{overflow-x:auto;border:1px solid #d6ded8;background:#fff}table{border-collapse:collapse;min-width:800px;width:100%;font-size:14px}th,td{padding:14px 13px;border-bottom:1px solid #e3e8e4;text-align:right;white-space:nowrap}thead th{font-size:11px;color:#53645d;font-weight:650;background:#f0f4ef}thead th:first-child,tbody th{text-align:left}tbody th{font-weight:650}tbody tr:last-child>*{border-bottom:0}td small{display:block;font-size:10px;color:#78847e;margin-top:3px}.section{margin-top:28px}.section h2{font-size:16px;margin:0 0 9px}.section p{font-size:13px;line-height:1.65;color:#45534e;margin:0}.foot{border-top:1px solid #d6ded8;margin-top:28px;padding-top:14px;color:#66736d;font-size:11px;line-height:1.6}
</style></head><body><header class="top"><div class="brand">WORDWISE / MEASURED COMPARISON</div><h1>Live AI dictionary benchmark</h1><p>Two providers, one shared set of English words, and a strict JSON response contract.</p></header>
<main class="main"><div class="meta">Measured ${new Date(report.measuredAt).toISOString().replace("T"," ").replace(".000Z"," UTC")} · ${report.wordCount} words per provider · up to ${report.attemptLimit} attempts per lookup</div>
<div class="table-wrap"><table><thead><tr><th scope="col">Provider</th><th scope="col">Success rate</th><th scope="col">First-attempt valid JSON</th><th scope="col">Average latency</th><th scope="col">Input tokens</th><th scope="col">Output tokens</th><th scope="col">Total tokens</th></tr></thead><tbody>${rows}</tbody></table></div>
<section class="section"><h2>Method</h2><p>Each provider received the same ${report.wordCount} words in the listed order. A lookup succeeds when its response parses as an object containing exactly a non-empty meaning and exactly two non-empty sample sentences. Invalid JSON or schema responses were retried up to three total attempts; HTTP errors and timeouts count as failures. Latency is the mean end-to-end time per word, including retries. Token totals sum usage reported by the provider across attempts; providers may omit usage for some responses.</p></section>
<section class="section"><h2>Word set</h2><p>${list}</p></section>
<footer class="foot">Models: Gemini ${report.results.gemini.model}; Fireworks ${report.results["fireworks-deepseek"].model}. API keys and generated definitions are not included in this report. Results reflect one run at the measured time and may vary across runs.</footer></main></body></html>\n`;
}

main().catch(error => { stdout.write(`${error.message}\n`); process.exitCode = 1; });
