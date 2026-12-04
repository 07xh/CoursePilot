# CoursePilot 上游复用审查

> 审查日期：2026-12-03  
> 目标仓库：`07xh/CoursePilot`  
> 本文是源码树与关键文件级审查记录；尚未合并上游代码，也未声称完成构建验收。

## 1. 目标仓库基线

- 当前目标分支：`main`，审查时 HEAD：`c51c4d702b1d387c7fb8fc1baf780e27fda96c01`。
- 仓库是 `wansui976/CoursePilot` 的 fork；项目版本为 `0.4.3`，根许可证为 MIT。
- 技术栈：Tauri 2、React 19、TypeScript、Rust、SQLite（sqlx）。
- 与上游 `wansui976/CoursePilot` 的比较结果为 diverged：本 fork ahead 2、behind 1。fork 独有提交包含 Apple 风格外观调整及“课件”一级页签。后续审查与开发必须保留这些改动，不得用上游分支覆盖。

## 2. CoursePilot 已有能力

从当前 `main` 的完整文件树及关键源码确认：

| 能力 | 现有实现位置 | 判断 |
|---|---|---|
| B站单视频导入、登录态检查 | `src/features/library/BilibiliImportDialog.tsx`、Rust tools commands | 已有，不重复造轮子 |
| 播放列表/合集批量导入 | `src/features/library/PlaylistImportDialog.tsx`、下载队列、subscriptions | 已有，不重复造轮子 |
| B站客户端离线缓存导入 | `src-tauri/src/pipeline/bilibili_cache.rs` | 已有 |
| 字幕读取、人工纠错、ASR 写库 | `commands/transcripts.rs`、`pipeline/asr.rs` | 已有 |
| 单视频/课程范围问答与出处 | `commands/rag.rs`、`pipeline/rag.rs` | 已有 |
| 语义向量索引 | `commands/semantic.rs`、`pipeline/semantic.rs` | 已有，支持本地/云端向量来源并可退回关键词检索 |
| 内置学习助手 | `commands/assistant.rs`、`pipeline/assistant/` | 已有内部 Agent 工具循环 |
| 课程知识、练习与复习 | concepts、quiz、review book、SRS 等模块 | 已有 |

数据库已有 55 个迁移文件，前端测试文件约 187 个。当前 RAG 已能对字幕及课件 OCR 做检索，并生成时间戳/课件页出处；语义索引是增强层，不应再引入第二套向量库。

### 已确认的缺口

完整文件树中没有找到收藏夹导入实现、独立 `knowledge-api`/`api-server` 或 MCP 服务入口。现有 `assistant` 是应用内工具调用，不等于可供外部 Agent 连接的 MCP/知识库 API。

当前已有的是视频 URL 与播放列表/合集导入；不能把它们误报成“B站收藏夹同步”。

## 3. 上游项目审查与复用结论

### 3.1 星藏家

