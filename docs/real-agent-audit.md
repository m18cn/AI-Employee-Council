# AI Employee Council 真实多 Agent 端到端审计报告

- 审计日期：2026-12-16
- 审计对象：`@local/ai-employee-council`（当前工作副本 `D:\m18\aiEmployeeCouncil`）
- 审计方式：源码调用链审计 + 插件持久化真实任务数据审计 + DSH 会话存储核对 + 前端真实数据回放验证
- 约束遵循：未修改其他插件；未执行 Git Push；未用 Mock 数据冒充真实运行结果。

## 1. 审计范围、环境与方法

### 1.1 源码范围

重点审阅：

- `lib/agent-runner.js`：员工 Agent 创建、系统提示注入、工具限制、模型路由、释放
- `lib/workflow.js`：阶段状态机、并发池、消息落盘、轮次、方案/投票/计划、暂停/恢复/重试
- `lib/protocol.js`：讨论/方案/投票/计划校验、引用解析、计分
- `lib/prompts.js`：各阶段提示词组装
- `lib/present.js`、`index.js`：Host API 与脱敏展示
- `prototype/src/state/AppContext.jsx`、`prototype/src/lib/remote.js`：前端轮询与真实 Host 数据适配

### 1.2 真实运行证据与限制说明

本次审计期间，DSH Web 入口 `http://127.0.0.1:60085/` 对外部请求返回 `401 Unauthorized`（配对连接页），因此**审计会话本身没有绕过认证去新触发一次实时任务**。

但插件真实数据目录中存在一次由本插件真实执行并完整落盘的任务：

- `~/.dsh/ai-employee-council/tasks/task-mxpqbaej-85ae86.json`
- 任务标题：`AI 记账产品`
- 客户需求：`我想开发一款面向年轻人的 AI 记账产品，可以自动识别消费记录，分析消费习惯，并通过会员订阅实现盈利。`（技术识别/数据获取约束、会员商业化、年轻用户市场竞争形成冲突）
- 四名员工：`Alex 产品经理`、`Emma 技术总监`、`David 财务顾问`、`Sophia 市场总监`
- 真实执行时间：`2026-12-16T06:07:58Z` 至 `2026-12-16T06:13:50Z`，完整走完独立分析 → 3 轮讨论 → 方案 → 独立投票 → 3 份执行计划 → `PENDING_APPROVAL`；随后在 `06:19:33Z` 被人工取消（`CANCELLED`）。取消前完整流程数据均保留。
- 运行规模：**28 次真实员工/主持人 Agent 运行，28 次成功**（`analysis=4, discussion=12, proposal=4, consolidation=1, vote=4, plan=3`）。
- 真实 Agent 标识：每个 run 均有独立 `sessionId`；任务中 28 个 sessionId 全部能在 DSH `~/.dsh/sessions/--C-Users-Administrator-.dsh-ai-employee-council-runs--/` 中找到对应会话目录（28/28，文件为 `session.v4.jsonl.zstd`）。

本审计使用的是**插件真实运行保留的任务 JSON 和 DSH 会话存储**，不是单元测试里的假 driver，也不是 `prototype/src/data/mock.js` 的 Mock 任务。完整任务数据和可读运行日志已导出到：

- `docs/real-agent-audit-evidence/task-mxpqbaej-85ae86.json`
- `docs/real-agent-audit-evidence/run-log.md`

> 注意：修复后的“重新发起一次实时真实运行”未在本审计会话内验证（受上述认证限制）；详见“未验证项”。

## 2. 真实测试设计与结果

### 2.1 测试任务

- 四名岗位员工：产品经理、技术总监、财务顾问、市场总监。
- 需求：面向年轻人的 AI 记账产品（自动识别消费记录、分析消费习惯、会员订阅盈利），可自然产生技术可行性、单位经济、市场定位三类冲突。
- 期望流程：独立分析 → 观点公开 → 直接交流 → 交叉质疑 → 观点修正 → 多方案形成 → 独立投票 → 排名 → 执行计划。

### 2.2 真实运行结果（`task-mxpqbaej-85ae86`）

