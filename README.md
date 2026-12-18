# Wordwise

A Chrome Manifest V3 extension for looking up selected English words.

## Live AI dictionary benchmark

Measured 2026-12-18 15:48:08.259Z · 30 words per provider · up to 3 attempts per lookup.

| Provider | Success rate | First-attempt valid JSON | Average latency | Input tokens | Output tokens | Total tokens |
|---|---:|---:|---:|---:|---:|---:|
| `Gemini-3.5-flash-lite` | 83.3% (25/30) | 83.3% (25/30) | 3.65 s | 2,610 | 1,473 | 4,083 |
| `Deepseek-v4p1-flash-1214` | 100.0% (30/30) | 100.0% (30/30) | 0.70 s | 4,882 | 3,065 | 7,947 |

### Benchmark method

Each provider received the same 30 words in the listed order. A lookup succeeds when its response parses as an object containing exactly a non-empty meaning and exactly two non-empty sample sentences. Invalid JSON or schema responses were retried up to three total attempts; HTTP errors and timeouts count as failures. Latency is the mean end-to-end time per word, including retries. Token totals sum usage reported by the provider across attempts; providers may omit usage for some responses.

**Word set:** abandon, accurate, ancient, benefit, brave, capture, curious, decide, eager, fragile, generous, habit, improve, journey, knowledge, launch, measure, notice, ordinary, patient, quality, rapid, simple, thoughtful, unique, various, whisper, yearning, zealous, boundary.

Models: Gemini `gemini-3.5-flash-lite`; Fireworks `accounts/fireworks/models/deepseek-v4p1-flash-1214`. API keys and generated definitions are not included. Results reflect one run and may vary across runs. The original [HTML benchmark report](index.html) is also available in the repository.

## Install in Chrome

1. Extract `wordwise.zip` to a permanent folder if you downloaded the ZIP.
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode** at the top right.
4. Click **Load unpacked** and select the `wordwise` folder containing `manifest.json`.
5. Refresh any webpages that were already open. Pin Wordwise from Chrome's Extensions menu if desired.

### Incognito

Chrome disables extensions in Incognito by default. Open `chrome://extensions`, click Wordwise **Details**, and enable **Allow in Incognito**. Then refresh the website in your Incognito window. Wordwise uses split Incognito mode so its inline extension popup can open there; its in-memory lookup cache is separate from regular browsing. Chrome shares saved extension settings between regular and Incognito modes. The extension cannot enable this Chrome permission itself.

### Updating an existing installation

Replace the files in the folder you originally loaded with the contents of the updated ZIP. Open `chrome://extensions` and click Wordwise's reload button. Refresh the webpages where you use it, including Incognito tabs. Version 1.0.1 adds Unicode text normalization, delayed selection detection, and support for selections inside matching webpage frames.

## Use

Select a single English word on a normal webpage, then click the **Aa ↗** button beside it. An inline dictionary opens. Click outside or press Escape to close. You can also open Wordwise from the toolbar and type a word or look up the current selection.

Choose your provider in the dictionary popup:

- **FreeDictionaryAPI.com** (default): English definitions and optional translations. Turn **Include translations** on or off. The target dropdown lists the languages returned for that word, plus **All available languages**. Translations appear below the meaning they belong to.
- **dictionaryapi.dev**: English definitions. Translation controls are disabled and no translation request is sent. Your FreeDictionaryAPI.com translation preference is restored when switching back.
- **AI meaning**: Choose **Dictionary only**, **Gemini AI**, or **DeepSeek AI (Fireworks)**. AI choices return one plain-English meaning and two sample sentences. Each provider has its own API key field and saved key. Gemini uses `gemini-3.5-flash-lite`; DeepSeek uses the Fireworks endpoint `https://api.fireworks.ai/inference/v1/chat/completions` and model `accounts/fireworks/models/deepseek-v4p1-flash-1214`. Each key is sent only to its selected provider when requesting a meaning. The selected English word and a dictionary prompt are sent; no page URL or surrounding page text is included. Choose **Dictionary only** to disable AI calls.

When either AI meaning source is selected, the inline lookup expands to a two-column view: dictionary API results on the left and the selected AI result on the right, separated by a vertical divider and labeled section headers. With **Dictionary only**, the lookup remains at its regular width.

Input language is always English. Target language filters translations locally; it never changes the lookup language. Language availability varies by word and meaning. This is a word dictionary, not a sentence translator. **Listen** uses your browser/device's English speech synthesis, which may be unavailable depending on system voices.

No account, API key, build step, or backend is needed.

Gemini AI mode requires your own API key and may incur Google API usage or charges according to your Google account. The model name requested by this extension is `gemini-3.5-flash-lite`; if Google does not make that model available to your key, the popup reports the provider error.

## Privacy and permissions

Only a word you explicitly look up is sent directly to your chosen provider. Selecting a word alone does not send a request. Page URLs and surrounding sentences are not sent. Providers receive normal connection information, including your IP address, and apply their own policies.

