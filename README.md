<div align="center">
  <p><strong>English</strong> | <a href="README.zh-CN.md">简体中文</a> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a></p>
  <img src="build/icon.png" width="118" alt="Xiaolu Huijing icon" />
  <h1>Xiaolu Huijing · AI Image Studio</h1>
  <p>A local AI image workspace of your own: text-to-image, reference-guided editing, versioned edits, a grouped gallery, and a four-language interface.</p>
  <p>
    <a href="https://github.com/luckamuu/xiaolu-image-studio/releases/latest"><img src="https://img.shields.io/badge/release-v1.6.4-3b82f6?style=flat-square" alt="release v1.6.4" /></a>
    <img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-0ea5e9?style=flat-square" alt="Windows 10 / 11 x64" />
    <img src="https://img.shields.io/badge/Electron-45.8.2-47848f?style=flat-square&logo=electron&logoColor=white" alt="Electron 45.8.2" />
    <img src="https://img.shields.io/badge/tests-42%20passed-22c55e?style=flat-square" alt="42 tests passed" />
    <img src="https://img.shields.io/badge/UI-English%20%7C%20%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87%20%7C%20%E7%B9%81%E9%AB%94%E4%B8%AD%E6%96%87%20%7C%20%E6%97%A5%E6%9C%AC%E8%AA%9E-8b5cf6?style=flat-square" alt="English / 简体中文 / 繁體中文 / 日本語" />
  </p>
  <p>
    <a href="#download">Download</a> ·
    <a href="#screenshots">Screenshots</a> ·
    <a href="#features">Features</a> ·
    <a href="#quick-start">Quick start</a> ·
    <a href="#how-to-fill-in-the-base-url">Base URL</a> ·
    <a href="#development--build">Development</a>
  </p>
</div>