| 验证项 | 真实结果 |
|---|---|
| 四名员工 Agent 标识 | 28/28 run 有独立 `sessionId`；例如分析阶段 Alex `session-49254520-5b76-4d30-ac2a-1be606d33820`、Emma `session-7680e789-1828-4763-a625-cc3270aaed97`、David `session-4303c1d3-5c7e-488c-9dc7-95d0f3c6df28`、Sophia `session-9f03b59c-9d63-4d12-ac1f-244ff3d5b23f` |
| 独立分析完成 | 4 份分析全部成功，材料化消息 `m1..m4`；独立分析事件 `06:08:40.829Z` 先于第一轮讨论启动 `06:08:40.833Z` |
| 直接消息记录 | 58 条消息：`analysis=4, statement=12, challenge=9, support=15, question=3, supplement=15`；每条挑战/追问/支持/补充都有 `senderId/receiverId/referencedMessageIds` |
| 交叉引用与回应 | 42 条讨论回复中 42 条引用了真实存在消息，0 条无效、0 条自引用、0 条接收者错配；示例：第 1 轮 `m6` Alex→David `challenge`，引用 David 第 0 轮分析 `m3`（原文保存在证据日志） |
| 原始输出与落盘内容 | 将 12 次讨论 run 的原始 JSON 与落盘 statement/replies 对比：42/42 条回复内容一致、42/42 条引用一致，0 条差异 |
| 观点修改前后 | 模型原始 `revision.changed` 为 5 个 `true`、7 个 `false`；每条均有 before/after/reason；修复前全部被写为 `modified`（见第 4 节缺陷） |
| 多方案生成 | 4 份员工方案草案 → 主持人整合为 3 个候选方案（p1/p2/p3），来源分别归因到员工：p1 `Alex+Sophia`、p2 `Emma`、p3 `David` |
| 独立投票 | 4 名员工各提交 1 张投票：Alex→p1、Emma→p2、David→p3、Sophia→p1；4 张有效票、0 弃权，包含各自六维分数/理由/保留意见 |
| 评分排名 | p1 `7.66` 第 1、p3 `7.54` 第 2、p2 `7.30` 第 3；4/4 有效票，全部选票在完成后统一揭晓 |
| 完整执行计划 | 3 份计划分别由 3 次真实 `plan` Agent 运行生成；p1=4 阶段/25 任务，p2=5 阶段/25 任务，p3=4 阶段/23 任务，均含预算、里程碑、风险、KPI |
| 刷新恢复 | 真实任务文件保持完整；将真实任务 JSON 作为 Host API 数据源回放前端 `?embedded=1`：加载成功、58 条消息渲染成功、刷新后任务标题/状态/数据恢复成功（6/6 探针通过） |

## 3. 十二项能力核对

