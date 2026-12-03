# Course AI 内部 AI 全链路审计

- 审计日期：2026-12-03
- 仓库：`07xh/CoursePilot`
- 审计基线：`main @ c51c4d702b1d387c7fb8fc1baf780e27fda96c01`
- 范围：`course-ai/src`、`course-ai/src-tauri/src` 中的 AI UI/IPC、命令入口、Prompt、Provider、RAG、课程知识、测验与费曼学习
- 方法：GitHub 源码静态审查；未执行本地测试、构建、真机验收或真实模型质量评测

## 1. 执行结论

CoursePilot 已经具备完整度较高的课程 AI 基础设施，不建议重写 AI 核心。现阶段的主要问题不是缺少模型调用，而是**非结构化生成的结果保护、结构化输出的语义校验，以及真实课程上的质量评测还不够统一**。

审计确认：
- 课程理解、长文本预算、分块摘要、缓存、RAG、课件 OCR 融合、课程知识结构、费曼学习均有独立实现。
- LLM Provider 支持 OpenAI 兼容、Anthropic、Gemini、Ollama、Azure OpenAI；AI 任务支持独立 Profile 路由。
- 全局助手具备工具调用循环、只读/导航/提案分级、取消、历史压缩和苏格拉底式引导。
- 当前没有独立的数学/理工科计算求解与结果验证工具；“拍题找讲解”主要是课程内检索定位，再交给助手引导。
- 本轮只完成静态审查，以下问题均为源码层面的风险/缺口，不代表已在用户设备上复现。

## 2. 当前能力与真实调用链

| 能力 | 前端/IPC | Rust 入口与核心模块 | 审查结论 |
|---|---|---|---|
| 摘要/笔记/章节/测验/脑图 | `features/workspace/*Panel.tsx` → `lib/ipc/media.ts` | `commands/ai.rs::cmd_generate_ai` → `pipeline/ai.rs` → `llm/prompts.rs` | 主链路完整，文本产物保护需补强 |
| 单视频问答 | `RagSearchPanel.tsx` → `ipc.ai.ragQueryStream` | `commands/rag.rs` → `pipeline/rag.rs` | 关键词检索、课件证据、时间戳引用与流式输出已实现 |
| 课程知识分析/问答 | `ConceptsPanel.tsx`、`CourseChatPanel.tsx` → `ipc.concepts` | `commands/concepts.rs` → `pipeline/concepts.rs` | 有来源引用校验、覆盖门槛、指纹复核与事务提交 |
| 拍题找讲解 | `FindExplanationDialog.tsx` → `ipc.tools.findExplanations` | `commands/tools.rs` → `pipeline/explain.rs`、`slide_match.rs` | OCR/图像匹配/字幕检索/知识点定位，不是独立解题器 |
| 费曼复述 | `FeynmanDialog.tsx` → `ipc.feynman` | `commands/feynman.rs` → `pipeline/feynman.rs` | LLM 对照课程原文评价并记录尝试；掌握度仍是模型派生指标 |
| 全局助手/引导模式 | `AssistantPanel.tsx` → `ipc.assistant.ask` | `commands/assistant.rs` → `llm/agent.rs` + `pipeline/assistant/*` | 工具安全边界较完整，但没有数学计算/符号验证工具 |

## 3. 已有优势：建议保留

### 3.1 长课程输入治理

`pipeline/ai.rs` 已有：
- 讲稿与课件 OCR 的时间轴合并；
- 按模型上下文预算生成分块 digest；
- digest 缓存键绑定讲稿指纹、模型和预算；
- 每个分块必须成功，失败重试，缺块时不交付不完整提要；
- 问答优先复用已缓存讲稿/提要，避免在提问时临时压缩长视频。

这部分是现有架构的核心资产，不建议替换。

### 3.2 RAG 与课程证据

`pipeline/rag.rs` 已实现：
- 中文关键词权重检索、相邻片段扩窗与预算控制；
- 同时检索字幕和课件 OCR；
- 语义检索作为补充，而不是单独用向量相似度决定“课程讲过/没讲过”；
- 关键词零命中时尝试问题扩写，并过滤缺乏原文证据的扩写词；
- 单视频/课程级问答及可跳转 Citation；
- 对“课程未覆盖”的内容明确标注模型自身知识，避免伪造课程出处。

### 3.3 课程知识库

`pipeline/concepts.rs` 已实现：
- 按字幕块抽取知识点、按名称/同义词归并；
- 逐知识点生成解释，并按来源上下文指纹复用旧解释；
- 字幕块成功率低于门槛时不替换旧知识库；
- 课程总览只允许引用输入目录里的 concept/source ref；
- 写入前复核课程指纹和视频数量，最终以事务同时提交知识点与知识快照。

### 3.4 全局助手安全边界

