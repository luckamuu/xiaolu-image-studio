<div align="center">
  <p><a href="README.md">English</a> | <strong>简体中文</strong> | <a href="README.zh-TW.md">繁體中文</a> | <a href="README.ja.md">日本語</a></p>
  <img src="build/icon.png" width="118" alt="小鹿绘境图标" />
  <h1>小鹿绘境 · Xiaolu Huijing Image Studio</h1>
  <p>一个属于你的本地 AI 图像创作工作台：文生图、带图改图、继续修改、版本分组图库，四语言界面。</p>
  <p>
    <a href="https://github.com/luckamuu/xiaolu-image-studio/releases/latest"><img src="https://img.shields.io/badge/release-v1.6.3-3b82f6?style=flat-square" alt="release v1.6.3" /></a>
    <img src="https://img.shields.io/badge/Windows-10%20%7C%2011%20x64-0ea5e9?style=flat-square" alt="Windows 10 / 11 x64" />
    <img src="https://img.shields.io/badge/Electron-45.8.2-47848f?style=flat-square&logo=electron&logoColor=white" alt="Electron 45.8.2" />
    <img src="https://img.shields.io/badge/tests-42%20passed-22c55e?style=flat-square" alt="42 tests passed" />
    <img src="https://img.shields.io/badge/UI-%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87%20%7C%20%E7%B9%81%E9%AB%94%E4%B8%AD%E6%96%87%20%7C%20English%20%7C%20%E6%97%A5%E6%9C%AC%E8%AA%9E-8b5cf6?style=flat-square" alt="简体中文 / 繁體中文 / English / 日本語" />
  </p>
  <p>
    <a href="#下载">下载</a> ·
    <a href="#界面预览">界面预览</a> ·
    <a href="#主要功能">主要功能</a> ·
    <a href="#快速开始">快速开始</a> ·
    <a href="#base-url-怎么填">Base URL</a> ·
    <a href="#开发与构建">开发</a>
  </p>
</div>