> Author: **@爆小鹿** (GitHub: [@luckamuu](https://github.com/luckamuu)) · Repository: [luckamuu/xiaolu-image-studio](https://github.com/luckamuu/xiaolu-image-studio)

Xiaolu Huijing turns two model slots — **an image model** and an **optional prompt model** — into a lightweight local workbench. Write a prompt, attach reference images and tune parameters on the left; review results and continue editing on the right. Every version stays in your local gallery. API keys are encrypted by Windows and remain on this computer.

## Download

**[⬇️ Download the latest installer from Releases](https://github.com/luckamuu/xiaolu-image-studio/releases/latest)**

- Current version: **v1.6.4** (Windows 10 / 11 · x64)
- Installer: `Xiaoluhuijing-Image-Studio-Setup-1.6.4-x64.exe`
- Run the installer and choose an install folder. It creates Desktop and Start Menu shortcuts named “小鹿绘境”.
- Bring your own API key. The app ships with no credits or built-in keys.
- The installer is **not code-signed**, so Windows SmartScreen may show “Unknown publisher”. Choose “More info → Run anyway” if you trust it. The SHA-256 is listed on the corresponding Release page for verification.

> App data and API settings live in `%APPDATA%\小鹿绘境` (`assets/` for images, `library.json` for the gallery, `settings.json` for settings). Installing an update does not erase the local gallery. Back it up before uninstalling.

## Screenshots

| Creation | Gallery (groups) |
| --- | --- |
| ![Creation page](docs/screenshots/creation.png) | ![Gallery](docs/screenshots/gallery.png) |
| Creation rail on the left, result canvas on the right; switch versions in the same group with `‹ 3 / 3 ›` | Search, multi-select move/delete, drag works into groups, click a card to reopen it |
| **Model settings** | **English UI** |
| ![Model settings](docs/screenshots/settings.png) | ![English interface](docs/screenshots/creation-en.png) |

> Screenshots use demo fixtures and demo configuration, not real account data. Use the globe menu at the top right to switch between 简体中文 / 繁體中文 / English / 日本語.

## Features

- 🎨 **Text-to-image & continue editing**: select a generated result and click “Continue editing” to make it the single edit source; change the prompt and generate again — the new result and old versions are kept in the same work group. **Add multiple reference images with “Add images”** (up to 8, reorderable). “Continue editing” does not stack references.
- 🖼️ **Multiple reference images**: add several PNG / JPG / WebP files at once (≤ 15 MB each). They are numbered “Reference 1 / Reference 2…”. You can write “use Reference 2 to modify Reference 1” in the prompt; references are matched in list order.
- 🗂️ **Local gallery**: switch between “Create | Gallery” in the top bar. Left sidebar holds groups (All works / Ungrouped / My groups); the right side is a work grid with search, new group, rename, dissolve, delete group, multi-select move, select-all delete, and drag-and-drop onto a group. Click a work to load it back into Create.
- 🌐 **Four-language UI**: switch **简体中文 / 繁體中文 / English / 日本語** from the globe menu at the top right. The choice is saved locally and survives restarts. Main UI, model settings, gallery, dialogs, tooltips and dynamic status messages follow the language; prompts you write are not translated.
- ⚙️ **Dual model settings + provider presets**: just two cards — “Image model (required)” and “Prompt model (optional)”. **Built-in provider presets**: OpenAI / Google Gemini / Anthropic Claude / DeepSeek fill in the official Base URL, protocol and common models; **Load models** still fetches the models your account actually exposes. **Custom proxy** is a separate user-configurable option with its own name, Base URL, protocol and models. Manual model IDs and an “Supports editing” switch for image models live in Advanced settings.
- 🧩 **Multiple APIs**: image models support **OpenAI-compatible / Gemini**; prompt models additionally support **Claude / Anthropic**. DeepSeek and similar text models use the OpenAI-compatible protocol.
- ✨ **Prompt optimization**: stream a rewrite from a separate prompt model (OpenAI-compatible, Claude or Gemini). Five styles: **Conservative polish, Add visual detail, Tighten & condense, English prompt, My own instructions**. A dialog compares the original with the result; apply it with **Replace original** or **Append to original**, **Regenerate**, cancel mid-stream, or **Undo refinement** after applying. Reference images are passed to vision-capable prompt models.
- 📐 **Image parameters**: 1K/2K/4K, quality, output format, image count and random seed, shown according to model capabilities. Preset aspect ratios plus custom `width : height` (1–999); the app maps custom ratios to supported sizes.
- 🖥️ **Result tools**: compare against the original reference, download/export, switch versions within the same group with `‹ ›`. Generation shows an estimated progress percentage and estimated time (estimates only).
- 🔄 **In-app updates from GitHub Releases**: open **About → Check for updates**, then download and restart to install. Installed builds also check on startup (can be turned off in About). Update checks only contact GitHub Releases and never send prompts or images.
- 🔐 **Local-first data**: images, prompts, parameters, version links and durations stay on your machine. API keys are encrypted via Electron `safeStorage` (Windows DPAPI) and are never shown back in the UI. No telemetry. Apart from the GitHub Releases update check, only the Base URLs you configure receive prompts, reference images and generation/optimization requests.

## Quick start

1. **Install and open** Xiaolu Huijing. The first launch is a blank workspace.
2. Click **Model settings** at the top left.
3. Configure the **Image model**:
   - enter the **Request Base URL**;
   - choose the **API format** (OpenAI-compatible / Gemini);
   - enter the API Key and click **Load models** at the right of the model row;
   - pick a model from the list (for example `gemini-3-pro-image` or an image model offered by your relay);
   - if your model is not listed, open **Advanced settings → Enter model ID manually**, add it, and tick “Supports edits” when appropriate.
4. Optional: turn on **Prompt model** on the right card, configure a text model the same way (OpenAI-compatible / Claude / Gemini), then click **Save & use**.
5. Write a prompt (`Ctrl + Enter` also generates). Optionally:
   - click **Add images** for reference images (multiple allowed; mind their order);
   - set aspect ratio (including custom), resolution/quality, image count, etc.;
   - click **Generate image**.
6. After generation:
   - use `‹ ›` next to the result to browse other versions in the group;
   - click **Continue editing** to use this result as the edit source, then change the prompt and generate again;
   - click **Compare original** to see the first reference image, or **Download** to export the current image.
7. Switch to **Gallery** in the top bar to manage works: search, multi-select “Move to…”, delete, create/rename/delete groups, drag cards into groups on the left. Clicking a card returns to Create with that work loaded.
8. To optimize a prompt, click **Refine** at the top right of the prompt box, pick a style (Conservative polish / Add visual detail / Tighten & condense / English prompt / My own instructions), then click **Start optimizing**. Preview it, then choose **Replace original** or **Append to original**; **Regenerate** reruns, and **Undo refinement** restores the previous text.
9. Change interface language from the globe icon at the top right: 简体中文 / 繁體中文 / English / 日本語.
10. To update: open **About** with the **?** button at the top right and click **Check for updates**. Installed builds also check GitHub Releases on startup.

## How to fill in the Base URL

This is the easiest field to get wrong. **The Base URL is the root of the API, not a complete request URL.** The app appends endpoint paths such as `/chat/completions`, `/images/generations`, `/images/edits` and `/models` itself. **Do not include those paths**, and do not add a trailing slash.

| API format | Typical Base URL | Notes |
| --- | --- | --- |
| OpenAI-compatible | `https://api.openai.com/v1` | For official OpenAI and compatible relays, include `/v1`. **If you enter only a bare domain with no path, the app appends `/v1` automatically.** |
| OpenAI-compatible · DeepSeek | `https://api.deepseek.com` or `https://api.deepseek.com/v1` | Used for the prompt model; DeepSeek speaks the OpenAI protocol. |
| OpenAI-compatible · relay | e.g. `https://relay.example.com/v1` | **Copy the Base URL from the provider's documentation exactly.** If it is `https://xxx.com/api/v1`, enter that complete prefix — do not enter just the domain. |
| Gemini | `https://generativelanguage.googleapis.com` | The official domain alone works and defaults to `v1beta`; you may also include `/v1beta` or `/v1` — the app recognizes the version, strips it and appends it back. For Gemini-compatible relays, use the Base URL they provide. |
| Claude / Anthropic | `https://api.anthropic.com` | For the prompt model only; with or without `/v1`, the app normalizes it. The official Anthropic API does not generate images. |

Key points:

- **For OpenAI-compatible APIs, you usually need to include `/v1`.** The official URL is `https://api.openai.com/v1`; common One API / New API relays are `https://your-relay.example.com/v1`. If you enter only `https://api.openai.com`, the app appends `/v1` automatically. However, if a relay requires a prefix such as `/api/v1` or `/openai/v1`, **you must enter the full Base URL** — a bare domain will not work.
- ❌ Do not enter `https://api.openai.com/v1/chat/completions`, `.../v1/images/generations` or `.../v1/models`. Those are full endpoints assembled by the app; putting them in Base URL duplicates paths and results in 404.
- Gemini defaults to `v1beta` on official Google endpoints. If you explicitly need `v1`, enter `https://generativelanguage.googleapis.com/v1`. Do not use a full endpoint such as `/v1beta/models/...` as the Base URL.
- **Base URL and API format must match.** An OpenAI-compatible URL does not become Gemini protocol automatically. Changing the API format leaves your Base URL untouched but clears loaded models, so run “Load models” again.
- After filling Base URL and API Key, click **Load models** to verify connectivity. On 404, check whether you included or omitted `/v1` or a path prefix. On 401/403, verify the key and model permissions.
- Requests go only to the Base URL you configure. A relay must actually implement the corresponding OpenAI / Gemini / Anthropic API; when it does not, add a model ID manually under Advanced settings or switch to an official endpoint.

### What each API format can do

| Protocol | Image model | Prompt model | Notes |
| --- | --- | --- | --- |
| OpenAI-compatible | ✅ Generate / edit / list models | ✅ Refine | Official OpenAI, DeepSeek and compatible relays; paths are appended by the OpenAI SDK. |
| Gemini | ✅ Generate / edit / list models | ✅ Refine | Official Google Gemini and compatible endpoints; image parameters include aspect ratio and resolution. |
| Claude / Anthropic | ❌ | ✅ Refine / list models | Anthropic's Messages API returns text only, so it is available as a prompt model. |

Model capabilities come from built-in rules and model-ID inference; not every relay returns complete capability descriptions. Unknown models added manually only send conservative official fields; reference images are allowed only after you enable “Supports edits”.

## Interface languages

Use the globe menu at the top right to switch interface language. The choice applies immediately and is stored in local `localStorage`, so it persists across restarts.

- **简体中文** (Simplified Chinese; default)
- **繁體中文** (Traditional Chinese)
- **English**
- **日本語** (Japanese)

The language switch translates app UI text only. It does not translate the prompts you write, work titles or text inside images. Prompt optimization keeps the prompt's own language by default; choose **English prompt** when you want an English prompt.

## Data, security & privacy

- API keys are handled only in the Electron main process, encrypted with `safeStorage` (DPAPI on Windows) and written to `%APPDATA%\小鹿绘境\settings.json`. The renderer never stores or echoes saved keys.
- Generated images are received by the main process and saved under `%APPDATA%\小鹿绘境\assets`. Thumbnails and gallery relationships stay local too.
- Images are shown through a read-only custom protocol, `hj-media://asset/...`. The renderer has context isolation, sandbox and CSP enabled, with Node integration off.
- No telemetry. The app only contacts GitHub Releases to check for updates (auto-check can be turned off in About) and sends no prompts or images there. Otherwise, only the Base URLs you configure receive prompts, reference images and generation/optimization requests. API keys are never written to logs.
- Deleting works or groups asks for confirmation. Deleting works also removes image and thumbnail files that no remaining work references; files still used as reference images by kept works are preserved.
- Prompts and images may be sensitive. The project and author do not upload your gallery; back up `%APPDATA%\小鹿绘境` yourself.

## Development & build

Requires **Windows + Node.js ≥ 22.12 + pnpm 10+**.

```powershell
pnpm install
pnpm start        # run Electron in development
pnpm test         # prompt modes / streaming / updater state / provider presets / asset cleanup / prompt agent / thinking levels (42 passing)
pnpm dist         # build the x64 NSIS installer into release/
pnpm dist:dir     # build release/win-unpacked/ only
pnpm dist:publish # build and publish to GitHub Releases (requires GH_TOKEN)
```

Builds use Electron 45.8.2 and electron-builder 26.18.0. On networks with limited access in China, set `ELECTRON_MIRROR`, `electron_config_cache` and `ELECTRON_BUILDER_BINARIES_MIRROR` to use mirrors.

### Project structure

```text
src/main/                 Electron main process, local store, API adapters
  providers/              OpenAI / Gemini / Anthropic SDK wrappers
  prompt-modes.js         five prompt-optimization modes and their system prompts
  updater.js              GitHub Releases update state machine (electron-updater)
src/preload/              contextBridge bridge
src/renderer/             UI (HTML / CSS / JS)
  i18n.js / i18n.css      four-language UI strings and switcher
  gallery.css             gallery page styles
  prompt-update.css       prompt optimizer dialog and update card styles
  assets/                 app icon
build/                    app icon, installer artwork and standalone uninstaller source
test/                     provider tests, mock server and demo images
scripts/                  icon / installer asset generators
docs/screenshots/         screenshots used in the READMEs
release/                  build output (gitignored)
```

### Local verification

- `pnpm test`: 42 tests covering OpenAI / Gemini / Anthropic adapters, multiple reference images, custom aspect ratios, five prompt modes with instruction validation, streaming optimization on all three protocols, the updater state machine, provider presets with normalized model lists, asset references and orphan cleanup, prompt-agent orchestration, thinking-level mapping and base-prompt upgrade parsing, and not leaking keys in errors.
- Real Electron integration (local official-format mock server): model settings save/load, text-to-image, continue editing, multiple references, uploading references, 401 errors, manual models, prompt optimization (streaming, mode switching, custom instructions, replace, append, undo, cancel), the update card and persistence across restart.
- Gallery E2E (isolated copy): search, create group, rename, multi-select move, drag-to-group, delete group + file cleanup, dissolve, select-all delete, empty state and same-group version switching.
- UI languages: switching and persistence for 简体 / 繁體 / English / 日本語; scans of main UI, model settings, gallery and dialogs found no untranslated text/attributes in English.

## Highlights in v1.6.4

- Added an **Upgrade all** button to the Base prompts panel: one click upgrades all six agent stages (Understand, Draft, Check, Auto revise, Follow-up, Upgrade prompt) with the current prompt model and thinking level, replacing and saving each stage as it completes.
- Progress is shown during the run (e.g. “Upgrading 2 / 6: Draft prompt…”). If one stage fails, the remaining stages continue and the final status summarises successes and failures. Existing unsaved edits are used as the upgrade input and saved automatically.
- The single-stage “Upgrade prompt” and “Restore default” buttons keep working as before.
- All 42 tests and the agent-config E2E pass (the E2E verifies six requests with `reasoning_effort=medium`, each carrying that stage's own prompt text, and all six saved as customised).

### Highlights in v1.6.3

- Fixed GPT‑6.x not being recognised as a prompt/chat model: under the OpenAI protocol, `gpt-6.3-astra` and other numeric `gpt-*` versions were classified as “other” and filtered out of the loaded model list, so they never showed up in the OpenAI provider group.
- GPT‑6.x text models now load under the OpenAI protocol and are marked as vision-capable; `gpt-6.3-astra` is also included in the curated OpenAI prompt-model list.
- When a relay exposes OpenAI-family chat models through its Gemini-compatible endpoint, those models now stay selectable under the Gemini protocol too, and survive save / reopen.
- All 42 tests plus the model-presets E2E pass (the E2E loads `gpt-6.3-astra` through both the OpenAI and Gemini protocols).

### Highlights in v1.6.2

- Fixed the API key “Show” button doing nothing for a saved key: previously the saved key was not placed in the input, so the button only changed the type of an empty field.
- Now clicking “Show” decrypts and displays the saved key on demand; “Hide” turns it back into dots. It stays hidden by default and only shows on click.
- Typed replacement keys still toggle normally; the hint text was updated.

### Highlights in v1.6.1

- Added the **xhigh (“Very high”)** thinking level: the choices are now Default / Low / Medium / High / Very high / Max, covering GPT-6.3's five fixed levels low / medium / high / xhigh / max.
- OpenAI-compatible requests send `reasoning_effort: "xhigh"`; Gemini 3 sends `thinkingLevel: "xhigh"` (Gemini 2.5 maps it to a larger `thinkingBudget`; max normalises to xhigh, the highest available); Claude accepts xhigh through `output_config.effort`.
- All 42 tests and the thinking-level / base-prompt E2E continue to pass.

### Highlights in v1.6.0

- Prompt-polish agent now has a **Thinking level** control: Default / Low / Medium / High / Max. The choice applies to every agent stage (understand, draft, check, revise, follow-up) and to “Upgrade prompt”; Default sends no extra field and keeps the previous behavior.
- Per-protocol mapping: OpenAI-compatible / DeepSeek uses `reasoning_effort`; Gemini 3+ uses `thinkingLevel` (2.5 series uses `thinkingBudget`); Claude uses `output_config.effort`. Support differs by model — switch back to Default if a model rejects the parameter.
- New expandable **Base prompts** panel: view and edit the six agent system prompts (Understand / Draft / Check / Auto revise / Follow-up / Upgrade prompt). Click “Save changes” to persist them in local `agent-prompts.json`; the next polish or upgrade immediately uses your version.
- Every base prompt has an **Upgrade prompt** button: the current prompt model judges whether it is reasonable, produces a complete upgraded prompt, and automatically replaces and saves it — using the currently selected thinking level. “Restore default” is available too.
- If a base prompt edit is unsaved, Start is blocked with a reminder to save or restore the default, so the old prompt is never silently used.
- 42 unit tests pass (thinking-level mapping / request fields / upgrade-result parsing), plus the new thinking-level + base-prompt edit/save/upgrade/restore E2E passes.

### Highlights in v1.5.2

- All five agent stage prompts now state explicitly that the user's text is an image-generation prompt for an image generation / editing model, that the output will be sent directly to that model, and that it is not a chat question — do not output answers, suggestions, reviews or “optimization notes”.
- The user content in every stage is now labelled “Original prompt (the user's description for image generation)”.

### Highlights in v1.5.1

- Redesigned the generating state: the old result / sample art is no longer blurred under a dark backdrop, and the dark loader card is gone. It now uses the same light dotted canvas and a white glass progress card showing progress, elapsed time and the current prompt.
- While generating, previous results and sample artwork are hidden; the top chip and bottom caption change to “Generating / Creating your first work” instead of the stale “Waiting for the first work / Sample preview”.
- Added a hint for the random seed: leave it empty for a random result; reusing the same number with the same prompt and settings makes it easier to reproduce an image (1–10 digits; shown only for models that support it). Gemini image models currently send the seed to the API.
- All 39 tests plus the generating-state / seed E2E pass.

### Highlights in v1.5.0

- Prompt optimization is now a **prompt polish agent**: instead of one model call, a bounded loop in the main process reads your description, extracts a locked checklist, asks you about ambiguities, drafts, checks item by item, revises automatically when the check finds issues (up to 2 times), and delivers the result.
- The locked checklist is visible: must-keep facts and constraints. You can answer the agent's questions (or skip them) in the dialog, and after the result you can keep talking to it — e.g. “emphasize the warm light” — for another pass.
- New four-step progress bar, question card, checklist tags, check result and follow-up input. The result is still never applied automatically; replace/append only happens after you confirm, and generating an image is always a separate step.
- Keeps the fidelity rules: the original description is a fixed spec, zero additions, numbers/colors/directions/negations must remain; “Add visual detail” still warns that it adds details not in the original.
- Tests 34 → 39 (5 new agent-orchestration tests); the prompt-agent E2E passes.

### Highlights in v1.4.0

- Redesigned the empty workspace: a light split hero (title, actions and steps on the left; sample art cards on the right) replaces the old full-bleed dark image with text over it.
- Added three clickable inspiration cards: Aurora Night / Chinese landscape poster / Cream-style product shot. Clicking one fills the prompt box on the left so it can be edited before generating.
- Adapted for the minimum 1180×700 window and for English, Traditional Chinese and Japanese UIs.
- All 34 unit tests pass, plus new empty-state layout and language-switch E2E checks.

### Highlights in v1.3.1

- Fixed “deleted works in the app but images remain in `assets`”: deleting a work now also removes its uploaded reference images (`up-*`) and their thumbnails.
- Uploaded-reference thumbnails are now referenced by records; they are deleted only when no remaining work uses them, so shared references are never removed by mistake.
- On startup, unreferenced leftover images and thumbnails in `assets/` are swept automatically (skipped when `library.json` is missing or corrupt).
- Tests 31 → 34: asset reference and orphan-cleanup tests.

### Highlights in v1.3.0

- Model settings now has **provider presets**: image models can pick OpenAI / Google Gemini / Custom proxy; prompt models can pick OpenAI / Google Gemini / Anthropic Claude / DeepSeek / Custom proxy.
- Built-in providers automatically fill their official Base URL, protocol and a curated model list (GPT Image 2.6, Gemini 3 Pro Image, Claude Sonnet, DeepSeek Chat and more) — no need to click Load models first. Load models still verifies the connection and fetches the account's real model list.
- **Custom proxy** is a separate user-configurable option: name it (shown in the main UI), set its Base URL and protocol, then load models or add a model ID manually.
- Tests grew from 28 to 31: provider presets and normalized model lists.

### Highlights in v1.2.2

- Prompt optimization now starts **only when you ask**: clicking Refine opens the dialog without calling the model; choose a style and click **Start optimizing** to send the request.
- Switching optimization styles clears the old result and waits for you to click Start optimizing again — it never sends a request automatically.
- After a result exists the button becomes **Regenerate**; **Replace original / Append to original** only appear once there is a result.

### Highlights in v1.2.1

- Prompt-optimization progress feedback: reasoning models stream `reasoning_content` (plus Gemini thought parts and Claude `thinking_delta`). While waiting, the dialog now shows “**The model is thinking…**” with elapsed seconds (e.g. `12s`), then switches to “Writing the optimized prompt…” when content starts. Thinking time is no longer mistaken for a freeze.
- Note: v1.2.0 produced the same result, but its UI showed nothing during the reasoning phase. Reasoning prompt models such as DeepSeek-V4.1-Flash still take that time; pick a non-reasoning text model in Model settings for faster replies.

### What's new in v1.2.0

- **Prompt optimization upgrade**: Conservative polish / Add visual detail / Tighten & condense / English prompt / My own instructions — each with its own system prompt; custom instructions up to 200 characters.
- **Streaming results** in a side-by-side dialog, with **Replace original**, **Append to original**, **Regenerate** and cancel-mid-stream; **Undo refinement** still restores the previous text. Reference images are passed to vision-capable prompt models.
- **In-app updates from GitHub Releases**: check, see download progress, restart and install from About; startup auto-check can be turned off there. Uses electron-updater and the release's `latest.yml`.
- Tests grew from 18 to 28: prompt modes, streaming on all three protocols and the updater state machine.
- Includes the v1.1.3 1K/2K/4K sizes, same-group version numbers and contiguous numbering fixes.

### v1.1.3 recap

- GPT Image 2-family models expose 1K / 2K / 4K and send the official pixel sizes per aspect ratio (e.g. 16:9 4K = 3840×2160, 3:2 4K = 3520×2336).
- Dual model settings, multiple reference images, custom aspect ratios, grouped gallery and four-language UI.

## Known limitations

- You need your own API key and a compatible endpoint. No credits, proxy or built-in key are included.
- Relay compatibility varies. Add an unsupported model ID manually under Advanced settings, or use an official endpoint.
- No mask-based inpainting, outpainting or upscaling yet; image generation requests still cannot be cancelled mid-flight (prompt optimization can).
- Upgrading from v1.1.3 or earlier to v1.2.0 needs one manual install; in-app updates work for later versions. New GitHub Releases must include the installer, its `.blockmap` and `latest.yml`.
- Up to 8 reference images; each upload ≤ 15 MB (PNG / JPG / WebP).
- Some low-level errors returned directly by the server or main process may still be in Chinese; the interface frame, buttons, states and dialogs follow the selected language.
- The current release is a Windows x64 installer; no macOS / Linux builds are provided.

---

<div align="center">
  <p>Designed and developed by <strong>@爆小鹿</strong> · If Xiaolu Huijing helps you, consider giving the repo a ⭐</p>
  <p><a href="https://github.com/luckamuu/xiaolu-image-studio">github.com/luckamuu/xiaolu-image-studio</a></p>
</div>
