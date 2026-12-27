<div align="center">
  <p><a href="README.md">English</a> | <a href="README.zh-CN.md">简体中文</a> | <strong>繁體中文</strong> | <a href="README.ja.md">日本語</a></p>
  <img src="build/icon.png" width="118" alt="小鹿繪境圖標" />
  <h1>小鹿繪境 · Xiaolu Huijing Image Studio</h1>
  <p>一個屬於你的本地 AI 圖像創作工作臺：文生圖、帶圖改圖、繼續修改、版本分組圖庫，四語言界面。</p>
  <p>
    <a href="https://github.com/luckamuu/xiaolu-image-studio/releases/latest"><img src="https://img.shields.io/badge/release-v1.6.3-3b82f6?style=flat-square" alt="release v1.6.3" /></a>
    <img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-0ea5e9?style=flat-square" alt="Windows 10 / 11 x64" />
    <img src="https://img.shields.io/badge/Electron-45.8.2-47848f?style=flat-square&logo=electron&logoColor=white" alt="Electron 45.8.2" />
    <img src="https://img.shields.io/badge/tests-42%20passed-22c55e?style=flat-square" alt="42 tests passed" />
    <img src="https://img.shields.io/badge/UI-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87%20%7C%20%E7%B9%81%E9%AB%94%E4%B8%AD%E6%96%87%20%7C%20English%20%7C%20%E6%97%A5%E6%9C%AC%E8%AA%9E-8b5cf6?style=flat-square" alt="簡體中文 / 繁體中文 / English / 日本語" />
  </p>
  <p>
    <a href="#下載">下載</a> ·
    <a href="#界面預覽">界面預覽</a> ·
    <a href="#主要功能">主要功能</a> ·
    <a href="#快速開始">快速開始</a> ·
    <a href="#base-url-怎麼填">Base URL</a> ·
    <a href="#開發與構建">開發</a>
  </p>
</div>