> 作者：**@爆小鹿**（GitHub：[@luckamuu](https://github.com/luckamuu)） · 仓库：[luckamuu/xiaolu-image-studio](https://github.com/luckamuu/xiaolu-image-studio)

小鹿绘境把「一个出图模型 + 一个可选提示词模型」做成轻量的本地工作台：在左边写提示词、放参考图、调参数，在右边看结果、继续修改；所有版本自动收进本地图库。API Key 经 Windows 系统加密，只保存在这台电脑上。

## 下载

**[⬇️ 前往 Releases 下载最新版安装包](https://github.com/luckamuu/xiaolu-image-studio/releases/latest)**

- 当前版本：**v1.6.3**（Windows 10 / 11 · x64）
- 安装包：`Xiaoluhuijing-Image-Studio-Setup-1.6.3-x64.exe`
- 双击安装，选择安装目录；安装完成后会创建桌面和开始菜单快捷方式（「小鹿绘境」）。
- 需要自己的 API Key，软件不附带任何额度或内置 Key。
- 当前安装包**未配置代码签名证书**；Windows SmartScreen 可能提示「未知发布者」，可点「更多信息 → 仍要运行」。安装包 SHA-256 会写在对应 Release 的说明里，可自行校验。

> 数据和 API 设置保存在 `%APPDATA%\小鹿绘境`（图片在 `assets/`，图库在 `library.json`，设置在 `settings.json`）。升级安装不会清空本地图库；卸载前建议自行备份。

## 界面预览

| 创作页 | 图库（分组管理） |
| --- | --- |
| ![创作页](docs/screenshots/creation.png) | ![图库](docs/screenshots/gallery.png) |
| 左侧创作栏、右侧结果画布，同组版本用 `‹ 3 / 3 ›` 切换 | 搜索、多选移动/删除、拖拽分组，点卡片回到创作页 |
| **模型设置** | **English 界面** |
| ![模型设置](docs/screenshots/settings.png) | ![English 界面](docs/screenshots/creation-en.png) |

> 截图使用内置测试用演示图片和演示配置，并非真实账号内容。右上角地球图标可切换到 简体中文 / 繁體中文 / English / 日本語。

## 主要功能

- 🎨 **文生图 & 继续修改**：选中文生图结果点「继续修改」，结果会成为唯一的修改来源；修改提示词后再生成，新结果和旧版本自动归入同一作品组。**多张参考图请用「添加图片」主动添加**（最多 8 张，可调整顺序），「继续修改」不会累加参考图。
- 🖼️ **多参考图**：一次可添加多张 PNG / JPG / WebP（单张 ≤ 15 MB），编号为「参考图一 / 参考图二…」；提示词里可写「参考图二修改图一」，按列表顺序对应。
- 🗂️ **本地图库**：顶栏「创作 | 图库」切换。左侧分组（全部作品 / 未分组 / 我的分组），右侧作品网格；支持搜索、新建分组、重命名、解散、整组删除、多选移动、全选删除，也可以把作品卡片拖到左侧分组。点任意作品回到创作页载入。
- 🌐 **四语言界面**：右上角地球下拉可切换 **简体中文 / 繁體中文 / English / 日本語**；选择保存在本机，重启后保留。主界面、模型设置、图库、弹窗、按钮提示和动态状态都会跟随切换；用户写的提示词不会被自动翻译。
- ⚙️ **双模型设置 + 服务商预设**：只保留「图片模型（必填）」和「提示词模型（可选）」两张卡片。**预设常见服务商**：OpenAI / Google Gemini / Anthropic Claude / DeepSeek，选中自动填入官方 Base URL 与常见模型；仍可点「加载模型」拉取账号实际可用列表。**自定义代理**是独立的自定义入口：可填代理名称、Base URL、接口格式与模型。支持手动填写模型 ID；图片模型可设置「支持改图」。
- 🧩 **多接口**：图片模型支持 **OpenAI 兼容 / Gemini**；提示词模型额外支持 **Claude / Anthropic**。DeepSeek 等文本模型走 OpenAI 兼容接口。
- ✨ **提示词优化**：使用独立的提示词模型（OpenAI 兼容、Claude、Gemini）流式改写提示词。5 种方式：**保守润色、细节扩写、精简提纯、英文提示词、按我的要求**；弹窗左右对照原文与结果，确认后可选「替换原文」或「追加到原文」，支持「重新生成」、取消与「撤销润色」。润色时会带上参考图供视觉模型理解。
- 📐 **画面参数**：按模型能力显示 1K/2K/4K、画质、输出格式、生成数量、随机种子等；支持预设比例，也支持自定义 `宽 : 高`（1–999，由模型/应用换算成对应尺寸）。
- 🖥️ **结果操作**：对比原图、导出下载、同一作品组内的版本 `‹ ›` 切换；生成过程有预计进度和预计耗时（仅估算）。
- 🔄 **GitHub Releases 应用内更新**：在「关于」里点「检查更新」，发现新版本后可下载并重启安装；安装版启动时会自动检查（可在「关于」关闭）。更新只访问 GitHub Releases，不发送提示词或图片。
- 🔐 **数据留在本机**：图片、提示词、参数、版本关系和生成耗时保存在本地；API Key 经 Electron `safeStorage`（Windows DPAPI）加密保存，界面不回显已保存的 Key；应用没有遥测。除向 GitHub Releases 检查更新外，只有你配置的 Base URL 会收到提示词、参考图和生成/润色请求。

## 快速开始

1. **安装并打开** 小鹿绘境。首次打开是空白工作台。
2. 点左上角 **模型设置**。
3. 配置 **图片模型**：
   - 填「请求地址 Base URL」；
   - 选「接口格式」（OpenAI 兼容 / Gemini）；
   - 填 API Key，点模型栏右上角的 **加载模型**；
   - 从下拉框选择模型（例如 `gemini-3-pro-image` / 你的中转站提供的生图模型）；
   - 如果模型列表里没有，可在「高级设置 → 手动填写模型 ID」添加，并勾选「支持改图」。
4. 可选：在右侧 **提示词模型** 卡片点「启用」，按同样顺序配置一个文本模型（OpenAI 兼容 / Claude / Gemini），然后 **保存并使用**。
5. 写完提示词（`Ctrl + Enter` 也可以生成），可选：
   - 点 **添加图片** 加参考图（可多张，注意列表顺序）；
   - 设置比例（含自定义）、分辨率/画质、生成数量等；
   - 点 **生成图片**。
6. 出图后：
   - 点结果旁的 `‹ ›` 查看同组其它版本；
   - 点 **继续修改** 把该结果设为修改来源，改提示词后再生成；
   - 点 **对比原图** 查看第一张参考图，点 **下载** 导出图片。
7. 顶栏切到 **图库** 管理作品：搜索、多选「移动到…」、删除、新建/重命名/删除分组、把卡片拖到左侧分组。点击卡片会回创作页并载入该作品。
8. 想优化提示词：点提示词区域右上角的 **润色** 打开弹窗，选一种优化方式（保守润色 / 细节扩写 / 精简提纯 / 英文提示词 / 按我的要求），再点 **开始优化**；预览后点 **替换原文** 或 **追加到原文**。可 **重新生成**，应用后可点 **撤销润色** 恢复原文。
9. 界面语言在右上角地球图标切换：简体中文 / 繁體中文 / English / 日本語。
10. 升级：点右上角 **?** 打开「关于」→ **检查更新**；安装版启动时也会自动检查 GitHub Releases。

## Base URL 怎么填

这是最容易填错的一项。**Base URL 是接口的根地址，不是完整的请求地址**；具体路径（如 `/chat/completions`、`/images/generations`、`/images/edits`、`/models`）由应用拼接，**不要自己写进去**，也不要写末尾多余的斜杠。

| 接口格式 | 典型 Base URL | 说明 |
| --- | --- | --- |
| OpenAI 兼容 | `https://api.openai.com/v1` | 官方 OpenAI 中转请填到 `/v1`；**只填域名（无路径）时应用会自动补 `/v1`**。 |
| OpenAI 兼容 · DeepSeek | `https://api.deepseek.com` 或 `https://api.deepseek.com/v1` | 用于提示词模型；DeepSeek 走 OpenAI 协议。 |
| OpenAI 兼容 · 中转站 | 例如 `https://relay.example.com/v1` | **照服务商文档里的 Base URL 原样填**；如果它是 `https://xxx.com/api/v1` 也完整照填，不要只填域名。 |
| Gemini | `https://generativelanguage.googleapis.com` | 官方地址可以只填域名（默认使用 `v1beta`）；也可以带 `/v1beta` 或 `/v1`，应用会识别并去掉、再按对应版本拼接。中转站按它提供的 Gemini 兼容地址填。 |
| Claude / Anthropic | `https://api.anthropic.com` | 只用于提示词模型；带不带 `/v1` 都可以，应用会统一处理。Anthropic 官方 API 不生成图片。 |

几个要点：

- **OpenAI 兼容大约 90% 的情况需要写到 `/v1`**。例如官方是 `https://api.openai.com/v1`，常见的 One API / New API 中转是 `https://你的中转域名/v1`；如果只填 `https://api.openai.com`，应用会自动补成 `/v1`。但中转站如果要求的是 `/api/v1`、`/openai/v1` 这类前缀，就**必须完整手填**，不能只写域名。
- ❌ 不要填 `https://api.openai.com/v1/chat/completions`、`.../v1/images/generations` 或 `.../v1/models`，这些是应用拼接后的完整路径，填进 Base URL 会变成重复路径并报 404。
- Gemini 官方默认走 `v1beta`；如果你明确要 `v1`，可以填 `https://generativelanguage.googleapis.com/v1`。不要把 `/v1beta/models/...` 这类完整接口路径当 Base URL。
- **Base URL 与接口格式必须对应**：OpenAI 兼容格式不会自动变成 Gemini 协议。切换接口格式后，应用不会改你已经填的 Base URL，但会清空已加载的模型，需要重新「加载模型」。
- 填完 Base URL + API Key 后先点 **加载模型** 验证连通；如果 404，优先检查是不是多填/少填了 `/v1` 或路径前缀；如果 401 / 403，检查 Key 是否有效以及是否有该模型权限。
- 请求只发送到你填写的 Base URL。中转站必须真的实现了对应的 OpenAI / Gemini / Anthropic 接口；不兼容时可在「高级设置」手动添加模型 ID 或换官方接口。

### 三种接口各能做什么

| 协议 | 图片模型 | 提示词模型 | 说明 |
| --- | --- | --- | --- |
| OpenAI 兼容 | ✅ 生成 / 改图 / 模型列表 | ✅ 润色 | 支持官方 OpenAI、DeepSeek 以及兼容中转站；按 OpenAI SDK 的路径拼接。 |
| Gemini | ✅ 生成 / 改图 / 模型列表 | ✅ 润色 | 支持官方 Google Gemini 及兼容地址；图片参数包含比例、分辨率等。 |
| Claude / Anthropic | ❌ | ✅ 润色 / 模型列表 | Anthropic Messages API 只输出文本，所以只能作为提示词模型。 |

模型能力由内置规则与模型 ID 推断，不是所有中转站都会返回完整能力描述。手动添加的未知模型只发送最保守的官方字段；勾选「支持改图」后才允许送参考图。

## 界面语言

右上角地球图标可切换四种界面语言。切换后立即生效，并保存在本机 `localStorage`，重启仍保持选择。

- **简体中文**（默认）
- **繁體中文**
- **English**
- **日本語**

界面语言只翻译应用界面文案，不会翻译你写的提示词、作品名称或图片里的文字。提示词优化默认保持用户原文的语言；要得到英文提示词，请选择「英文提示词」优化方式。

## 数据、安全与隐私

- API Key 只在 Electron 主进程处理，通过 `safeStorage`（Windows 上由系统 DPAPI 保护）加密后写入 `%APPDATA%\小鹿绘境\settings.json`；渲染页面（界面）不保存也不回显已保存的 Key。
- 生成图片由主进程接收并保存到本地 `%APPDATA%\小鹿绘境\assets`；缩略图和图库关系也保存在本地。
- 界面通过只读自定义协议 `hj-media://asset/...` 从本地图库加载图片；渲染进程启用了上下文隔离、沙箱和 CSP，未开启 Node 集成。
- 没有遥测。应用只会为检查更新访问 GitHub Releases（可在「关于」关闭自动检查），且不发送提示词或图片；除此之外，只有你在「模型设置」里填写的 Base URL 会收到提示词、参考图和生成/润色请求。API Key 不会写入日志。
- 删除作品/分组前会二次确认；删除作品会清理未被其它记录引用的图片和缩略图。仍被保留作品作为参考图使用的文件不会被误删。
- 提示词和图片可能包含敏感内容，项目和作者不会上传你的图库；请自行备份 `%APPDATA%\小鹿绘境`。

## 开发与构建

需要 **Windows + Node.js ≥ 22.12 + pnpm 10+**。

```powershell
pnpm install
pnpm start        # 开发模式启动 Electron
pnpm test         # 提示词模式/流式接口/更新状态机/服务商预设/资源清理/润色 Agent/思考等级测试（当前 42 项全过）
pnpm dist         # 打包 x64 NSIS 安装包到 release/
pnpm dist:dir     # 只生成 release/win-unpacked/
pnpm dist:publish # 打包并发布到 GitHub Releases（需要 GH_TOKEN）
```

构建使用 Electron 45.8.2 与 electron-builder 26.18.0。国内网络下可以在运行前设置 `ELECTRON_MIRROR`、`electron_config_cache`、`ELECTRON_BUILDER_BINARIES_MIRROR` 使用镜像。

### 目录结构

```text
src/main/                 Electron 主进程、本地存储、API 适配层
  providers/              OpenAI / Gemini / Anthropic 官方 SDK 封装
  prompt-modes.js         5 种提示词优化模式与 System Prompt
  updater.js              GitHub Releases 更新状态机（electron-updater）
src/preload/              contextBridge 安全桥接
src/renderer/             界面（HTML / CSS / JS）
  i18n.js / i18n.css      四语言界面语言包与切换
  gallery.css             图库页样式
  prompt-update.css       提示词优化弹窗与更新卡片样式
  assets/                 应用图标
build/                    程序图标、安装器美术资源与独立卸载器源码
test/                     Provider 测试、mock server 与演示图
scripts/                  图标 / 安装器资源生成脚本
docs/screenshots/         README 使用的界面截图
release/                  打包输出（已 gitignore）
```

### 本地测试

- `pnpm test`：42 项测试，覆盖 OpenAI / Gemini / Anthropic 适配、多参考图、自定义比例、提示词 5 种模式与指令校验、三协议流式优化、更新状态机、服务商预设与模型归一化、资源引用与孤儿清理、提示词润色 Agent 编排、思考等级映射与基准提示词升级解析，以及错误信息不泄露 Key。
- 另做过真实 Electron 联调（本地官方格式 mock server）：模型设置保存/读取、文生图、继续修改、多参考图、上传参考图、401 错误、手动模型、提示词优化（流式/模式切换/自定义要求/替换/追加/撤销/取消）、更新卡片与重启持久化。
- 图库 E2E（临时副本）：搜索、建组、重命名、多选移动、拖拽归类、整组删除 + 文件清理、解散、全选删除、空状态、同组版本切换。
- 界面语言：简体 / 繁體 / English / 日本語 切换与刷新保持；英文模式扫描主界面、模型设置、图库和弹窗的文案及属性无漏翻。

## 版本亮点 · v1.6.3

- 修复 GPT‑6.x 无法被识别为提示词模型：在 OpenAI 协议下，`gpt-6.3-astra` 等 `gpt-*` 数字版本被判定为「其他」并从加载结果中过滤，导致 OpenAI 服务商组一直加载不出来。
- 现在 OpenAI 协议下 GPT‑6.x 会作为文本模型加载，并标记为支持视觉；OpenAI 预设的提示词模型列表也加入了 `gpt-6.3-astra`。
- 中转站通过 Gemini 兼容接口返回 OpenAI 系聊天模型时，Gemini 协议下也会保留这些模型；保存后重新打开也不会丢。
- 42 项测试和模型预设 E2E 通过（E2E 在 OpenAI 与 Gemini 两种协议下都加载了 `gpt-6.3-astra`）。

### v1.6.2 亮点

- 修复模型设置里「显示」对已保存 API Key 点了没反应：之前已保存的 Key 默认不会填入输入框，按钮只是切换了空输入框的类型。
- 现在点「显示」会按需在本地解密并显示已保存的 Key，再点「隐藏」恢复圆点；默认仍然隐藏，只有点击时才回显。
- 手动输入新 Key 时的显示 / 隐藏照常可用；提示文案已更新。

### v1.6.1 亮点

- 补充「**极高（xhigh）**」思考档位：现在是 默认 / 低 / 中 / 高 / 极高 / 最高，覆盖 GPT-6.3 的 low / medium / high / xhigh / max 五档。
- OpenAI 兼容接口直接发送 `reasoning_effort: "xhigh"`；Gemini 3 系列发送 `thinkingLevel: "xhigh"`（Gemini 2.5 映射为更充足的 `thinkingBudget`，max 归一到可用的最高 xhigh）；Claude 的 `output_config.effort` 支持 xhigh。
- 42 项测试和思考等级 / 基准提示词 E2E 继续通过。

### v1.6.0 亮点

- 提示词润色 Agent 新增「**思考等级**」：默认 / 低 / 中 / 高 / 最高。选择后会用于 Agent 的每一个阶段（理解、起草、核对、修订、后续修改），也用于「升级提示词」；留「默认」时不额外传参数，保持原行为。
- 各协议映射：OpenAI 兼容 / DeepSeek 用 `reasoning_effort`；Gemini 3+ 用 `thinkingLevel`（2.5 系列用 `thinkingBudget`）；Claude 用 `output_config.effort`。不同模型支持情况不同；如果不支持，改回「默认」即可。
- 新增可展开的「**基准提示词**」面板：查看并编辑 Agent 六个阶段的系统提示词（理解描述 / 起草提示词 / 逐项核对 / 自动修订 / 后续修改 / 升级提示词）。改动后点「保存修改」会持久保存到本地 `agent-prompts.json`，下一次润色 / 升级立即使用你的版本。
- 每份基准提示词都有「**升级提示词**」：用当前提示词模型判断这份基准提示词是否合理，生成完整新版并自动替换、保存；这个升级也使用当前选择的思考等级。另有「恢复默认」。
- 如果改了基准提示词但还没保存，点开始润色会提示先保存或恢复默认，不会用旧版本偷偷运行。
- 42 项单元测试通过（新增思考等级映射 / 请求参数 / 升级结果解析测试），新增的思考等级 + 基准提示词编辑 / 保存 / 升级 / 恢复默认 E2E 通过。

### v1.5.2 亮点

- 润色 Agent 的五个阶段系统提示都明确写出：用户原文是交给图像生成 / 图像编辑模型的生图提示词，输出的提示词会被直接用于生图，不是聊天问题或解释请求；不要输出回答、建议、评价或“优化说明”。
- 每一步发给模型的用户内容也改标为「原始提示词（这是用户用来生图的描述）」。

### v1.5.1 亮点

- 重做生成中界面：不再把旧作品 / 示例画模糊压暗，也不再用深色加载卡；改为与空状态一致的浅色点阵画布 + 白色玻璃进度卡，显示进度、已用时和当前提示词。
- 生成中隐藏旧作品与示例画，顶栏和底部说明改成「正在生成 / 正在创作第一张作品」，不再显示过时的「等待第一张作品 / 示例预览」。
- 随机种子增加说明：留空＝每次随机；填同一串数字并配合相同提示词和参数，更容易复现同一画面（1–10 位数字；仅支持该参数的模型显示）。当前 Gemini 图片模型会把种子发送给接口。
- 39 项测试与生成中界面 / 种子 E2E 全部通过。

### v1.5.0 亮点

- 「优化提示词」升级为「**提示词润色 Agent**」：不再是一次模型调用，而是由主进程编排的保真循环——理解并提取保真清单 → 有歧义先提问 → 起草 → 逐项核对 → 发现问题自动修订（最多 2 次）→ 交付结果。
- 保真清单可见：列出必须保留的事实与限制条件；可以在弹窗里回答 Agent 的问题或跳过，出结果后还能继续说“更强调暖光”让它继续修改。
- 新增四步进度条、提问卡、清单标签、核对结果与追问输入框；结果必须由你确认才会替换或追加，不会自动改提示词或开始生图。
- 沿用保真润色规则：原文是不可变更的规格、零新增、数字 / 颜色 / 方位 / 否定等必须保留；「细节扩写」仍会明确提示会补充原文未写的细节。
- 单元测试 34 → 39（新增 5 项 Agent 编排测试）；提示词 Agent E2E 全部通过。

### v1.4.0 亮点

- 重做右侧空状态：浅色分栏引导（左侧标题、操作与步骤，右侧示例画卡），替换原来深色整图压字。
- 底部新增 3 个可点击的灵感示例：极光之夜 / 国风山水海报 / 奶油风产品图；点一下把对应提示词填入左侧输入框，可继续修改再生成。
- 适配最小 1180×700 窗口，以及英语 / 繁体中文 / 日语界面。
- 34 项单元测试全部通过；新增空状态布局与语言切换 E2E 检查。

### v1.3.1 亮点

- 修复「工作台删除了作品，`assets` 里还留着图片」：删除作品时现在会一并清理它引用的上传参考图（`up-*`）及对应缩略图。
- 上传参考图的缩略图会随生成记录一起被引用；只有不再被任何作品引用时才会删除，仍被其它作品用到的参考图不会被误删。
- 启动时自动清理 `assets/` 中未被 `library.json` 引用的遗留图片和缩略图（`library.json` 缺失或损坏时跳过清理）。
- 测试 31 → 34：新增资源引用与孤儿清理测试。

### v1.3.0 亮点

- 模型设置新增「服务商」预设：图片模型可选 OpenAI / Google Gemini / 自定义代理；提示词模型可选 OpenAI / Google Gemini / Anthropic Claude / DeepSeek / 自定义代理。
- 内置服务商自动带出官方 Base URL、接口协议和常见模型列表（GPT Image 2.6 / Gemini 3 Pro Image / Claude Sonnet / DeepSeek Chat 等），不用先点「加载模型」；也可以点「加载模型」验证连接并拉取账号实际可用列表。
- 「自定义代理」改成独立的自定义入口：可填代理名称（显示在主界面）、Base URL、接口格式，加载模型或手动添加模型 ID。
- 测试从 28 项增至 31 项：新增服务商预设与模型归一化测试。

### v1.2.2 亮点

- 提示词优化改为**手动开始**：点「润色」只打开优化弹窗，不再自动请求模型；选好优化方式后点「**开始优化**」才会开始。
- 切换优化方式不会自动发送请求，只会清空旧结果并等待你再次点击「开始优化」。
- 优化完成后按钮变为「重新生成」；只有已有结果时才显示「替换原文 / 追加到原文」。

### v1.2.1 亮点

- 提示词优化的等待反馈：识别推理模型流式返回的 `reasoning_content`（以及 Gemini 的 thought、Claude 的 `thinking_delta`）。等待时显示「**模型正在思考…**」与已用秒数（如 `12s`），正文开始输出时切换为「正在生成优化结果…」，不再把思考等待误认为卡住。
- 说明：v1.2.0 其实也会生成同样的结果，只是推理阶段界面没有反馈。DeepSeek-V4.1-Flash 等推理型提示词模型本来就要先思考一段时间；想更快可以在「模型设置」里换成非推理型文本模型。

### v1.2.0 亮点

- **提示词优化升级**：保守润色 / 细节扩写 / 精简提纯 / 英文提示词 / 按我的要求 五种模式，各带独立 System Prompt；支持自定义要求（≤200 字）。
- 优化结果**流式输出**，弹窗左右对照「原始提示词 / 优化结果」；可 **替换原文**、**追加到原文**、**重新生成**，取消即中断请求；应用后仍可「撤销润色」。带参考图时会一并交给视觉模型理解。
- **GitHub Releases 应用内更新**：关于弹窗可检查更新、下载进度、重启并安装；启动时自动检查可在「关于」关闭。更新走 electron-updater + GitHub Releases 的 `latest.yml`。
- 测试从 18 项增至 28 项：新增提示词模式、三协议流式输出、更新状态机测试。
- 继承 v1.1.3 的 1K/2K/4K、按官方比例尺寸表发送 `size`、组内版本号与连续编号修复。

### v1.1.3 回顾

- GPT Image 2 系列模型支持 1K / 2K / 4K 分辨率选择，并按官方比例尺寸表发送 `size`（例如 16:9 4K = 3840×2160，3:2 4K = 3520×2336）。
- 双模型设置、多参考图、自定义比例、分组图库、四语言界面。

## 已知限制

- 需要自备可用的 API Key 与兼容接口；不附带额度、代理或内置 Key。
- 不同中转站对官方接口的兼容程度不同；不兼容的模型可在「高级设置」手动添加，或换官方接口。
- 当前没有蒙版局部重绘、扩图、放大等高级能力；图片生成请求仍不可中途取消（提示词优化可取消）。
- 从 v1.1.3 或更早版本首次升级到 v1.2.0 需要手动安装一次；从 v1.2.0 起，后续版本才能通过应用内更新获取。发布新版本时需同时上传安装包、`.blockmap` 和 `latest.yml` 到 GitHub Releases。
- 最多 8 张参考图；单张上传 ≤ 15 MB（PNG / JPG / WebP）。
- 部分由服务端/主进程直接返回的底层错误信息仍可能是中文；界面框架、按钮、状态和弹窗均已跟随界面语言。
- 当前发布为 Windows x64 安装包；未提供 macOS / Linux 构建。

---

<div align="center">
  <p>由 <strong>@爆小鹿</strong> 设计与开发 · 如果小鹿绘境对你有帮助，欢迎给仓库一个 ⭐</p>
  <p><a href="https://github.com/luckamuu/xiaolu-image-studio">github.com/luckamuu/xiaolu-image-studio</a></p>
</div>