| # | 审计项 | 结论 | 代码依据（文件:函数/行） | 真实运行/验证证据 |
|---|---|---|---|---|
| 1 | 员工创建时是否创建真实独立 Agent | **是** | `lib/agent-runner.js:43 createAgentDriver`；`run()` `L50`；`ctx.get('agents')` `L54`；`agents.create(...)` `L107` | 28 次真实运行均生成 sessionId，28/28 在 DSH 会话存储可查 |
| 2 | Agent 是否拥有独立上下文和员工角色配置 | **是（每次 run 独立会话）** | `agent-runner.js:83` 生成唯一 `sessionId`；`setup` `L84-103` 注入 `systemPrompt.section('ai-employee-council:role')`、限制工具、挂载 preset；`lib/prompts.js:16 employeeSystemPrompt` 注入员工档案/rules/skills/agentsMd | 每阶段每位员工 session 不同；真实输出体现各自岗位立场（产品/技术/财务/市场） |
| 3 | 独立分析是否在其他员工观点公开之前完成 | **是** | `lib/workflow.js:363 stageAnalyzing` 仅跑员工分析；`L194 materializeAnalyses` 全部完成后才公开；`prompts.js:156 buildAnalysisPrompt` 不注入他人观点 | 4 份分析完成事件 `06:08:40.829Z` 早于第一轮讨论 run `06:08:40.833Z` |
| 4 | Agent 之间是否存在真实直接通信 | **否（Host 中继的轮次通信）** | 无点对点/实时消息 API；`workflow.js:214 materializeRound` 由 Host 落盘员工结构化回复；`prompts.js:186 buildDiscussionPrompt` 把历史消息作为提示词传给下一轮 Agent；`workflow.js:391 stageDiscussing` 同轮 runPool 并发、Materialize 后才能看到 | 真实消息有 sender/receiver/reference 且有 42 条真实引用；但引用对象均来自**上一轮/更早轮次**，同轮 Agent 互相不可见 |
| 5 | 是否存在主 Agent 代替其他员工生成发言 | **未发现** | Host 仅做确定性校验/落盘（`protocol.js:131 validateDiscussion`、`workflow.js:214 materializeRound`）；员工发言来自各自 `runValidated` 的 `result.statement/replies`；主持人 agent 只负责整合方案/计划（`workflow.js:435 stageProposing`、`L556 stagePlanning`），不写员工发言 | 12 次讨论原始输出与落盘内容 42/42 完全一致；无主 Agent 拼接员工发言的证据 |
| 6 | 圆桌讨论是否真正调用 Agent Teams | **否（未调用 DSH 原生 Agent Teams 服务）** | 全插件仅 `ctx.get('agents')` / `agents.create()`；无 `ctx.get('agentTeams')`、无 `createTask/updateTask` 团队任务板调用 | 真实任务中 28 次运行均为独立 `agents.create` 会话；非 DSH `agentTeams` 服务记录。需要明确：如果“Agent Teams”指原生服务，则**未实现** |
| 7 | 是否存在多轮交叉质疑和观点修正 | **是（有真实 3 轮）；但修正判定有缺陷，本轮已修** | `workflow.js:391 stageDiscussing` 循环轮次；`protocol.js:131 validateDiscussion` 强制至少一条对其他员工的有效回复并回应 pending；`workflow.js:214 materializeRound` 写立场；修复前用 `position` 文本差异判定 `modified` | 真实 3 轮、42 条回复；模型 `revision.changed` 5 true/7 false；**修复前 12 轮全部写成 modified（误报 7 个）** |
| 8 | 多方案是否来自真实讨论结果 | **是** | `workflow.js:435 stageProposing`；每位员工运行 `buildProposalDraftPrompt`（`prompts.js:234`）；`buildConsolidationPrompt`（`prompts.js:274`）；主持人失败回退为员工草案（`workflow.js:469-475`） | 4 份真实员工草案→主持人整合为 3 方案，sources 有来源；来源为空校验已在本轮补强 |
| 9 | 投票是否由各员工分别执行 | **是** | `workflow.js:496 stageVoting` 对 missing 员工逐一/并发 `runValidated`，`buildVotingPrompt`（`prompts.js:338`）每人独立会话 | 4 名员工 4 份不同选票，偏好分别为 p1/p2/p3/p1，均有独立理由/评分；4 次独立 `vote` run |
| 10 | 投票阶段是否隔离其他员工的投票结果 | **是** | `buildVotingPrompt` 只读取冻结方案 `cycle.proposals` 与维度定义，不读取 `cycle.ballots`；`lib/present.js:13 presentTask` 在 `voteResult` 不存在时脱敏选票；`workflow.js:528-544` 全部提交后才计算并揭晓 | 真实投票运行顺序存在并发，但每张票偏好/评分不同，无相互抄票；单元测试新增 `SECRET-BALLOT-REASON` 断言投票提示词不含其他选票 |
| 11 | Roadmap 是否来自真实方案生成流程 | **是** | `workflow.js:556 stagePlanning` 对每个冻结方案跑 `plan` Agent；`prompts.js:381 buildPlanPrompt`；`protocol.js:323 validatePlan`；`prototype/src/lib/remote.js:382 adaptTask` → `adaptProposal` 把 `plan.content.phases` 转为 Roadmap | 3 次 `plan` run 生成 3 份计划（含 phases/milestones/risks/KPIs）；真实任务 `cycle.plans` 有 3 个完整计划 |
| 12 | 页面轮询是否能正确反映 Host 真实状态 | **是（代码路径 + 真实数据回放验证）；实时 Host 刷新未在本审计会话直连验证** | `prototype/src/state/AppContext.jsx:279 refreshRemote` 每约 2.2s 拉取 `/state` 和变更任务 `/task?id=`，`L325 setTimeout(tick,2200)`；`presentTask` 脱敏；`remote.js:382 adaptTask` 适配；`AppContext.jsx` 持久化远程数据状态 | 用真实任务 JSON 回放前端 `?embedded=1`：标题/状态/58 条消息/刷新恢复均通过；Mock Host 浏览器回归 23/23（含投票、Roadmap、审批、方向、员工） |

## 4. 问题清单（按类别）

### 4.1 已确认实现的能力