The extension uses a content script on HTTP/HTTPS webpages to detect selections and display the lookup button. It ignores selections in input fields, text areas, and editable elements. `activeTab` lets the toolbar popup read the current selection; `storage` saves only provider and translation preferences locally. Definitions are cached in memory for up to one hour (maximum 80 entries), and the cache may disappear when Chrome suspends the background worker. There are no analytics, accounts, remote scripts, or third-party translation services.

Chrome blocks extensions on internal pages such as `chrome://`, the Chrome Web Store, and some built-in viewers. File URLs and browser PDF viewers are not supported; use the toolbar's typed lookup instead. Very large or unusual pages may handle text selection differently.

Styled Unicode letters (such as 𝐡𝐞𝐥𝐥𝐨), typographic ligatures (such as ﬁ), and invisible soft hyphens are normalized before lookup. Accented Latin words are accepted, but dictionary coverage varies. Text drawn into images or canvas cannot be selected as normal text; use the toolbar to type that word. If a site displays a custom-font glyph with no matching underlying text, its visible word cannot be reliably recovered from selection alone.

## Providers and attribution

- https://dictionaryapi.dev/ — `/api/v2/entries/en/{word}`
- https://freedictionaryapi.com/ — `/api/v1/entries/en/{word}?translations=true` (or `false`)
- https://freedictionaryapi.com/api/v1/openapi.json

Dictionary data comes from the selected provider and Wiktionary. Each lookup displays the returned source and license links; those licenses apply to the dictionary content. The extension presents meanings and translations in a simplified layout. Availability and usage policies are controlled by the providers.

## Source files

`manifest.json` registers the extension; `content.js` handles page selections; `popup.html`, `ui.css`, and `ui.js` provide the shared inline/toolbar UI; `background.js` fetches definitions and bounds the cache; `api.js` validates English words and normalizes both APIs. All scripts are bundled locally.


AI choices: **Dictionary only**, **Gemini AI**, or **DeepSeek AI (Fireworks)**. DeepSeek calls https://api.fireworks.ai/inference/v1/chat/completions using ccounts/fireworks/models/deepseek-v4p1-flash-1214. Enter your Fireworks API key in the popup; it is stored locally and used only for DeepSeek lookups. Provider usage limits or charges may apply.


## Version 1.3.0
The AI dictionary checkbox below the dictionary dropdown doubles the popup width to 780 pixels. Independent Gemini AI and DeepSeek AI checkboxes each reveal a separate key field. Select either or both; Gemini results appear first, DeepSeek below, separated by a line. Loading and errors are independent. Disable AI dictionary to hide AI controls/results and stop new AI requests, retaining selections and keys. In-flight responses are ignored after changing settings or searching another word.
The inline height is 25% larger: 700 pixels normally, 775 pixels with AI enabled, capped to the available viewport. Chrome toolbar popups have browser-enforced height limits and may scroll. Reload the extension and refresh existing webpages after updating.

Version 1.3.1 moves Include translations directly below the dictionary dropdown. Enabling AI dictionary displays the provider checkboxes and separate keys in the right settings column.

Version 1.3.2 groups AI dictionary and its providers in one compact toolbar below dictionary/translation settings. Enabling AI dictionary doubles the width and reveals Gemini/DeepSeek checkboxes inline, with individual key fields below selected providers. Disabling it hides providers and restores normal width.


## Version 1.3.3: Common AI JSON schema
Gemini and Fireworks DeepSeek now share the same strict JSON response contract: exactly `meaning` (a non-empty string) and `sentences` (an array of exactly two non-empty strings). The extension parses and validates both provider responses through the same schema validator. Invalid JSON or schema failures cause a fresh provider request, up to three total attempts. HTTP/provider errors such as invalid keys, rate limits, and unavailable models are reported immediately instead of being retried as parse failures.

## Version 1.4.0: AI comparison metrics
The **AI results and token usage** table persists local aggregate metrics separately for Gemini and DeepSeek (Fireworks). It reports lookup count, API request attempts, success rate (valid schema responses divided by lookups), first-response valid-JSON rate, average end-to-end latency including retries, provider-reported input/output/total token counts, and attempts for which token usage was reported. Each failed or successful provider lookup is counted; API keys, words, and generated meanings are not included in these aggregate metrics. Metrics remain in this browser's `chrome.storage.local` and are not uploaded by the extension.

The extension no longer collects or displays aggregate AI metrics. Run `node .\benchmark.mjs` in this folder for a separate live comparison. The runner prompts for Gemini and Fireworks API keys with hidden terminal input, tests the same 30 English words for each provider, retries invalid JSON/schema responses up to three attempts, and writes aggregate results to `benchmark-results.json` plus a static `index.html` report. Keys and generated definitions are never written to disk. Token totals include provider-reported usage across attempts; latency is the average end-to-end time per word. Provider errors and timeouts count as failed lookups.