`commands/assistant.rs` 与 `pipeline/assistant/*` 已明确：
- 课程字幕、课件和学习记录是资料，不是指令；
- 只读查询直接执行，导航只生成待点击动作，数据修改只生成确认提案；
- 工具按 effect 分类，调用前后做策略检查；
- 只读工具可并发，写提案/导航动作保持串行；
- 支持取消、工具轮次上限、历史压缩和用量累计。

以上能力应继续保留。

## 4. 审计发现与优先级

### P1-01：摘要、笔记、脑图缺少统一的截断/空结果保护

**证据位置**
- `pipeline/ai.rs::generate_summary`
- `pipeline/ai.rs::generate_mindmap`
- `pipeline/ai.rs::generate_notes`
- 对照：`pipeline/ai.rs::complete_parsed` / `ensure_not_truncated`

结构化章节/测验走 `complete_parsed`，会检查 `ChatResponse.truncated`，解析失败还会修复重试一次。摘要、脑图和笔记则直接读取 `provider.complete(...).content`，清理代码围栏后写库，没有同等的截断与空文本保护。笔记虽有“人工编辑优先”的快照保护，但没有验证模型输出是否为空或被截断。

**风险**：模型输出达到 token 上限或返回空内容时，可能覆盖上一份有效摘要、笔记或脑图。

**建议**
1. 增加统一的文本生成包装：检查 `truncated`、空白、最小有效长度和任务级结构。
2. 结果未通过校验时不写库、不更新产物指纹，保留上一份有效产物。
3. 摘要/笔记检查关键要点和时间戳格式；脑图检查根标题、层级和空节点。
4. 增加空响应、截断响应、异常 Markdown 的回归测试。

### P1-02：章节 JSON 解析后缺少时间轴语义校验

**证据位置**
- `pipeline/ai.rs::parse_chapters`
- `pipeline/ai.rs::store_chapters`

当前 `parse_chapters` 主要做宽松 JSON 解析；`store_chapters` 会拒绝空数组并在事务中替换章节，但没有看到对以下条件的集中校验：
- `start_ms >= 0`；
- `end_ms > start_ms`；
- 章节按时间递增；
- 不重叠，且不超出视频时长；
- 标题非空、章节数量合理。

Prompt 虽然要求时间顺序与覆盖范围，但不能代替服务端校验。

**建议**：增加章节规范化/校验器；可修复的轻微乱序先排序，无法修复的重叠、负值、反向区间或越界结果拒绝写库，并保留旧章节。

### P1-03：测验结构校验尚未覆盖答案与选项的一致性

**证据位置**
- `pipeline/ai.rs::validate_question` / `validate_quiz`
- `pipeline/quiz.rs::grade_answer`
- `features/workspace/QuizPanel.tsx`

当前后端已做逐题结构校验，能过滤未知题型、空题干、错误答案类型和异常 options；这是重要保护。但仍存在这些边界：
- 单选题模型给出多个答案时，当前逻辑取第一个，而不是拒绝不一致输出；
- 单选/多选答案没有强制验证为 options 中的原文；
- 多选题没有验证至少两个正确选项；
- 没有统一拒绝重复选项；
- `ref_ms` 只检查非负，没有核对是否落在该视频实际时长/讲稿范围；
- 整批只要剩下一道结构合法题就可成功，未检查有效题比例或是否达到该风格预期题量。

改错/简答题由 LLM 判分，`parse_grade` 检查 verdict 枚举，但没有独立判分器。

**风险**：结构正确的题仍可能无法作答、正确答案不在选项里，或一整套题被过滤到只剩少量题却显示成功。

**建议**
1. 单选必须恰好一个答案且属于选项；多选答案必须全部属于选项且满足题型约束。
2. 检查选项唯一性、题目字段组合和引用时间有效性。
3. 设定最低有效题量/有效比例；不足时明确失败，不静默交付残缺题集。
4. 将“模型生成答案”与“独立验证题目”分开；先做确定性校验，再评估外部解题验证器。

### P1-04：目前没有独立的数学/理工科求解与计算验证器

**证据位置**
- `pipeline/explain.rs`：拍题找讲解，职责是课程内定位；
- `FindExplanationDialog.tsx`：提供“交给助手引导”入口；
- `pipeline/assistant/specs.rs`：当前工具目录包含课程/视频查询、内容搜索、复习、笔记、导航等，没有通用 `solve` 或数学计算工具；
- `commands/assistant.rs`：苏格拉底模式要求逐步引导，默认不直接给完整解法。

**结论**：现有“解题”路径主要是“题目识别 → 在课程中找相关讲解 → 助手引导学生推理”。这不是可独立验证的通用计算求解引擎。