- 真实独立 DSH Agent：`ctx.agents.create()`，每次运行独立 session、独立系统提示、独立模型路由、工具限制为空。
- 独立分析先于公开：分析阶段不注入他人输出，全部完成后才 materialize。
- 员工本人真实发言：讨论消息来自各自 run 的原始结构化输出，Host 只做校验和落盘；真实运行 42/42 内容/引用完全一致。
- 多轮真实对话：3 轮、42 条回复，含 challenge/question/support/supplement 和可追溯引用。
- 方案草案由各员工生成，主持人 agent 整合；投票由各员工独立完成，全部提交后统一揭晓；计划由独立 plan agent 按方案生成；Host 轮询适配已接通。

### 4.2 尚未实现的能力

1. **DSH 原生 Agent Teams 服务未被调用**：`lib/agent-runner.js` 只调用 `ctx.agents.create`，全仓无 `agentTeams`；没有原生团队成员点对点消息或共享任务板。若验收把“Agent Teams”限定为 DSH `agentTeams` 服务，则**未实现**。
2. **实时直接通信未实现**：同轮员工由 `runPool` 并发运行（`workflow.js:391-408`），当前轮消息在全员完成前不落盘，因此同轮员工之间互相不可见；所有 reply 均指向更早轮次。属于 Host 中继的轮次制通信，不是 peer-to-peer。
3. **强制独立分析配置未接通 Host**：`prototype/src/components/dashboard/NewTaskPanel.jsx:206` 的开关与 `AppContext.jsx` 收到的 `enforceIndependentAnalysis` 不影响 Host；Host 始终执行独立分析（这符合 P0 目标但不支持关闭）。属于 UI 配置与 Host 未闭环。
4. **动态读取 DSH 可用模型未实现**：`prototype/src/components/employees/EmployeeDrawer.jsx` 的模型选项来自固定常量；`agent-runner.js:57-70` 支持员工独立 modelOverride，但 UI 不读取 DSH 模型目录。
5. **P2 增强**：核心分歧焦点、少数派观点自动提取仍为空/基于规则简化（`prototype/src/lib/remote.js:382 adaptTask` 中 `conflicts: []`）；模板搜索/分组/正文预览未实现。

### 4.3 只有 UI、没有真实后端支撑的能力

- `NewTaskPanel` 的“强制独立分析”开关：Host 不接收该字段（`AppContext.jsx` remote create 请求体未发送 `enforceIndependentAnalysis`；`workflow.createTask` 也未读取）。
- 核心分歧焦点卡片：`remote.js adaptTask` 固定 `conflicts: []`，真实任务中没有自动提取后端；`ConsensusPanel` 会显示空态。
- 侧边栏此前 “Agent Teams 已连接” 与圆桌 “真实成员通信已启用” 文案是静态 UI 声明，不代表原生 Agent Teams/直连通信已接入；本轮已改为准确的“独立 Agent 会话已启用”“Host 中继消息已启用”。
- 独立原型（`?embedded=0`）的 3 个演示任务、模拟揭晓、冲突焦点等仅用于演示，不属于插件真实数据；真实插件入口不会用这些 Mock 数据。

### 4.4 使用 Mock / 模拟数据的能力（范围说明）

- `prototype/src/data/mock.js` + `tasks.js`：仅 `npm run dev` 独立原型 Mock 模式使用；DSH 插件客户端 `embedded=true` 时改用 Host API。
- `test/workflow.test.js` 的假 driver、`test/remote-adapter.test.js` 的样本任务：仅测试夹具；不能替代真实运行证据。本报告第 2 节真实证据来自真实运行持久化任务与会话存储。
- 本轮结构验证中的 Mock Host API 浏览器测试只用于 UI/适配层回归，不作为 Agent 真实运行证据。

### 4.5 可能存在的主 Agent 模拟多 Agent 行为

**未发现主 Agent 代替员工发言的行为**：
- 员工发言、分析、方案草案、选票、计划都有各自 `agentRuns` 的原始输出记录，且有独立 sessionId。
- 真实任务中 42 条讨论回复与原始输出逐条一致（内容 0 差异、引用 0 差异）。
- Host 是确定性编排器（非 LLM）；主持人另起独立 Agent 会话进行方案整合和计划编写，不生成员工发言。因此不是“一个主 Agent 生成四人回答”。