仓库：[Fenglin-Maple/star-owner](https://github.com/Fenglin-Maple/star-owner)

- `package.json` 版本为 1.7.5，许可证为 GPL-3.0-or-later。
- 核心实现包括收藏夹事务同步、任务恢复/幂等、多 P 父子任务、媒体/ASR、Markdown 知识文档、RAG 和只读知识 API。
- `api-server.js` 的 API 绑定 `127.0.0.1`，只接受 GET 知识读取请求，并限制浏览器 Origin；旧视频工作流 API 返回 410。
- 知识 API 提供 catalog、文档分页、原文行分页、搜索及经过路径/大小校验的图片资产读取。对应测试覆盖路径穿越、非法范围、只读方法、收藏夹筛选、多 P 元数据及资产读取。

**复用结论：不直接复制其 GPL 代码到 MIT 的 CoursePilot。** 可以参考公开 API 协议、测试场景和事务/恢复设计；如需同类能力，在 CoursePilot 内用现有 Rust/SQLite 数据层独立实现，并保留来源说明。若未来决定直接合并 GPL 代码，必须先重新评估整个分发物的许可证，不可继续简单标注为 MIT。

### 3.2 BiliLearn-AI

仓库：[yxyusage/BiliLearn-AI](https://github.com/yxyusage/BiliLearn-AI)

- 根许可证为 MIT；README 介绍的版本为 1.8.23，浏览器扩展 Manifest V3 版本为 2.3.2。
- 结构为 FastAPI + Vue + SQLite，并另有 Chromium 浏览器扩展侧边栏。
- `backend/app/routers/favorites.py` 提供收藏夹解析与批量启动；使用 B站 `x/v3/fav/resource/list` 接口。
- 当前收藏夹解析代码每页请求 20 条，并在第 20 页停止，存在最多约 400 条的硬上限；不能原样照搬为无上限同步实现。
- 扩展侧边栏确实包含笔记、答疑、题目、合集和截图面板，但依赖其本地 FastAPI 服务（默认 127.0.0.1:8000）和自己的数据模型。

**复用结论：优先参考收藏夹 API 流程、结构化笔记 schema、题型归一化和侧边栏交互；不引入其第二套 SQLite、FastAPI 服务或任务队列。** 收藏夹接入应复用 CoursePilot 现有 Cookie 管理、下载/处理队列及课程数据模型；分页必须按接口游标/has_more 持续读取，提供取消、重试和幂等保护，不继承 20 页上限。

### 3.3 映间 MARGIN

仓库：[jiuyang5354/bilibili-margin](https://github.com/jiuyang5354/bilibili-margin)

- 当前主分支版本标识为 0.7.8，许可证为 MIT，使用 Manifest V3。
- `src/content/main.ts` 在 B站页面 document_start 注入并按路由加载页面模块。
- `src/content/ui/watch.ts` 的 `WatchSkin` 明确保留 B站原生播放器、弹幕和评论；主要做顶栏替换及全局样式/版式调整，并使用 Shadow DOM 隔离自有 UI。
- `src/content/api/fav.ts`、`src/content/api/play.ts` 提供收藏夹与播放预览相关 API 能力。
- **重要边界：MARGIN 当前不是笔记工作台，也没有独立知识库侧边栏。** 它提供的是 B站页面皮肤、导航和交互，不应将其描述成已经具备笔记/问答面板。

**复用结论：保留为独立浏览器扩展/页面层，不把整个扩展塞进 Tauri。** 如需让浏览器中的 B站页面调用 CoursePilot，应新增轻量 companion bridge 对接 CoursePilot 的本机只读/受控接口；保持原生播放器，不复制一套播放器。笔记工作区需另行选用已有实现，不能假设 MARGIN 已提供。

### 3.4 Tau

仓库：[LastKnightCoder/editor](https://github.com/LastKnightCoder/editor)

- 当前 README 描述的桌面版本为 0.72.0。
- 主项目许可证为 PolyForm Noncommercial 1.0.0；README 明确说明 `@tau/ui`、`@tau/plugins` 等指定包为 MIT。
- Tau 是大型知识工作台，包含编辑器、白板、数据库、知识地图、闪卡、AI、Skill/MCP 等。

**复用结论：主应用代码不直接迁入 CoursePilot。** 其主许可证为非商业许可，与 CoursePilot 当前 MIT 分发目标不适合混合；仅将其作为交互/产品设计参考。若将来考虑 `@tau/ui` 或 `@tau/plugins`，必须逐包核对实际源码、依赖、NOTICE 和 MIT 授权边界，不能把单个包的 MIT 声明推及整个 Tau 仓库。

## 4. 推荐实施顺序

1. **收藏夹导入（功能缺口）**：在 CoursePilot 现有导入入口增加收藏夹解析/勾选；复用现有 B站 Cookie、Rust 网络层、下载队列、课程/视频表和处理流水线。处理分页、权限/失效收藏项、重复项、取消、断点及失败重试。
2. **外部知识访问（功能缺口）**：新增 CoursePilot 自有只读 Knowledge Gateway/MCP 适配层，直接读取现有课程、视频、字幕、笔记、课件页和出处。默认仅回环地址；明确 Origin 策略、请求/响应大小限制、路径边界、稳定协议版本和只读权限；不得暴露 Cookie、API Key 或本机任意文件路径。
3. **浏览器 companion bridge**：MARGIN 继续独立运行并保留原生 B站播放器；扩展只负责识别当前视频、页面跳转/时间戳和调用本机 CoursePilot 接口。笔记侧栏不从 MARGIN“凭空复用”，优先评估 BiliLearn 已有侧边栏实现与 CoursePilot 数据适配成本。
4. **AI 笔记/测验质量**：保留 CoursePilot 现有生成、RAG 和 SRS 管线；以 BiliLearn 的结构化笔记与题型 schema 做对照测试，只补确实缺少的输出字段/题型。
5. **Tau**：暂不做核心源码迁移；仅保留 UX 参考，或在许可证与依赖核验后评估明确为 MIT 的独立包。

## 5. 验收门槛

- 不新增第二套课程数据库、RAG 索引或任务队列。
- 收藏夹同步支持完整分页、幂等、取消、断点恢复和重复导入测试。
- 外部 Agent 只能访问明确授权的知识资源，所有回答出处可回链到视频时间戳/课件页。
- 本机 API 不监听局域网/公网，不提供无必要写接口，不返回凭据或绝对路径。
- MARGIN 不替换 B站原生播放器，不整体嵌入 Tauri。
- 第三方代码迁移必须记录来源、精确 commit、许可证及 NOTICE；GPL/PolyForm NC 代码不得混入 MIT 主工程而不处理许可问题。
- 完成 Windows 构建、现有测试回归及浏览器扩展联调后，才标记为可用。

## 6. 本轮执行状态

- 已完成：目标仓库基线、四个上游项目的许可证/目录/关键文件审查、当前功能重复与缺口判定。
- 已完成：B站收藏夹读取与导入第一版，位于 `feature/bilibili-favorites-import`，Draft PR：[#12](https://github.com/07xh/CoursePilot/pull/12)。
- 已实现：读取当前账号收藏夹列表、按 `has_more` 完整分页、过滤失效/非视频资源、展开多 P、复用现有下载队列、字幕设置、目标课程重复过滤及中英文 UI。
- 已添加：收藏夹 API 解析单元测试与 React 导入流程测试。
- 尚未实现：收藏夹分页读取过程的主动取消/断点续读、后台周期同步、外部 Knowledge Gateway/MCP、MARGIN companion bridge。
- 验收状态：首次 Build Check 的前端 TypeScript 检查和 ESLint 已通过；Vitest 首轮发现一处测试文本匹配断言问题，已修正。最新完整 Build Check 仍待确认；Windows/Android/iOS 原生构建和 Rust 测试未全部通过前，不得标记为可用。
- 未合并 `main`，未发布安装包，也未进行真实账号收藏夹端到端验收。
