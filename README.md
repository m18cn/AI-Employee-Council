# AI Employee Council

`@local/ai-employee-council` — DeepSeek Harness 插件：带左侧栏入口的 **AI Employee Council（AI 员工圆桌决策系统）**。

## 目录

```
aiEmployeeCouncil/
├─ index.js               Host 插件入口：服务、HTTP API、任务控制
├─ client.js              Web Client 模块（由 prototype 构建生成）：侧栏入口 + 新工作台 UI
├─ client.legacy.js       旧版工作台备份，不参与插件加载
├─ cordis.patch.yml       插件行声明
├─ lib/
│  ├─ constants.js        状态机、评价维度与权重
│  ├─ json.js             宽容的 JSON 对象提取
│  ├─ knowledge.js        加载团队规则与员工技能（rules/ + skills/）
│  ├─ role-templates.js   岗位行为规范模板与三层规范运行时组合
│  ├─ decision-map.js     五层决策关系图、候选方案与关系边模型
│  ├─ store.js            员工与任务持久化（原子写）
│  ├─ protocol.js         各阶段输出校验、投票计算
│  ├─ prompts.js          各阶段提示词
│  ├─ workflow.js         六阶段状态机、检查点、暂停/恢复/重试
│  └─ agent-runner.js     通过 ctx.agents.create() 运行独立 DSH Agent
├─ rules/AGENTS.md        团队最高行为规则（注入系统提示）
├─ skills/<id>/SKILL.md   员工专业技能（10 项，按员工配置加载）
├─ prototype/             工作台前端源码（React 19 + Vite 8 + Tailwind CSS v4 + Lucide）
├─ docs/                  详情页与协议文档
├─ locale/                插件展示元数据
└─ test/                  Node 内置测试（假 driver 验证状态机）
```

## 运行前提

- Host 插件注入 `webServer` 与 `agents`，并通过 `ctx.get('agentDefaultModel')` / `ctx.get('agentPresets')` 读取默认模型与默认 preset。
- 每个员工运行是一个独立的 DSH Agent 会话：使用默认 Agent preset（若存在）、注入员工档案 + 公司通用规范 + 岗位专属模板 + 员工个人规范 + 已确认经验 + 已选技能；工具被限制为空（`tools.restrict({ allow: [] })`），不会执行文件、终端或网络操作。
- 员工的 `model` 若填写 `provider` + `model`，则使用独立模型；留空继承 DSH 默认模型。

## 数据目录

`~/.dsh/ai-employee-council/`

- `employees.json`：员工档案（首次缺失时写入 6 名示例员工：产品、技术、财务、市场、事实核查、反方顾问）
- `tasks/<taskId>.json`：任务完整状态（团队快照、消息、立场历史、轮次、方案、选票、投票结果、计划、审批、运行记录、事件）

## 工作流

详见 `docs/architecture.md`、`docs/discussion-protocol.md`、`docs/voting-rules.md`。

## 测试

```
node --test test/*.test.js
```

## 工作台 UI 与构建

插件左侧栏「AI Employee Council」入口加载的新工作台源码位于 `prototype/`，通过 `npm run build:plugin` 打包为根目录 `client.js`（DSH Client 模块格式），并通过 `/ai-employee-council/v1/*` 使用真实 Host 数据；员工、任务、投票、审批、执行与 Decision Map 状态每隔约 2.2 秒刷新。Decision Map 与执行中心共用执行实体，节点状态实时同步，并保存批准/结构变更/最终结果版本快照。

```bash
cd prototype
npm install
npm run build:plugin   # 生成 ../client.js
```

`prototype` 也可独立运行（`npm run dev` → http://127.0.0.1:4317），独立模式使用内置 Mock 数据便于 UI 演示；在 DSH 插件内运行时自动切换为 Host API 模式。详见 [prototype/README.md](prototype/README.md)。