但需要保留两点边界：
- “同一员工跨阶段”不是同一个长生命周期 Agent 进程，而是每阶段新建独立 Agent session，再由 Host 把历史 transcript/positions 注入下一次提示词；角色连续性依赖提示词和任务数据。
- 当前交流是 Host 中继的轮次制通信；若要求真正实时 peer-to-peer Agent Teams 消息，仍未满足。

### 4.6 Agent 生命周期与消息持久化问题

- 每个员工 Agent run 在 `agent-runner.js:107 agents.create` 创建，`finally` 调用 `handle.dispose()`（`L180-184`），sessionId 在 `workflow.js:265-300 runValidated` 经 `onAgentCreated` 写入 `agentRuns[].sessionId`。真实运行 28 个 sessionId 在 DSH 会话存储均可找到（session JSONL zstd），说明会话日志持久化正常。
- 任务 JSON 由 `store.saveTask` 原子写入（`lib/store.js`）；`addMessage` 生成唯一递增消息 ID（`workflow.js:100-116`）；真实任务 `messageSeq=58` 与 58 条消息一致。
- 风险：`workflow.js:297 run.output = clampText(raw, 6000)` **只保留每次 Agent 原始输出前 6000 字符**；`lib/present.js:13 presentTask` API 还会剔除 `output`。完整原始会话仍在 DSH session 存储中，但任务 JSON 不是无限完整的原始日志。需要审计完整 prompt/response 时需按 sessionId 去查 DSH session 日志。
- 风险：`workflow.js:87 logEvent` 最多保留 400 条事件；超长任务会丢弃早期事件（非消息数据）；消息本身不会按此限制裁剪，但 prompt transcript 在 `prompts.js:110 formatTranscript` 按 maxChars 截断较早内容（真实任务未触发）。
- 真实运行在 `PENDING_APPROVAL` 后被取消（`CANCELLED`），取消后任务文件仍完整保留；审批动作本身没有真实运行验证（仅单测假 driver 覆盖）。

### 4.7 可能导致讨论中断或数据丢失的问题

1. **已修复：`revision.changed` 被忽略导致观点修正误判**
   - 位置：`lib/protocol.js:131 validateDiscussion`（修复前未返回 revision.changed）、`lib/workflow.js:214 materializeRound`（修复前用 `before.trim() !== result.position.trim()` 判定）。
   - 真实证据：真实运行 12 条 discussion 结果中模型明确 `changed=false` 7 次、`changed=true` 5 次；修复前 12 条全部落盘为 `modified`，界面会把“坚持原判”错误显示为“已妥协修正”。已修复为优先遵循 `revision.changed === false`，文本扩写不再误报；真实数据中的 5 true/7 false 与新规则一致。
2. **已修复：引用校验失败时静默替换为最新消息**
   - 位置：`lib/protocol.js:118 resolveMessageRef`（修复前当 messageId 缺失或无效时回退到目标员工最后一条消息，可能让模型没有真实引用也通过校验）。
   - 真实运行中 42/42 raw refs 都有效，所以未发生伪造；但该 fallback 是结构性的引用可信度风险。已改为缺失/无效引用直接校验失败，通过 `repairPrompt` 重试，不伪造引用。
3. **已修复/补强：方案来源与最低方案数**
   - 位置：`lib/protocol.js:220 validateConsolidated`、`lib/workflow.js:435 stageProposing`、`lib/workflow.js:747 createTask`、`lib/prompts.js:274 buildConsolidationPrompt`。
   - 修复前每个方案的 `sources` 可为空，Host 也忽略最低方案数；已补为 sources 至少一个有效员工来源、`minProposals` 落任务并约束主持人整合输出。
4. **仍存在：失败/取消/真实恢复只经过单测假 driver**
   - 位置：`workflow.js:814 pause`、`L833 resume`、`L854 cancel`、`L874 retry`、`L733 recoverInterrupted`。
   - 真实运行只覆盖正常路径+人工取消，未覆盖真实模型超时、部分失败重试、暂停恢复；单元测试通过不能替代真实中断实验。需在 DSH 页面进行一次真实失败/暂停测试。
5. **仍存在：提示词中全量 transcript 截断（超长任务）**
   - `prompts.js:110 formatTranscript` 对最后一个参数 maxChars 做截断；超长任务会让员工只看到近期记录（截断明确提示但可能丢失早期立场背景）。真实任务 26k 限制未触发；属于长任务数据完整性风险。
