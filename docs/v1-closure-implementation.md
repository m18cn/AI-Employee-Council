# AI Employee Council V1.0 闭环实现说明

## 本轮实现

### 1. 最终结果与员工经验闭环

`recordFinalOutcome()` 在保存最终结果后，为参与员工自动生成待确认经验：

- 来源任务：当前任务 ID
- 实际结果：`finalOutcome.actualResults`
- 偏差/教训：`finalOutcome.lessons`
- 假设：关键假设或方案适用条件
- 证据：事实核查 claims
- 适用范围：任务标题
- 状态：`pending`，必须老板确认

同一任务不会重复自动生成经验。

### 2. 经验模型升级

经验记录新增：

- `scope`
- `version`
- `history`
- `expiredAt`
- `supersededBy`

修改经验会：

- 将当前版本保存到 `history`
- 版本号 + 1
- 状态回到 `pending`
- 清除旧过期标记

过期经验不进入 `confirmedOnly` 查询，也不进入员工 prompt。

新增接口：

- `POST /employee/experiences/update`
- `POST /employee/experiences/expire`

### 3. Decision Map 五层重定义

层级：

- L1 需求与目标
- L2 分析与论证
- L3 方案与决策
- L4 执行与交付
- L5 结果与经验

新增节点：

- analysis
- assumption
- evidence
- objection
- controversy
- proposal
- vote
- approval
- feature
- subfeature
- experience
- improvement

新增关系：

- derivedFrom
- rebuts
- delivers
- alternative

Decision Map 继续使用真实任务、执行实体、投票结果、最终结果和员工经验，不维护第二份执行数据。

### 4. 软件任务拆解

计划结构新增 `modules`：

```json
{
  "modules": [
    {
      "name": "用户系统",
      "features": [
        {
          "name": "登录",
          "subfeatures": ["短信登录", "密码登录"],
          "technicalDesign": "会话令牌 + 认证中间件",
          "developmentTasks": ["实现登录接口"],
          "testTasks": ["登录成功用例", "登录失败用例"],
          "acceptanceCriteria": ["支持安全登录"],
          "deliverables": ["登录接口"]
        }
      ]
    }
  ]
}
```

阶段任务支持对象结构，执行实体保存模块结构及任务级技术设计、测试任务、模块/功能归属。

### 5. 员工表现汇总

`GET /employee/experiences?id=...` 现在同时返回：

- `counts`
- `performance.total`
- `performance.confirmed`
- `performance.expired`
- `performance.taskCount`
- `performance.lastUpdatedAt`

### 6. UI 入口

- Decision Map 页面支持新关系类型。
- 员工抽屉支持经验范围、版本、过期状态、修改后确认、拒绝、撤销确认、标记过期。
- 执行管理页面显示任务描述、模块、功能、技术设计和测试任务。

## 相关文件

- `lib/store.js`
- `lib/workflow.js`
- `lib/decision-map.js`
- `lib/protocol.js`
- `lib/prompts.js`
- `index.js`
- `prototype/src/state/AppContext.jsx`
- `prototype/src/components/employees/EmployeeDrawer.jsx`
- `prototype/src/pages/DecisionMapPage.jsx`
- `prototype/src/pages/ExecutionPage.jsx`

## 测试

```text
node --test test/*.test.js
tests 40 / pass 40 / fail 0
```

## 生产构建

```text
cd prototype
npm run build
npm run build:plugin
```

前端 `prototype/dist` 与插件 `client.js` 已成功生成，构建后回归测试 40/40 通过。
