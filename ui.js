import {settingsOf, cleanWord} from "./api.js";
const $ = id => document.getElementById(id);
let settings, result, translationsAvailable = false, lastWord = "", generation = 0, aiGeneration = 0;
const embedded = window.parent !== window;
const text = (tag, value, className) => {const node = document.createElement(tag); node.textContent = value; if (className) node.className = className; return node;};
function notifyLayout() {
  const wide=settings.aiDictionary; document.body.classList.toggle("ai-mode",wide);
  if(embedded)window.parent.postMessage({type:"WORDWISE_RESIZE",wide},"*");
  $("result").classList.toggle("ai-layout",wide); $("ai-result").hidden=!wide;
}

function link(label, url) {
  try {if (new URL(url).protocol !== "https:") return text("span", label);} catch {return text("span", label);}
  const a = text("a", label); a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; return a;
}
function syncControls() {
  $("provider").value = settings.provider;
  $("translations").disabled = settings.provider !== "free";
  $("translations").checked = settings.provider === "free" && settings.translations;
  $("translation-hint").textContent = settings.provider === "free" ? "Available languages vary by word and meaning." : "Switch to FreeDictionaryAPI.com to enable translations.";
  $("aiDictionary").checked=settings.aiDictionary; $("ai-options").hidden=!settings.aiDictionary;
  $("aiGemini").checked=settings.geminiEnabled; $("aiDeepseek").checked=settings.deepseekEnabled;
  $("gemini-key-wrap").hidden=!settings.geminiEnabled; $("fireworks-key-wrap").hidden=!settings.deepseekEnabled;
  $("geminiKey").value=settings.geminiKey; $("fireworksKey").value=settings.fireworksKey;
  notifyLayout();
}
function resetAI(){const ticket=++aiGeneration; $("ai-result").replaceChildren(); notifyLayout(); return ticket;}
async function lookupAI(value){
  const ticket=resetAI(); if(!settings.aiDictionary)return;
  const providers=[{id:"gemini",enabled:settings.geminiEnabled,name:"Gemini AI",key:settings.geminiKey},{id:"deepseek",enabled:settings.deepseekEnabled,name:"DeepSeek AI (Fireworks)",key:settings.fireworksKey}].filter(p=>p.enabled);
  if(!providers.length){$("ai-result").append(text("p","Select Gemini AI, DeepSeek AI, or both above.","note"));return;}
  await Promise.all(providers.map(async provider=>{
    const section=document.createElement("section");section.className="ai-provider-result";section.dataset.provider=provider.id;
    section.append(text("div",provider.name.toUpperCase()+" RESULT","section-header"));
    const status=text("p",provider.key.trim()?"Getting a meaning and two sample sentences…":`Enter your ${provider.id==="gemini"?"Gemini":"Fireworks"} API key above.`,"note");status.setAttribute("role","status");section.append(status);$("ai-result").append(section);
    if(!provider.key.trim())return;
    try{
      const response=await chrome.runtime.sendMessage({type:"AI_LOOKUP",provider:provider.id,word:cleanWord(value),apiKey:provider.key.trim()});
      if(ticket!==aiGeneration)return;
      if(!response?.ok)throw new Error(response?.error||"Could not get an AI meaning.");
      status.remove();section.append(text("p",response.data.meaning,"definition"),text("p","SAMPLE SENTENCES","label-small"));
      const list=document.createElement("ol");list.className="ai-sentences";list.append(...response.data.sentences.map(s=>text("li",s)));section.append(list,text("p","AI-generated content; verify important information.","ai-disclaimer"));
    }catch(error){if(ticket===aiGeneration)status.textContent=error.message||"AI service unavailable. Try again.";}
  }));
}
async function lookupBoth(value){
  let word;try{word=cleanWord(value);}catch(error){++generation;resetAI();$("status").className="error";$("status").textContent=error.message;return;}
  await Promise.all([lookup(word),lookupAI(word)]);
}
async function changeSettings() {
  ++generation;
  settings.provider = $("provider").value;
  if (settings.provider === "free") settings.translations = $("translations").checked;
  // Switching from dev restores the saved translation preference.
  syncControls();
  try {await chrome.storage.local.set({settings}); if (lastWord) await lookupBoth(lastWord);} catch {$("status").textContent = "Could not save settings. Please reopen Wordwise.";}
}
async function lookup(value) {
  const ticket = ++generation;
  $("result").hidden = false; result = null; $("meanings").replaceChildren(); $("sources").replaceChildren(); $("provider-credit").textContent=""; $("heading").textContent=""; $("phonetic").textContent=""; $("translation-section").hidden=true;
  $("status").className = "";
  try {
    const word = cleanWord(value); lastWord = word; $("word").value = word;
    $("status").textContent = "Finding a little clarity…";
    const response = await chrome.runtime.sendMessage({type: "LOOKUP", word});
    if (ticket !== generation) return;
    if (!response?.ok) throw new Error(response?.error || "Dictionary unavailable. Please try again.");
    result = response.data; translationsAvailable = response.translations;
    $("heading").textContent = result.word; $("phonetic").textContent = result.phonetic;
    $("provider-credit").textContent = "Definitions via " + (response.provider === "free" ? "FreeDictionaryAPI.com" : "dictionaryapi.dev");
    $("sources").replaceChildren();
    for (const source of result.sources) {
      const row = document.createElement("div"); row.append(link("Wiktionary source", source.url));
      if (source.license) row.append(" · ", link(source.license.name, source.license.url));
      $("sources").append(row);
    }
    const languages = new Map();
    for (const meaning of result.meanings) for (const sense of meaning.senses) for (const t of sense.translations) languages.set(t.language.code, t.language.name);
    $("language").replaceChildren(new Option("All available languages", "all"));
    for (const [code, name] of [...languages].sort((a,b) => a[1].localeCompare(b[1]))) $("language").add(new Option(name, code));
    // Retain a chosen target even when this word has no translation for it.
    if (settings.language !== "all" && !languages.has(settings.language)) $("language").add(new Option(`${settings.language} — unavailable for this word`, settings.language));
    $("language").value = settings.language;
    $("translation-section").hidden = !translationsAvailable;
    $("status").textContent = translationsAvailable && !languages.size ? "Definition found. This word has no translations in this provider." : "";
    renderMeanings(); $("result").hidden = false;
  } catch (error) {
    if (ticket !== generation) return;
    $("status").className = "error"; $("status").textContent = error.message || "Something went wrong. Try again.";
  }
}
function renderMeanings() {
  $("meanings").replaceChildren();
  for (const meaning of result.meanings) {
    $("meanings").append(text("div", meaning.part || "meaning", "part"));
    for (const sense of meaning.senses) {
      const section = document.createElement("section"); section.className = "sense";
      section.append(text("p", sense.definition, "definition"));
      for (const example of sense.examples.slice(0, 2)) section.append(text("p", example, "example"));
      if (translationsAvailable) {
        const translations = sense.translations.filter(t => settings.language === "all" || t.language.code === settings.language);
        if (translations.length) {
          const list = document.createElement("div"); list.className = "translations";
          for (const t of translations) {const chip = document.createElement("span"); chip.className = "translation"; const word = text("bdi", t.word); word.lang = t.language.code; chip.append(text("b", t.language.name), word); list.append(chip);}
          section.append(list);
        } else section.append(text("p", "No translation available for this meaning" + (settings.language === "all" ? "." : " in the selected language."), "empty-translation"));
      }
      $("meanings").append(section);
    }
  }
}
async function init() {
  const stored = await chrome.storage.local.get("settings"); settings = settingsOf(stored.settings); syncControls();
  $("provider").onchange = async () => {
    settings.provider = $("provider").value; syncControls();
    await changeSettings();
  };
  $("translations").onchange = changeSettings;
  const saveAIControls=async()=>{
    settings.aiDictionary=$("aiDictionary").checked; settings.geminiEnabled=$("aiGemini").checked; settings.deepseekEnabled=$("aiDeepseek").checked;
    settings.geminiKey=$("geminiKey").value.trim(); settings.fireworksKey=$("fireworksKey").value.trim();
    resetAI();syncControls();try{await chrome.storage.local.set({settings});if(lastWord)await lookupAI(lastWord);}catch{$("status").textContent="Could not save AI settings. Try again.";}
  };
  for(const id of ["aiDictionary","aiGemini","aiDeepseek","geminiKey","fireworksKey"])$(id).onchange=saveAIControls;
  $("language").onchange = async () => {settings.language = $("language").value; if(result)renderMeanings(); await chrome.storage.local.set({settings});};
  $("search").onsubmit = event => {event.preventDefault(); lookupBoth($("word").value);};
  $("close").hidden = !embedded;
  const close = () => {if (embedded) window.parent.postMessage({type: "WORDWISE_CLOSE"}, "*"); else window.close();};
  $("close").onclick = close;
  document.addEventListener("keydown", event => {if (event.key === "Escape") close();});
  $("speak").disabled = !("speechSynthesis" in window);
  $("speak").onclick = () => {if(!result)return; speechSynthesis.cancel(); const speech = new SpeechSynthesisUtterance(result.word); speech.lang = "en-US"; speech.onerror = () => {$("status").textContent = "Pronunciation is unavailable on this device.";}; speechSynthesis.speak(speech);};
  let word = "";
  try {word = decodeURIComponent(location.hash.slice(1));} catch {}
  if (!word && !embedded) {
    try {const [tab] = await chrome.tabs.query({active: true, currentWindow: true}); const selection = await chrome.tabs.sendMessage(tab.id, {type: "GET_SELECTION"}); word = selection?.word || "";} catch {}
  }
  if (word) await lookupBoth(word);
}
init().catch(() => {$("status").textContent = "Could not load settings. Close and reopen the dictionary.";});