6. **仍存在：Host API 直接对外访问受限**
   - 本审计外部访问 `127.0.0.1:60085` 返回 401，未用认证绕过；不影响插件内部运行，但影响外部自动化测试/运维探测。

## 5. 本轮已实施修复

| 优先级 | 文件 | 修复内容 | 对应测试 |
|---|---|---|---|
| P0 | `lib/protocol.js`、`lib/workflow.js` | 严格引用：缺失/错误 `messageId` 不再回退伪造；`validateDiscussion` 保留 `revision.changed`，`materializeRound` 以模型声明优先判定修正/坚持 | `test/agent-audit-fixes.test.js`、`test/workflow.test.js` |
| P0 | `lib/protocol.js`、`lib/prompts.js`、`lib/workflow.js` | 主持整合方案必须带有效 `sources` 员工来源，并支持最低方案数约束 | `test/agent-audit-fixes.test.js` |
| P1 | `lib/workflow.js`、`lib/prompts.js`、`prototype/src/state/AppContext.jsx`、`prototype/src/lib/remote.js` | 最低方案数配置 `minProposals` 从 UI/remote 传入 Host、落任务并约束整合；`createTask` 校验范围 2-4 | `test/prompt-templates.test.js`、`test/agent-audit-fixes.test.js`、`test/workflow.test.js` |
| 准确性 | `prototype/src/components/layout/Sidebar.jsx`、`prototype/src/pages/RoundtablePage.jsx` | 将静态夸大文案改为“独立 Agent 会话已启用”“Host 中继消息已启用” | 浏览器回归 |

修复后验收记录（2026-12-16）：

- `node --test test/*.test.js`：**18/18 通过**（含新增严格引用、revision 语义、方案来源/最低方案数、投票隔离测试）
- `prototype` 下 `npm run build`：成功；`npm run build:plugin`：成功，生成根目录 `client.js`（701,293 bytes）
- `plugin_manager set_plugin include:ai-employee-council enabled=true`：`application: applied`
- 无头浏览器回归：独立 Mock 原型 **26/26**；插件模式（Mock Host API）**23/23**；真实持久化任务前端渲染与刷新恢复 **6/6**；控制台无错误
- 真实运行证据：`docs/real-agent-audit-evidence/task-mxpqbaej-85ae86.json`、`run-log.md`；28/28 sessionId 可在 DSH session 存储中找到

## 6. 仍需未验证 / 后续计划

- **真实 Agent Teams**：如需字面接入 DSH `agentTeams` 服务/原生团队成员点对点通信，当前未实现；需要单独设计改造，不属于本轮 P0 数据完整性修复范围。
- **修复后 fresh 真实运行**：受 DSH 401 配对认证限制，本审计未能从会话外部新触发一轮实时真实任务；修复后的严格引用与 revision 语义目前由单元测试、真实运行原始数据回放以及浏览器 Mock Host 测试验证，未做“新模型重新跑完整流程”的验证。建议在 DSH 页面人工发起一项四岗位任务做最终验收并留存新的 `task-*.json`。
- **真实审批**：真实运行到达 `PENDING_APPROVAL` 后被人工取消，未在真实任务上执行审批；审批逻辑由单测覆盖。
- **P1 未完成**：`enforceIndependentAnalysis` Host 配置化、动态读取 DSH 可用模型。
- **P2 未完成**：分歧焦点/少数派自动提取、模板搜索/分组/正文预览。

## 7. 验收结论

- **真实独立 Agent 运行与可追溯协作**：基于真实持久化任务 `task-mxpqbaej-85ae86` 与 28/28 个 DSH session 存储证据，**可确认**四名真实独立 Agent 完成了独立分析、3 轮带真实引用的讨论、5 次真实 changed=true 立场修改、3 份候选方案、4 张独立选票和 3 份真实执行计划；原始讨论输出与落盘内容/引用 42/42 一致，未发现主 Agent 代替员工发言。
- **是否“真正调用 Agent Teams”**：**未实现**，当前是 Host 编排的独立 `ctx.agents.create` 多 Agent 工作流，不是 DSH 原生 `agentTeams` 服务。
- **是否满足“不是主 Agent 拼接”的验收标准**：按已有真实运行证据，**满足**（真实独立员工 Agent + 真实消息引用 + 真实多轮发言/修正 + 独立投票），但需接受“Host 中继轮次通信、非原生 Agent Teams 直连”的架构边界；修复后新一轮实时真实运行仍需按第 6 节补验。
