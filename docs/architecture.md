# 架构

## 技术路线

- **产品层（本插件）**：员工档案、讨论协议、方案冻结、投票计算、执行计划、审批与持久化。
- **原生 Agent 能力**：每个员工每次运行通过 Host `ctx.agents.create()` 创建一个独立 DSH Agent（独立 SessionId、独立上下文、独立模型选择）。不使用共享提示词拼接；也不依赖实验性的 `agentTeams` 任务板（其仅提供团队任务管理，不提供圆桌投票协议）。
- **通信**：讨论轮次之间，Host 将上一步已持久化的真实发言按 `sender_id / receiver_id / referenced_message_ids` 投递到接收员工的下一轮提示中；每名员工的回复被校验必须引用真实存在的消息 ID。员工之间不能绕过协议互相改票。
- **界面**：Web Client 通过 `ctx.slots.inject('sidebar.panellist')` 注册侧栏入口，`ctx.slots.register({ name: 'main', key: 'ai-employee-council' })` 注册主面板；数据经 Host `webServer` 的 `/ai-employee-council/v1/*` JSON 接口读写。

## 状态机

```
CREATED → TEAM_BUILDING → ANALYZING → DISCUSSING ⇄ PROPOSING → VOTING → PLANNING → PENDING_APPROVAL → APPROVED
                              ↑                                                         │
                              └──────────── 重新讨论 / 老板补充要求（新轮次）───────────┘
任意运行态 → PAUSED → 恢复至断点
任意运行态 → CANCELLED
任意运行态 → FAILED → 重试至断点
```

- `maxRounds`：每个任务的最大正常讨论轮次（1–5）。
- `hardMaxRounds`：含老板补充需求触发的额外轮次在内的硬上限（默认 8）。
- 每个阶段按员工/方案逐项落盘检查点，任何一项完成后立即写入任务文件；重试或恢复只重跑缺失项。
- 阶段结束时产生的中间结构（`analysis.results`、`rounds[].results`、`proposalDrafts`、`ballots`、`plans`）均以 `employeeId` / `proposalId` 为键，重复运行幂等。

## 运行与中断

- 每个任务有一个内存 runner 持有 `AbortController`；暂停/取消/追加需求会中止当前阶段中仍在运行的 Agent（`agent.cancel({ kind: 'user' })`）。
- 插件卸载或 DSH 重启后，残留的运行态任务在下次加载时被标记为 `PAUSED`（`pausedFrom` 保留断点），由老板点击「继续」恢复。
- 每个 Agent 运行有超时与最多 2 次尝试（可在插件配置调整）；每次尝试创建全新会话并在提示中附带上一次的校验错误。重试仍失败则任务进入 `FAILED`，失败信息记录阶段、员工、尝试次数和错误。
- 投票阶段中，未完成的员工不会生成选票；只有全部选票有效提交后才解封并计算排名。若投票期间失败，已提交的选票保持密封状态，重试只补未提交员工。

## 主要文件

- `index.js`：注册 HTTP 路由、加载知识、创建 Store / Driver / Workflow、调度任务运行、卸载清理。
- `lib/workflow.js`：状态机与检查点。
- `lib/protocol.js`：各阶段 JSON 校验、引用解析、加权评分。
- `lib/agent-runner.js`：创建独立 Agent、注入 system prompt、禁用工具、收集输出、超时/中止处理。
- `client.js`：React（`require('react')`，由 Host 提供）工作台界面。
