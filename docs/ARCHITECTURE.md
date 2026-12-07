# Genesis 架构与扩展指南

## 1. 设计原则

1. **引擎与表现分离**：`src/` 不导入 DOM；`public/` 只读取快照和调用明确的世界操作。
2. **确定性优先**：单一 PRNG 贯穿世界生成与选择；所有行动、天气、出生、死亡都可通过 seed 复现。
3. **规则数据化**：数值在 `config.js`；行动在注册表；商品/配方/职业在单一数据源。
4. **可审计性**：每个决策保存分数分解、备选行动、Q 值与真实奖励；UI 可逐项查看。
5. **可替换**：市场、行动、世界生成、指标和渲染均为可独立替换的模块；不需要改主循环就能加行为。
6. **离线运行**：不依赖 CDN、字体、图表库或网络 API。

---

## 2. 模块图

```text
                    ┌─────────────────────┐
                    │   server.js (Node)   │
                    │  static + /health    │
                    └─────────┬───────────┘
                              │ HTTP
┌─────────────────────────────▼──────────────────────────────┐
│ public/app.js                                              │
│  time loop · DOM updates · inspector · god actions · export │
├──────────────────┬─────────────────────┬───────────────────┤
│ public/renderers │ public/index.html   │ public/styles.css │
│ WorldRenderer    │ panel layout        │ observatory theme │
│ MiniChart        │ SVG icons           │ responsive rules  │
└────────┬─────────┴─────────────────────┴───────────────────┘
         │ import
┌────────▼───────────────────────────────────────────────────┐
│ src/simulation.js                                          │
│  step orchestration · births/deaths · interventions · export│
├────────────┬──────────┬──────────┬──────────┬─────────────┤
│ world.js   │ agent.js │actions.js│ market.js│organization │
│ terrain    │ state    │ registry │ auction  │ affinity    │
│ climate    │ needs    │ scores   │ orders   │ treasury    │
│ resources  │ wealth   │ learning │ matching │ aid         │
├────────────┴──────────┴──────────┴──────────┴─────────────┤
│ metrics.js · rng.js · names.js · config.js                 │
└────────────────────────────────────────────────────────────┘
```

### 文件职责

| 文件 | 读它来理解 / 修改什么 |
|---|---|
| `src/config.js` | 所有世界尺度、资源、配方、市场与组织参数 |
| `src/rng.js` | 可复现随机数、Gumbel 探索噪声 |
| `src/world.js` | 地形生成、季节、气候、资源再生、局部搜索、移动、存档快照 |
| `src/agent.js` | 个体生命周期、需求、技能、财富、记忆、关系、快照 |
| `src/actions.js` | 行动注册表、可解释评分、执行、行动价值学习 |
| `src/market.js` | 订单生成、撮合、参考价更新、成交记录 |
| `src/organization.js` | 组织形成、成员、公共金、互助、角色 |
| `src/metrics.js` | Gini、分位数、财富直方图、职业熵、行为归因 |
| `src/names.js` | 随机姓名与组织名 |
| `src/simulation.js` | tick 顺序、出生/死亡、神谕干预、视图与导出 |
| `public/app.js` | 时间循环、仪表盘、图层切换、档案、下载 |
| `public/renderers.js` | Canvas 地形/智能体/网络/成交弧线与迷你图表 |

---

## 3. 一周期（tick）的精确顺序

`Simulation.step()`：

```text
1. day += 1; 清空当日 GDP / births / deaths
2. world.tick(day)                        # 季节、气候、资源再生
3. 处理气候冲击结束事件
4. maybe 自然气候事件（确定性 rng 调度）
5. market.beginDay(day)
6. kinSupport()                           # 儿童获得父母食物
7. 对 actors = agents.slice()：
     beginCycle()                         # 年龄、进食、健康、工具、丢弃积压
     if 死亡条件 → kill()
     registry.decide(agent, ctx)          # 评分 → 探索 → 执行 → RW 更新
8. 清扫冲突造成的 health ≤ 0
9. market.clear(livingAgents, day)        # 所有活人提交订单、撮合
10. orgManager.tick(livingAgents, day)    # 公共金、互助、解散
11. 每 6 周期更新职业
12. computeMetrics() + history.push()
```

注意：

- 新生的子代在本周期之后加入 `agents`，不会在同一周期行动。
- 行动执行期间可以新增/移除组织或更新关系；这些全部写入同一状态。
- 市场在所有行动之后清算，因此本周期采集/制作的产出可以立即进入订单。
- 上帝模式方法是同步的，并立即重新计算指标（`refreshMetrics()`）。