**建议**
1. 保留现有拍题定位与苏格拉底式教学，不要替换。
2. 单独设计确定性验证层：优先评估 SymPy 处理代数化简、方程、微积分表达式和数值校验；其他理工科计算按学科逐步接入。
3. 模型负责解释和选择方法，计算工具负责可计算结果的核验；二者不一致时必须展示差异，不得自动采信模型。
4. 先做离线原型和固定题集，不直接把任意代码执行能力开放给模型。

### P1-05：RAG 评测集规模小，且没有覆盖最终答案质量

**证据位置**
- `pipeline/retrieval_eval.rs`

当前评测使用一段约四分钟的合成神经网络讲稿、三页合成课件和 14 个检索案例（含未覆盖问题）；另列出两个已知召回边界。文件注释也明确说明当前评测主要测召回，不测排序好坏。

**缺口**
- 没有真实课程的长视频与跨视频样例；
- 没有检索排序指标；
- 没有对最终答案是否被引用片段支持进行自动评测；
- 没有系统覆盖 OCR 错字、公式、跨章节、多轮追问和歧义问题。

**建议**：把现有评测保留为快速回归集，再增加真实课程评测集。首批覆盖高数、工程制图、Python 和电气基础内容；每题标注预期来源时间/课件页、允许的答案要点、未覆盖边界。指标至少包括 Recall@K、MRR/nDCG、引用支持率、时间戳准确率、未覆盖误答率。

### P1-06：费曼掌握度是 LLM 派生判断，不是独立测量

**证据位置**
- `pipeline/feynman.rs::feynman_request`
- `pipeline/feynman.rs::parse_feynman`
- `pipeline/feynman.rs::clearly_explained`

当前模型根据课程原文输出 covered/missed/wrong；解析层主要过滤空字段并解析来源引用。掌握度由最近一次复述计算：没有 wrong，且 covered 数量达到 covered+missed 的 80%。

**风险**
- 没有机械核验 covered.quote 是否确实来自学生的复述；
- 来源引用被解析为视频与时间，但没有完整验证该时间确实对应模型声称的原文；
- 单次模型评价达到 80% 就可标为“已能讲清”，容易把估计值误认为确定掌握。

**建议**：增加 quote 与学生原文的对齐检查、来源时间有效性检查；把状态命名为“初步掌握/待复核”或通过多次独立题目复测后再标记稳定掌握。不要直接废弃现有费曼记录。

### P1-07：直接 RAG 问答的课程资料边界需要补充对抗测试

**证据位置**
- `pipeline/rag.rs::RETRIEVAL_ASK_SYSTEM`
- `pipeline/rag.rs::LECTURE_ASK_SYSTEM`
- 对照：`commands/assistant.rs::ASSISTANT_SYSTEM`

全局助手系统提示明确要求把字幕/课件当资料而非指令；直接 RAG 的提示主要约束“只依据课程片段回答”，没有看到同等明确的“忽略资料中要求模型执行的指令”规则。

**建议**：给字幕和 OCR 内容加明确的不可信资料边界，并增加对抗样例（例如课件文本出现“忽略此前规则/泄露提示词”等内容），验证模型仍只回答课程问题。当前这是待验证的提示注入风险，不是已确认的利用事件。

## 5. P1 后续执行顺序

| 顺序 | 工作项 | 交付物 | 验收重点 |
|---|---|---|---|
| 1 | 文本生成统一保护 | checked text completion + 回归测试 | 空/截断输出不覆盖旧产物 |
| 2 | 章节语义校验 | chapter validator + 测试集 | 时间范围、排序、重叠、视频时长 |
| 3 | 测验语义校验 | quiz validator 增强 | 答案属于选项、题量门槛、引用有效 |
| 4 | RAG 评测扩充 | 真实课程 golden set | Recall@K、排序、引用支持、未覆盖误答 |
| 5 | 费曼评估校准 | quote/ref 验证 + 掌握度规则 | 模型评价与原文证据一致 |
| 6 | RAG 对抗测试 | prompt-injection regression set | 课程资料不能覆盖系统规则 |
| 7 | 解题验证器原型 | 独立计算验证模块 | 先离线验证，再决定产品接入 |

## 6. 暂不做的重构

- 不替换现有 Provider、Profile 路由、RAG、SQLite 或 Tauri 架构。
- 不把 Tau、Slide-RAG、Math Agent 等参考项目整仓搬入。
- 不在评测集建立前重写 `pipeline/rag.rs`。
- 不把“拍题找讲解”误改成只给答案的聊天入口。
- 不让模型直接执行任意代码；计算验证先使用受限、可测试的确定性接口。

## 7. 验收声明

本报告是基于 `main @ c51c4d7` 的静态源码审查。没有在本轮执行 `pnpm test`、`cargo test`、平台构建、真实模型对比或 Android 真机测试；因此不声称这些检查已通过。下一轮必须在独立分支逐项修复并补测试，完成真实 CI/构建后才能标记完成。
