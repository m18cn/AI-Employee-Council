# 讨论协议

## 阶段一：独立分析（ANALYZING）

- 所有参与员工并行（受并发限制）接收同一份客户需求与老板补充要求。
- 每名员工在独立的新 Agent 会话中运行，看不到其他员工的输出。
- 输出结构化分析：问题理解、核心判断（`position`）、要点、机会、风险、建议、初步方案想法、置信度。
- 完成后以消息类型 `analysis` 写入讨论记录（`discussionRound = 0`，`receiverId = public`），并记录为每名员工的第一条立场。

## 阶段二～四：圆桌讨论（DISCUSSING）

每一轮的所有员工并行运行；第 N 轮只能看到第 0～N 轮（含老板标注）的已持久化消息，因此所有回复必然引用**此前已存在的真实发言**。

每名员工输出：

```json
{
  "position": "本轮结束时的立场",
  "statement": "公开发言",
  "replies": [
    { "to": "emp-alex", "messageId": "m3", "type": "challenge|support|question|supplement", "content": "..." }
  ],
  "revision": { "changed": false, "before": "", "after": "", "reason": "" },
  "continueDebate": false,
  "continueReason": ""
}
```

校验规则（`lib/protocol.js`）：

1. `position` 与 `statement` 必填；`replies` 至少 1 条且必须指向另一名参与员工（不能回复自己）。
2. 每条回复的 `to` 解析为团队内员工；`messageId` 必须命中该员工此前发出的真实消息，否则回退到该员工最近一条真实消息，不允许凭空引用。
3. 若该员工在之前轮次收到过尚未回应的 `challenge` 或 `question`，必须逐条以 `messageId` 精确引用并回应，否则本次输出校验失败并按重试流程重新运行。
4. 校验失败触发重试（最多 `maxAttempts`），重试提示附带错误原因与上次输出（截断）。仍失败则任务 `FAILED`，不会把残缺结果写成完整发言。

落地记录：

- 每名员工的公开立场写成 `statement` 消息；每条回复写成独立消息，字段包括 `taskId / discussionRound / senderId / receiverId / messageType / content / referencedMessageIds / createdAt`。
- 立场变化以「新立场文本与上一轮不同」为准记录到 `positions[employeeId]`：`round / before / after / change(retained|modified) / reason / messageId / at`。员工可坚持原观点，也保留少数派意见。
- 不强制每名员工必须反对别人；`support`、`question`、`supplement` 同样是有效交流。

## 轮次停止条件

每轮完成并落地后计算：

- `pending`：仍未被目标员工回应的 `challenge/question` 消息（精确引用其 ID）。
- `unappliedNotes`：老板已追加但尚未纳入任何轮次的补充要求。
- `anyContinue`：任一员工将 `continueDebate` 设为 `true`。

规则：

- 若存在未应用的老板补充要求：若当前轮次 < `hardMaxRounds`（默认 8），追加一轮，并将这些补充要求分配并写入消息记录；否则停止。
- 若当前轮次 ≥ `maxRounds`：停止，结束原因 `max-rounds`；仍未回应的问题记入 `unresolvedQuestions`。
- 否则若存在 `pending` 或 `anyContinue`：进入下一轮。
- 否则停止，结束原因 `sufficient`（例如全员表示无需继续或只剩支持/补充）。

老板中途追加需求：

- 讨论中追加：作为下一条新轮次的输入（不修改已有轮次）。
- 方案/投票/计划阶段追加：中止当前阶段，关闭当前方案周期（保留全部历史），开启新讨论轮次，之后重新进入方案、投票与计划阶段（形成新的周期 `cycle`）。
- 等待审批时追加或点击「重新讨论」：直接开启新讨论轮次并回到 `DISCUSSING`，旧周期的方案、选票与计划保持不变。
