# AI Employee Council · 工作台前端

**AI Employee Council（AI 员工圆桌决策系统）** 工作台前端，采用 React 19 + Vite 8 + Tailwind CSS v4 + Lucide Icons。源码同时服务于两个入口：

- **DSH 插件内**：`npm run build:plugin` 打包为根目录 `client.js`，注册到 DSH 侧栏与主面板，数据来自真实 Host API（`/ai-employee-council/v1/*`），每约 2.2 秒轮询状态与任务详情。
- **独立原型**：`npm run dev`（http://127.0.0.1:4317），使用内置 Mock 任务与 Mock 交互，适合 UI 演示与回归测试。

## 运行

```bash
cd prototype
npm install
npm run dev            # 独立 Mock 原型 http://127.0.0.1:4317
npm run build          # 独立构建产物在 prototype/dist
npm run build:plugin   # 打包 DSH Client 模块到 ../client.js
```

当前已启动的开发地址：`http://127.0.0.1:4317/`

## 页面与交互

- **决策工作台**：4 列 KPI、任务流筛选、任务卡片（头像组 / 当前阶段 / 第一名得分 / 进入圆桌 / 查看执行计划）、右侧新建客户需求面板（示例填充、参与员工多选、轮次与最低方案数预设、强制独立分析开关、上下文隔离提示）。
- **圆桌会议室**：圆桌席位卡片（实时状态、独立模型、核心立场，点击席位筛选发言与往来消息）、分阶段讨论时间轴（独立分析 / 初始观点公开 / 交叉质疑与观点修正，支持折叠）、引用块点击定位高亮原消息、观点修正前后对比卡、观点演变矩阵、核心分歧焦点、真实性校验、深色终端运行日志、底部老板观察员控制台（追加需求开启新轮次）。
- **方案与投票**：候选方案领奖台（冠军卡、与第二名分差、各员工个人加权分）、可切换方案详情、多维加权投票矩阵（6 维度 × 权重 × 员工原始分 + 维度均分 + 综合得分）、密封投票状态（未全部提交时不暴露评分与理由）、员工投票理由与少数派异议卡片、4 个详情 Tabs（概览 / Roadmap / 技术架构 / 预算与成功标准）、悬浮审批底栏（打回重新讨论 / 选择其他候选方案 / 批准并锁定计划）。
- **AI 员工档案**：岗位筛选与搜索、员工卡片（启用开关、模型 / Skills 胶囊、展开核心属性）、历史参会记录弹窗、招聘/编辑抽屉（8 项字段 + Skills 多选 + 深色 AGENTS.md 在线编辑器 + 删除确认）。

## 内置 Mock 任务（支持左下角活跃任务切换）

1. `task-ledger` — **AI 记账产品开发方案**：待老板审批，已揭晓 3 个候选方案（加权总分 8.7 / 7.9 / 7.2，分差 +0.8）；批准后状态变为「老板已批准」，已归档决策计数 +1。
2. `task-knowledge` — **企业知识库 SaaS · 定价与订阅模式**：6 名员工圆桌讨论中（第 2/3 轮），展示思考中 / 正在回应 @David 等实时席位状态；追加需求后进入第 3 轮；方案页显示「方案尚未冻结」占位。
3. `task-fitness` — **AI 健身陪伴 App · 增长与变现**：独立密封投票中（3/4 提交，结果隐藏）；点击「模拟最后一位员工提交并揭晓」后揭晓排名并解锁老板审批。

新建需求提交后会进入「独立分析中」，约 2.2 秒后 Mock 自动完成独立分析并公开初始观点，进入圆桌讨论。

> 所有数据均为结构化 Mock 记录，仅用于原型演示；分数由 `lib/scoring.js` 按固定权重实时计算，保证表格、领奖台与综合分逻辑自洽。刷新页面会重置 Mock 状态。

在独立原型 URL 后加 `?embedded=1` 可本地模拟插件模式（请求真实 `/ai-employee-council/v1/*` 接口，适合配合拦截或本地 Host 调试）。

## 插件模式（真实 Host API）