---

## 4. 确定性

### 4.1 单一随机源

`new Simulation({ seed })` 创建 `RNG(seed)`，之后：

- 世界地形、肥力、初始关系；
- 所有行动选择中的 Gumbel 噪声；
- 采集噪声；
- 生长/死亡/疾病；
- 天气调度、姓名；
- 订单中的随机优先级

都从这一个实例取数。没有 `Math.random()` 进入引擎（UI 只用于随机 seed 字符串与静态计时）。`Math.random()` 在 UI 中的唯一用途是生成新的随机 seed 文本。

### 4.2 复现实验

```js
const a = new Simulation({ seed: 'repro-seed' });
a.run(50);
a.setClimate({ rainfall: 0.82 });
a.injectResource('food', 200);
a.run(40);

const b = new Simulation({ seed: 'repro-seed' });
b.run(50);
b.setClimate({ rainfall: 0.82 });
b.injectResource('food', 200);
b.run(40);

JSON.stringify(a.summary()) === JSON.stringify(b.summary()); // true
```

测试 `same seed and same interventions are reproducible` 覆盖这条路径（120 周期）。

### 4.3 浮点现实

JS number 是 IEEE-754 double。相同 JS 引擎与相同操作顺序应逐位一致；不同运行时版本理论上可能在极小尾数上不同。基准在同一环境重跑验证。`createdAt`/`exportedAt` 是元数据，不参与模拟。

---

## 5. 扩展点

### 5.1 新行动（推荐，不改主循环）

```js
export const careAction = {
  id: 'care',
  label: '照护病人',
  available: (agent, ctx) => !agent.isChild && ctx.agents.some(
    (o) => o.id !== agent.id && o.alive && o.health < 40,
  ),
  score: (agent, ctx) => {
    const need = 0.4 + agent.traits.altruism * 0.9;
    const learning = (agent.q.care ?? 0.3) * 1.2;
    return {
      value: need + learning,
      components: { need, material: 0, trait: agent.traits.altruism, learning, exploration: 0 },
      reason: '附近有人在生病，利他倾向被触发',
    };
  },
  execute: (agent, ctx) => {
    const patient = ctx.agents
      .filter((o) => o.id !== agent.id && o.alive && o.health < 40)
      .sort((a, b) => a.health - b.health)[0];
    if (!patient) return { reward: 0.05, text: '没有找到需要照护的人。' };
    patient.health = Math.min(100, patient.health + 4);
    agent.adjustAffinity(patient, 0.04, ctx.day);
    patient.adjustAffinity(agent, 0.07, ctx.day);
    agent.addMemory(ctx.day, 'care', `照护了 ${patient.name}。`, 0.5);
    return { reward: 0.45, text: `照护了 ${patient.name}。` };
  },
};

const sim = new Simulation({ seed: 'care-seed', extraActions: [careAction] });
```

约束：

- `score()` 必须返回 `{ value, components, reason }`；`components` 用于行为归因。
- `execute()` 必须返回 `{ reward, text }`，reward 应在 0–1，并且反映真实状态变化。
- `available()` 必须可安全地读取 `ctx`，不能修改状态。
- Q 更新会自动发生在 `ActionRegistry.decide()` 中，无需手写。
- 若添加 UI 角色颜色，在 `OCCUPATIONS` 增加映射。

### 5.2 新商品 / 配方

修改：

1. `GOODS`：加入 id、标签、颜色、基准价、单位。
2. `RECIPES`：加入原料、技能、劳动。
3. `world.js` 的资源上限与再生（如果是自然资源）。
4. `market.js` 会自动遍历 `GOOD_IDS`，无需改撮合。
5. UI 的图标/市场行会通过 `GOODS` 自动生成，但可能需要微调布局。
6. 职业映射如需新角色，在 `actions.js` 的 `recordWork` 类别与 `agent.js` 的 `computeOccupation` 增加。

### 5.3 新世界规则

- 季节长度：`config.time.seasonLength/yearLength`。
- 资源再生率：`world.js` 的 `tick()` 常数（可提升为配置）。
- 气候生产力公式：`world.js` 的 `productivity()`。
- 地形类型：`TERRAIN` 与生成分位数逻辑。
- 死亡/生育：`simulation.js` 与 `agent.js`。

### 5.4 新指标

`metrics.js` 的 `computeMetrics()` 接收 `agents, market, world, orgs, productionToday`。增加统计并加入返回对象；`public/app.js` 的 `updateKpis/updateWealth/...` 读取它。历史会自动保存。