> 作者：**@爆小鹿**（GitHub：[@luckamuu](https://github.com/luckamuu)） · 倉庫：[luckamuu/xiaolu-image-studio](https://github.com/luckamuu/xiaolu-image-studio)

小鹿繪境把「一個出圖模型 + 一個可選提示詞模型」做成輕量的本地工作臺：在左邊寫提示詞、放參考圖、調參數，在右邊看結果、繼續修改；所有版本自動收進本地圖庫。API Key 經 Windows 系統加密，只保存在這臺電腦上。

## 下載

**[⬇️ 前往 Releases 下載最新版安裝包](https://github.com/luckamuu/xiaolu-image-studio/releases/latest)**

- 當前版本：**v1.6.3**（Windows 10 / 11 · x64）
- 安裝包：`Xiaoluhuijing-Image-Studio-Setup-1.6.3-x64.exe`
- 雙擊安裝，選擇安裝目錄；安裝完成後會創建桌面和開始菜單快捷方式（「小鹿繪境」）。
- 需要自己的 API Key，軟件不附帶任何額度或內置 Key。
- 當前安裝包**未配置代碼簽名證書**；Windows SmartScreen 可能提示「未知發佈者」，可點「更多信息 → 仍要運行」。安裝包 SHA-256 會寫在對應 Release 的說明裡，可自行校驗。

> 數據和 API 設置保存在 `%APPDATA%\小鹿繪境`（圖片在 `assets/`，圖庫在 `library.json`，設置在 `settings.json`）。升級安裝不會清空本地圖庫；卸載前建議自行備份。

## 界面預覽

| 創作頁 | 圖庫（分組管理） |
| --- | --- |
| ![創作頁](docs/screenshots/creation.png) | ![圖庫](docs/screenshots/gallery.png) |
| 左側創作欄、右側結果畫布，同組版本用 `‹ 3 / 3 ›` 切換 | 搜索、多選移動/刪除、拖拽分組，點卡片回到創作頁 |
| **模型設置** | **English 界面** |
| ![模型設置](docs/screenshots/settings.png) | ![English 界面](docs/screenshots/creation-en.png) |

> 截圖使用內置測試用演示圖片和演示配置，並非真實賬號內容。右上角地球圖標可切換到 簡體中文 / 繁體中文 / English / 日本語。

## 主要功能

- 🎨 **文生圖 & 繼續修改**：選中文生圖結果點「繼續修改」，結果會成為唯一的修改來源；修改提示詞後再生成，新結果和舊版本自動歸入同一作品組。**多張參考圖請用「添加圖片」主動添加**（最多 8 張，可調整順序），「繼續修改」不會累加參考圖。
- 🖼️ **多參考圖**：一次可添加多張 PNG / JPG / WebP（單張 ≤ 15 MB），編號為「參考圖一 / 參考圖二…」；提示詞裡可寫「參考圖二修改圖一」，按列表順序對應。
- 🗂️ **本地圖庫**：頂欄「創作 | 圖庫」切換。左側分組（全部作品 / 未分組 / 我的分組），右側作品網格；支持搜索、新建分組、重命名、解散、整組刪除、多選移動、全選刪除，也可以把作品卡片拖到左側分組。點任意作品回到創作頁載入。
- 🌐 **四語言界面**：右上角地球下拉可切換 **簡體中文 / 繁體中文 / English / 日本語**；選擇保存在本機，重啟後保留。主界面、模型設置、圖庫、彈窗、按鈕提示和動態狀態都會跟隨切換；用戶寫的提示詞不會被自動翻譯。
- ⚙️ **雙模型設置**：只保留「圖片模型（必填）」和「提示詞模型（可選）」兩張卡片：**Base URL → 接口格式 → API Key → 加載模型 → 選擇模型 → 保存並使用**。支持手動填寫模型 ID；圖片模型可設置「支持改圖」。
- 🧩 **多接口**：圖片模型支持 **OpenAI 兼容 / Gemini**；提示詞模型額外支持 **Claude / Anthropic**。DeepSeek 等文本模型走 OpenAI 兼容接口。
- ✨ **提示詞優化**：使用獨立的提示詞模型（OpenAI 兼容、Claude、Gemini）流式改寫提示詞。5 種方式：**保守潤色、細節擴寫、精簡提純、英文提示詞、按我的要求**；彈窗左右對照原文與結果，確認後可選「替換原文」或「追加到原文」，支持「重新生成」、取消與「撤銷潤色」。潤色時會帶上參考圖供視覺模型理解。
- 📐 **畫面參數**：按模型能力顯示 1K/2K/4K、畫質、輸出格式、生成數量、隨機種子等；支持預設比例，也支持自定義 `寬 : 高`（1–999，由模型/應用換算成對應尺寸）。
- 🖥️ **結果操作**：對比原圖、導出下載、同一作品組內的版本 `‹ ›` 切換；生成過程有預計進度和預計耗時（僅估算）。
- 🔄 **GitHub Releases 應用內更新**：在「關於」裡點「檢查更新」，發現新版本後可下載並重啟安裝；安裝版啟動時會自動檢查（可在「關於」關閉）。更新只訪問 GitHub Releases，不傳送提示詞或圖片。
- 🔐 **數據留在本機**：圖片、提示詞、參數、版本關係和生成耗時保存在本地；API Key 經 Electron `safeStorage`（Windows DPAPI）加密保存，界面不回顯已保存的 Key；應用沒有遙測。除向 GitHub Releases 檢查更新外，只有你配置的 Base URL 會收到提示詞、參考圖和生成/潤色請求。

## 快速開始

1. **安裝並打開** 小鹿繪境。首次打開是空白工作臺。
2. 點左上角 **模型設置**。
3. 配置 **圖片模型**：
   - 填「請求地址 Base URL」；
   - 選「接口格式」（OpenAI 兼容 / Gemini）；
   - 填 API Key，點模型欄右上角的 **加載模型**；
   - 從下拉框選擇模型（例如 `gemini-3-pro-image` / 你的中轉站提供的生圖模型）；
   - 如果模型列表裡沒有，可在「高級設置 → 手動填寫模型 ID」添加，並勾選「支持改圖」。
4. 可選：在右側 **提示詞模型** 卡片點「啟用」，按同樣順序配置一個文本模型（OpenAI 兼容 / Claude / Gemini），然後 **保存並使用**。
5. 寫完提示詞（`Ctrl + Enter` 也可以生成），可選：
   - 點 **添加圖片** 加參考圖（可多張，注意列表順序）；
   - 設置比例（含自定義）、分辨率/畫質、生成數量等；
   - 點 **生成圖片**。
6. 出圖後：
   - 點結果旁的 `‹ ›` 查看同組其它版本；
   - 點 **繼續修改** 把該結果設為修改來源，改提示詞後再生成；
   - 點 **對比原圖** 查看第一張參考圖，點 **下載** 導出圖片。
7. 頂欄切到 **圖庫** 管理作品：搜索、多選「移動到…」、刪除、新建/重命名/刪除分組、把卡片拖到左側分組。點擊卡片會回創作頁並載入該作品。
8. 想優化提示詞：點提示詞區域右上角的 **潤色**，選一種優化方式（保守潤色 / 細節擴寫 / 精簡提純 / 英文提示詞 / 按我的要求），預覽後點 **替換原文** 或 **追加到原文**；可 **重新生成**，套用後可點 **撤銷潤色** 恢復原文。
9. 界面語言在右上角地球圖標切換：簡體中文 / 繁體中文 / English / 日本語。
10. 升級：點右上角 **?** 打開「關於」→ **檢查更新**；安裝版啟動時也會自動檢查 GitHub Releases。

## Base URL 怎麼填

這是最容易填錯的一項。**Base URL 是接口的根地址，不是完整的請求地址**；具體路徑（如 `/chat/completions`、`/images/generations`、`/images/edits`、`/models`）由應用拼接，**不要自己寫進去**，也不要寫末尾多餘的斜槓。

| 接口格式 | 典型 Base URL | 說明 |
| --- | --- | --- |
| OpenAI 兼容 | `https://api.openai.com/v1` | 官方 OpenAI 中轉請填到 `/v1`；**只填域名（無路徑）時應用會自動補 `/v1`**。 |
| OpenAI 兼容 · DeepSeek | `https://api.deepseek.com` 或 `https://api.deepseek.com/v1` | 用於提示詞模型；DeepSeek 走 OpenAI 協議。 |
| OpenAI 兼容 · 中轉站 | 例如 `https://relay.example.com/v1` | **照服務商文檔裡的 Base URL 原樣填**；如果它是 `https://xxx.com/api/v1` 也完整照填，不要只填域名。 |
| Gemini | `https://generativelanguage.googleapis.com` | 官方地址可以只填域名（默認使用 `v1beta`）；也可以帶 `/v1beta` 或 `/v1`，應用會識別並去掉、再按對應版本拼接。中轉站按它提供的 Gemini 兼容地址填。 |
| Claude / Anthropic | `https://api.anthropic.com` | 只用於提示詞模型；帶不帶 `/v1` 都可以，應用會統一處理。Anthropic 官方 API 不生成圖片。 |

幾個要點：

- **OpenAI 兼容大約 90% 的情況需要寫到 `/v1`**。例如官方是 `https://api.openai.com/v1`，常見的 One API / New API 中轉是 `https://你的中轉域名/v1`；如果只填 `https://api.openai.com`，應用會自動補成 `/v1`。但中轉站如果要求的是 `/api/v1`、`/openai/v1` 這類前綴，就**必須完整手填**，不能只寫域名。
- ❌ 不要填 `https://api.openai.com/v1/chat/completions`、`.../v1/images/generations` 或 `.../v1/models`，這些是應用拼接後的完整路徑，填進 Base URL 會變成重複路徑並報 404。
- Gemini 官方默認走 `v1beta`；如果你明確要 `v1`，可以填 `https://generativelanguage.googleapis.com/v1`。不要把 `/v1beta/models/...` 這類完整接口路徑當 Base URL。
- **Base URL 與接口格式必須對應**：OpenAI 兼容格式不會自動變成 Gemini 協議。切換接口格式後，應用不會改你已經填的 Base URL，但會清空已加載的模型，需要重新「加載模型」。
- 填完 Base URL + API Key 後先點 **加載模型** 驗證連通；如果 404，優先檢查是不是多填/少填了 `/v1` 或路徑前綴；如果 401 / 403，檢查 Key 是否有效以及是否有該模型權限。
- 請求只發送到你填寫的 Base URL。中轉站必須真的實現了對應的 OpenAI / Gemini / Anthropic 接口；不兼容時可在「高級設置」手動添加模型 ID 或換官方接口。

### 三種接口各能做什麼

| 協議 | 圖片模型 | 提示詞模型 | 說明 |
| --- | --- | --- | --- |
| OpenAI 兼容 | ✅ 生成 / 改圖 / 模型列表 | ✅ 潤色 | 支持官方 OpenAI、DeepSeek 以及兼容中轉站；按 OpenAI SDK 的路徑拼接。 |
| Gemini | ✅ 生成 / 改圖 / 模型列表 | ✅ 潤色 | 支持官方 Google Gemini 及兼容地址；圖片參數包含比例、分辨率等。 |
| Claude / Anthropic | ❌ | ✅ 潤色 / 模型列表 | Anthropic Messages API 只輸出文本，所以只能作為提示詞模型。 |

模型能力由內置規則與模型 ID 推斷，不是所有中轉站都會返回完整能力描述。手動添加的未知模型只發送最保守的官方字段；勾選「支持改圖」後才允許送參考圖。

## 界面語言

右上角地球圖標可切換四種界面語言。切換後立即生效，並保存在本機 `localStorage`，重啟仍保持選擇。

- **簡體中文**（默認）
- **繁體中文**
- **English**
- **日本語**

界面語言只翻譯應用界面文案，不會翻譯你寫的提示詞、作品名稱或圖片裡的文字。提示詞優化預設保持用戶原文的語言；要得到英文提示詞，請選擇「英文提示詞」優化方式。

## 數據、安全與隱私

- API Key 只在 Electron 主進程處理，通過 `safeStorage`（Windows 上由系統 DPAPI 保護）加密後寫入 `%APPDATA%\小鹿繪境\settings.json`；渲染頁面（界面）不保存也不回顯已保存的 Key。
- 生成圖片由主進程接收並保存到本地 `%APPDATA%\小鹿繪境\assets`；縮略圖和圖庫關係也保存在本地。
- 界面通過只讀自定義協議 `hj-media://asset/...` 從本地圖庫加載圖片；渲染進程啟用了上下文隔離、沙箱和 CSP，未開啟 Node 集成。
- 沒有遙測。應用只會為檢查更新訪問 GitHub Releases（可在「關於」關閉自動檢查），且不傳送提示詞或圖片；除此之外，只有你在「模型設置」裡填寫的 Base URL 會收到提示詞、參考圖和生成/潤色請求。API Key 不會寫入日誌。
- 刪除作品/分組前會二次確認；刪除作品會清理未被其它記錄引用的圖片和縮略圖。仍被保留作品作為參考圖使用的文件不會被誤刪。
- 提示詞和圖片可能包含敏感內容，項目和作者不會上傳你的圖庫；請自行備份 `%APPDATA%\小鹿繪境`。

## 開發與構建

需要 **Windows + Node.js ≥ 22.12 + pnpm 10+**。

```powershell
pnpm install
pnpm start        # 開發模式啟動 Electron
pnpm test         # 提示詞模式/流式接口/更新狀態機/服務商預設/資源清理/潤色 Agent/思考等級測試（當前 42 項全過）
pnpm dist         # 打包 x64 NSIS 安裝包到 release/
pnpm dist:dir     # 只生成 release/win-unpacked/
pnpm dist:publish # 打包並發佈到 GitHub Releases（需要 GH_TOKEN）
```

構建使用 Electron 45.8.2 與 electron-builder 26.18.0。國內網絡下可以在運行前設置 `ELECTRON_MIRROR`、`electron_config_cache`、`ELECTRON_BUILDER_BINARIES_MIRROR` 使用鏡像。

### 目錄結構

```text
src/main/                 Electron 主進程、本地存儲、API 適配層
  providers/              OpenAI / Gemini / Anthropic 官方 SDK 封裝
  prompt-modes.js         5 種提示詞優化模式與 System Prompt
  updater.js              GitHub Releases 更新狀態機（electron-updater）
src/preload/              contextBridge 安全橋接
src/renderer/             界面（HTML / CSS / JS）
  i18n.js / i18n.css      四語言界面語言包與切換
  gallery.css             圖庫頁樣式
  prompt-update.css       提示詞優化彈窗與更新卡片樣式
  assets/                 應用圖標
build/                    程序圖標、安裝器美術資源與獨立卸載器源碼
test/                     Provider 測試、mock server 與演示圖
scripts/                  圖標 / 安裝器資源生成腳本
docs/screenshots/         README 使用的界面截圖
release/                  打包輸出（已 gitignore）
```

### 本地測試

- `pnpm test`：42 項測試，覆蓋 OpenAI / Gemini / Anthropic 適配、多參考圖、自定義比例、提示詞 5 種模式與指令校驗、三協議流式優化、更新狀態機、服務商預設與模型正規化、資源引用與孤兒清理、提示詞潤色 Agent 編排、思考等級映射與基準提示詞升級解析，以及錯誤信息不洩露 Key。
- 另做過真實 Electron 聯調（本地官方格式 mock server）：模型設置保存/讀取、文生圖、繼續修改、多參考圖、上傳參考圖、401 錯誤、手動模型、提示詞優化（流式/模式切換/自定義要求/替換/追加/撤銷/取消）、更新卡片與重啟持久化。
- 圖庫 E2E（臨時副本）：搜索、建組、重命名、多選移動、拖拽歸類、整組刪除 + 文件清理、解散、全選刪除、空狀態、同組版本切換。
- 界面語言：簡體 / 繁體 / English / 日本語 切換與刷新保持；英文模式掃描主界面、模型設置、圖庫和彈窗的文案及屬性無漏翻。

## 版本亮點 · v1.6.3

- 修復 GPT‑6.x 無法被識別為提示詞模型：在 OpenAI 協議下，`gpt-6.3-astra` 等 `gpt-*` 數字版本被判定為「其他」並從載入結果中過濾，導致 OpenAI 服務商組一直載入不出來。
- 現在 OpenAI 協議下 GPT‑6.x 會作為文字模型載入，並標記為支援視覺；OpenAI 預設的提示詞模型列表也加入了 `gpt-6.3-astra`。
- 中轉站透過 Gemini 相容接口回傳 OpenAI 系聊天模型時，Gemini 協議下也會保留這些模型；儲存後重新開啟也不會遺失。
- 42 項測試和模型預設 E2E 通過（E2E 在 OpenAI 與 Gemini 兩種協議下都載入了 `gpt-6.3-astra`）。

### v1.6.2 亮點

- 修復模型設定裡「顯示」對已儲存 API Key 點了沒反應：之前已儲存的 Key 預設不會填入輸入框，按鈕只是切換了空輸入框的類型。
- 現在點「顯示」會按需在本機解密並顯示已儲存的 Key，再點「隱藏」恢復圓點；預設仍然隱藏，只有點擊時才回顯。
- 手動輸入新 Key 時的顯示 / 隱藏照常可用；提示文案已更新。

### v1.6.1 亮點

- 補充「**極高（xhigh）**」思考檔位：現在是 預設 / 低 / 中 / 高 / 極高 / 最高，覆蓋 GPT-6.3 的 low / medium / high / xhigh / max 五檔。
- OpenAI 相容接口直接傳送 `reasoning_effort: "xhigh"`；Gemini 3 系列傳送 `thinkingLevel: "xhigh"`（Gemini 2.5 映射為更充足的 `thinkingBudget`，max 歸一到可用的最高 xhigh）；Claude 的 `output_config.effort` 支援 xhigh。
- 42 項測試和思考等級 / 基準提示詞 E2E 繼續通過。

### v1.6.0 亮點

- 提示詞潤色 Agent 新增「**思考等級**」：預設 / 低 / 中 / 高 / 最高。選擇會用於 Agent 的每個階段（理解、起草、核對、修訂、後續修改），也用於「升級提示詞」；留「預設」時不額外傳參數，保持原本行為。
- 各協議映射：OpenAI 相容 / DeepSeek 用 `reasoning_effort`；Gemini 3+ 用 `thinkingLevel`（2.5 系列用 `thinkingBudget`）；Claude 用 `output_config.effort`。不同模型支援不同；若不支援，改回「預設」即可。
- 新增可展開的「**基準提示詞**」面板：可檢視並編輯 Agent 六個階段的系統提示詞（理解描述 / 起草提示詞 / 逐項核對 / 自動修訂 / 後續修改 / 升級提示詞）。修改後點「儲存修改」會持久保存到本機 `agent-prompts.json`，下一次潤色 / 升級立即使用你的版本。
- 每份基準提示詞都有「**升級提示詞**」：用目前提示詞模型判斷是否合理，產生完整新版並自動替換、保存；這個升級也使用目前選擇的思考等級。另有「恢復預設」。
- 如果改了基準提示詞但還沒保存，點開始潤色會提示先保存或恢復預設，不會用舊版悄悄運行。
- 42 項單元測試通過（新增思考等級映射 / 請求參數 / 升級結果解析測試），新增的思考等級 + 基準提示詞編輯 / 儲存 / 升級 / 恢復預設 E2E 通過。

### v1.5.2 亮點

- 潤色 Agent 的五個階段系統提示都明確寫出：使用者原文是交給圖像生成 / 圖像編輯模型的生圖提示詞，輸出的提示詞會直接拿來生圖，不是聊天問題或解釋請求；不要輸出回答、建議、評價或「優化說明」。
- 每一步發給模型的使用者內容也改標為「原始提示詞（這是使用者用來生圖的描述）」。

### v1.5.1 亮點

- 重做生成中界面：不再把舊作品 / 示例畫模糊壓暗，也不再用深色載入卡；改為與空狀態一致的淺色點陣畫布 + 白色玻璃進度卡，顯示進度、已用時和目前提示詞。
- 生成中隱藏舊作品與示例畫，頂欄和底部說明改成「正在生成 / 正在創作第一張作品」，不再顯示過時的「等待第一張作品 / 示例預覽」。
- 隨機種子增加說明：留空＝每次隨機；填同一串數字並配合相同提示詞和參數，更容易復現同一畫面（1–10 位數字；僅支援該參數的模型顯示）。目前 Gemini 圖片模型會把種子傳給介面。
- 39 項測試與生成中界面 / 種子 E2E 全部通過。

### v1.5.0 亮點

- 「優化提示詞」升級為「**提示詞潤色 Agent**」：不再是一次模型呼叫，而是由主程序編排的保真循環——理解並提取保真清單 → 有歧義先提問 → 起草 → 逐項核對 → 發現問題自動修訂（最多 2 次）→ 交付結果。
- 保真清單可見：列出必須保留的事實與限制條件；可以在彈窗裡回答 Agent 的問題或跳過，出結果後還能繼續說「更強調暖光」讓它繼續修改。
- 新增四步進度條、提問卡、清單標籤、核對結果與追問輸入框；結果必須由你確認才會替換或追加，不會自動改提示詞或開始生圖。
- 沿用保真潤色規則：原文是不可變更的規格、零新增、數字 / 顏色 / 方位 / 否定等必須保留；「細節擴寫」仍會明確提示會補充原文未寫的細節。
- 單元測試 34 → 39（新增 5 項 Agent 編排測試）；提示詞 Agent E2E 全部通過。

### v1.4.0 亮點

- 重做右側空狀態：淺色分欄引導（左側標題、操作與步驟，右側示例畫卡），取代原來深色整圖壓字。
- 底部新增 3 個可點擊的靈感示例：極光之夜 / 國風山水海報 / 奶油風產品圖；點一下把對應提示詞填入左側輸入框，可繼續修改再生成。
- 適配最小 1180×700 視窗，以及英語 / 繁體中文 / 日語介面。
- 34 項單元測試全部通過；新增空狀態佈局與語言切換 E2E 檢查。

### v1.3.1 亮點

- 修復「工作台刪除了作品，`assets` 裡還留著圖片」：刪除作品時現在會一併清理它引用的上傳參考圖（`up-*`）及對應縮圖。
- 上傳參考圖的縮圖會隨生成記錄一起被引用；只有不再被任何作品引用時才會刪除，仍被其它作品用到的參考圖不會被誤刪。
- 啟動時自動清理 `assets/` 中未被 `library.json` 引用的遺留圖片和縮圖（`library.json` 缺失或損壞時跳過清理）。
- 測試 31 → 34：新增資源引用與孤兒清理測試。

### v1.3.0 亮點

- 模型設置新增「服務商」預設：圖片模型可選 OpenAI / Google Gemini / 自訂代理；提示詞模型可選 OpenAI / Google Gemini / Anthropic Claude / DeepSeek / 自訂代理。
- 內置服務商自動帶出官方 Base URL、接口協議與常見模型列表（GPT Image 2.6 / Gemini 3 Pro Image / Claude Sonnet / DeepSeek Chat 等），不用先點「加載模型」；也可以點「加載模型」驗證連接並拉取帳號實際可用列表。
- 「自訂代理」改成獨立的自訂入口：可填代理名稱（顯示在主界面）、Base URL、接口格式，加載模型或手動添加模型 ID。
- 測試從 28 項增至 31 項：新增服務商預設與模型正規化測試。

### v1.2.2 亮點

- 提示詞優化改為**手動開始**：點「潤色」只打開優化彈窗，不再自動請求模型；選好優化方式後點「**開始優化**」才會開始。
- 切換優化方式不會自動發送請求，只會清空舊結果並等待你再次點擊「開始優化」。
- 優化完成後按鈕變為「重新生成」；只有已有結果時才顯示「替換原文 / 追加到原文」。

### v1.2.1 亮點

- 提示詞優化的等待反饋：識別推理模型流式返回的 `reasoning_content`（以及 Gemini 的 thought、Claude 的 `thinking_delta`）。等待時顯示「**模型正在思考…**」與已用秒數（如 `12s`），正文開始輸出時切換為「正在生成優化結果…」，不再把思考等待誤認為卡住。
- 說明：v1.2.0 其實也會生成同樣的結果，只是推理階段界面沒有反饋。DeepSeek-V4.1-Flash 等推理型提示詞模型本來就要先思考一段時間；想更快可以在「模型設置」裡換成非推理型文本模型。

### v1.2.0 亮點

- **提示詞優化升級**：保守潤色 / 細節擴寫 / 精簡提純 / 英文提示詞 / 按我的要求 五種模式，各帶獨立 System Prompt；支持自定義要求（≤200 字）。
- 優化結果**流式輸出**，彈窗左右對照「原始提示詞 / 優化結果」；可 **替換原文**、**追加到原文**、**重新生成**，取消即中斷請求；套用後仍可「撤銷潤色」。帶參考圖時會一併交給視覺模型理解。
- **GitHub Releases 應用內更新**：關於彈窗可檢查更新、下載進度、重啟並安裝；啟動時自動檢查可在「關於」關閉。更新走 electron-updater + GitHub Releases 的 `latest.yml`。
- 測試從 18 項增至 28 項：新增提示詞模式、三協議流式輸出、更新狀態機測試。
- 繼承 v1.1.3 的 1K/2K/4K、按官方比例尺寸表傳送 `size`、組內版本號與連續編號修復。

### v1.1.3 回顧

- GPT Image 2 系列模型支援 1K / 2K / 4K 解析度選擇，並按官方比例尺寸表傳送 `size`（例如 16:9 4K = 3840×2160，3:2 4K = 3520×2336）。
- 雙模型設置、多參考圖、自定義比例、分組圖庫、四語言界面。

## 已知限制

- 需要自備可用的 API Key 與兼容接口；不附帶額度、代理或內置 Key。
- 不同中轉站對官方接口的兼容程度不同；不兼容的模型可在「高級設置」手動添加，或換官方接口。
- 當前沒有蒙版局部重繪、擴圖、放大等高級能力；圖片生成請求仍不可中途取消（提示詞優化可取消）。
- 從 v1.1.3 或更早版本首次升級到 v1.2.0 需要手動安裝一次；從 v1.2.0 起，後續版本才能透過應用內更新取得。發佈新版本時需同時上傳安裝包、`.blockmap` 和 `latest.yml` 到 GitHub Releases。
- 最多 8 張參考圖；單張上傳 ≤ 15 MB（PNG / JPG / WebP）。
- 部分由服務端/主進程直接返回的底層錯誤信息仍可能是中文；界面框架、按鈕、狀態和彈窗均已跟隨界面語言。
- 當前發佈為 Windows x64 安裝包；未提供 macOS / Linux 構建。

---

<div align="center">
  <p>由 <strong>@爆小鹿</strong> 設計與開發 · 如果小鹿繪境對你有幫助，歡迎給倉庫一個 ⭐</p>
  <p><a href="https://github.com/luckamuu/xiaolu-image-studio">github.com/luckamuu/xiaolu-image-studio</a></p>
</div>