- `src/lib/remote.js` 负责把 Host 任务/员工转换为界面数据：任务消息、观点修正、六维原始分与加权总分、密封/揭晓状态、Roadmap（来自计划阶段）、审批记录与运行日志；员工 `model` 为空时显示「继承默认模型」，保存时写回 Host 的 `{ provider, model }`；`roleCategory` 与 `agentsMd` 随员工档案持久化。
- `AppContext.jsx` 在 `embedded` 模式下轮询 `/state` 与变更任务的 `/task?id=`，并把创建任务、暂停/继续、追加需求、审批、打回讨论、取消、断点重试、员工增删改查转发到 Host API。
- 插件内默认收起原型的 220px 内部侧栏为 68px 图标导航，避免与 DSH 宿主侧栏形成过宽的双栏；点击底部箭头仍可展开。
- `src/plugin.css` 仅引入 Tailwind 的 theme/utilities（不含 preflight），所有基础重置限定在 `.aec-app` 内；`src/index.css` 供独立原型使用完整预检。构建脚本会展开 CSS `@layer`（避免宿主页面无层级的全局规则压过插件样式）并将全部 CSS 与 base64 字体内联进 `client.js`，由 `plugin-entry.jsx` 注入一个带清理的 `<style>`，避免影响宿主页面样式。

## 目录

```
prototype/
├─ src/
│  ├─ App.jsx                    应用外壳（Sidebar + TopBar + 页面 + Toast）
│  ├─ data/                      颜色/维度/Skills 常量、Mock 员工与任务、流程模板
│  ├─ state/AppContext.jsx       全局 Mock 状态与行为（reducer + actions）
│  ├─ lib/                       cn、加权评分、remote Host API 适配
│  ├─ plugin-entry.jsx           DSH Client 模块入口（侧栏 + 主面板注册、样式注入）
│  ├─ plugin.css                 插件隔离版 Tailwind 样式入口
│  ├─ components/
│  │  ├─ ui/                     Avatar / Button / Pill / StatusBadge / Modal / Switch
│  │  ├─ layout/                 Sidebar / TopBar（状态机 Stepper / 安全红线）
│  │  ├─ dashboard/              KpiCard / TaskStreamCard / NewTaskPanel
│  │  ├─ roundtable/             SeatCard / MessageCard / TimelineGroup / ConsensusPanel / TerminalLog / BossBar
│  │  ├─ proposals/              PodiumCard / VotingMatrix / BallotCard / ProposalDetails / BossDecisionFooter
│  │  └─ employees/              EmployeeCard / EmployeeDrawer / AttendanceModal
│  └─ pages/                     DashboardPage / RoundtablePage / ProposalsPage / EmployeesPage
├─ public/favicon.svg
├─ preview/                      无头 Chrome 实测截图
├─ scripts/build-plugin.mjs      生成根目录 client.js 的构建脚本
├─ dist/                         独立原型构建产物
└─ dist-plugin/                  插件构建中间产物（CSS/JS，不对外暴露）
```

## 设计令牌

见 `src/index.css` 的 `@theme`：`--color-canvas #F8FAFC`、`--color-surface #FFFFFF`、`--color-brand #2563EB`、`--color-analysis #0284C7`、`--color-challenge #E11D48`、`--color-revised #D97706`、`--color-approved #059669`、`--color-terminal #0B1220`；字体为 Inter Variable + JetBrains Mono Variable（本地打包，无外网字体请求）。

## 已验证

使用 Chrome 无头浏览器在实际运行页面完成 26 项独立原型交互检查（页面切换、引用定位、席位筛选、方案切换与加权分核对、Roadmap 页签、老板审批与锁定、员工抽屉、Task B 实时状态与追加需求、Task C 密封揭晓、新建任务自动流转），以及配对 Mock Host API 的 21 项插件模式检查（Host 任务消息/修正 Diff/席位立场、投票分数与矩阵、Roadmap、取消确认、审批调用、员工类别与继承模型、创建任务）。`npm run build`、`npm run build:plugin`、`node --test test/*.test.js`（11 项）全部通过；浏览器控制台无错误。