### 5.5 可选 LLM 叙事适配器

核心引擎故意不同步调用 LLM。推荐方式：

```text
Simulation snapshot
      │
      ├── 现有规则/学习世界（同步、确定）
      │
      └── NarrativeAdapter（异步、可选）
            生成“编年史摘要”或“领袖演讲”
            明确标记来源、模型、耗时、提示词 hash
            永远不写回价格/人口/库存
```

如果允许 LLM 参与决策：

- 在 `lastDecision.components.llm` 记录其数值贡献；
- 导出 `modelNotes.llmDriven`；
- 提供关闭开关和 seed 回退；
- 不得把 LLM 生成的结果伪装成规则涌现。

---

## 6. 浏览器表现层

### 6.1 数据流

```text
raf loop
  ├── sim.step() × speed
  ├── every 240ms: sim.getView(layer) → DOM + map view
  ├── every 80ms: renderer.render()
  ├── every 900ms: chart.drawLine()
  └── every 520ms: selected agent → sim.getAgentDetail() → inspector
```

`getView()` 返回：

- 世界快照 + 紧凑地图（1904 格）
- 活智能体摘要（无完整记忆，避免每帧传输大量数据）
- 组织、市场、事件、最近 320 条指标
- 行为归因、LLM 状态、配置摘要

`getAgentDetail(id)` 才返回完整技能、性格、记忆、关系和决策候选。

### 6.2 Canvas 图层

`WorldRenderer`：

- 地形基础；水域浅滩、海岸描边、资源点；
- `civilization`：占用色点 + 成交弧线；
- `resource`：按每格主导资源比例着色；
- `wealth`：按同格财富总和生成热区；
- `social`：组织中心辐射线 + 伴侣线 + 成员颜色；
- 选中/悬停脉冲环；
- 所有几何转换集中在 `cellToPixel`/`hitTest`。

`MiniChart` 与 `drawSparkline` 使用 Canvas，自适应 DPR 和 ResizeObserver。

### 6.3 时间循环

- 基准 `BASE_TPS = 2`；速度 1×/2×/4×/8×。
- 用 `requestAnimationFrame` 累积时间，单帧最多 24 步，避免后台标签页恢复时爆炸。
- 暂停时不执行 `sim.step()`，但 UI 仍以低频率刷新（例如档案与悬停）。
- 设置 `sim.running` 与 UI 的 `paused` 同步；`GENESIS.step()` 为测试提供临时推进。

---

## 7. 服务端

- Node 内置 `http`；无框架、无热更新服务。
- 路由：
  - `/health` → JSON；
  - `/src/*` → 核心模块；
  - 其他 → `public/`；
- 路径规范化防止目录穿越；`no-store` 防止开发时缓存旧模块；
- 内容类型白名单；`X-Content-Type-Options: nosniff`。

生产部署可用任意静态服务器；`server.js` 只是方便本地运行。

---

## 8. 性能预算

在同一台 Mac（Apple Silicon，Chrome 158，1440×900）上：

- 地图 1,904 格 + 200 个智能体：Canvas 12 fps，主线程无卡顿；
- 模拟 2×（4 tick/s）常驻：约 1–3% CPU（取决于人口）；
- 8×（16 tick/s）短时间推进仍可用；导出大 JSON 时是一次性开销；
- 500 周期 3 seed 实验约 20 秒（Node 24）；
- 1000 周期单 seed + 完整导出约 5.5 MB。

优化方向：静态地图缓存为离屏 Canvas，按地形层增量更新；导出时流式压缩。当前为可读性保留直接绘制。

---

## 9. 测试结构

```text
tests/rng.test.js          PRNG / hash / helper
tests/market.test.js       纯撮合逻辑
tests/metrics.test.js      Gini / 分位数 / 直方图 / 熵
tests/simulation.test.js   多周期、复现、守恒、干预、导出
scripts/ui-smoke.js        CDP 真实浏览器交互
scripts/experiment.js      多 seed 基准
```

运行：

```bash
npm test
npm run smoke
npm run experiment
```

---

## 10. 新增功能检查清单

- [ ] 新行动是否返回真实 reward？
- [ ] 是否读取了不该读取的全局信息？（智能体只能局部感知）
- [ ] 是否破坏货币守恒（除显式死亡销毁/神谕注资）？
- [ ] 是否在相同 seed 下可复现？
- [ ] 是否在 `metrics` / `lastDecision` 中可审计？
- [ ] UI 是否显示来源（规则/学习/LLM）？
- [ ] 是否添加了测试与文档？
