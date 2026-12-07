# GENESIS · 创世纪

> 一个不播放剧情的可交互文明沙盒。世界只提供资源、规则与摩擦；人口、价格、分工、组织和不平等，是 100 个智能体反复行动之后留下的统计痕迹。

![Genesis 世界观测台](results/genesis-overview.png)

Genesis 是一个完全离线可运行的单页 Web 应用。它包含确定性世界生成、100 个具身智能体、局部资源采集、技能与行动价值学习、供需撮合市场、自发组织、繁殖与继承、实时统计、上帝模式干预和 JSON 实验导出。

**核心行为不依赖大语言模型，也不包含预设剧情。** 规则驱动与在线学习驱动的边界在智能体档案中逐项可见（LLM 恒为 0%）。

| 需求 | 在 Genesis 中如何实现 |
|---|---|
| 采集、生存、交易、合作、竞争、繁殖 | 局部资源采集 / 代谢与死亡 / 限价市场 / 社交信任与互助 / 稀缺资源竞争与劫掠 / 有条件繁殖 |
| 根据历史经验和环境变化调整行为 | RW 行动价值 + 干中学 + 价格信念 + 气候与市场信号进入效用函数 |
| 价格由供需产生 | 双边限价订单簿；成交价由限价交叉决定；参考价按 VWAP 与失衡更新 |
| 组织、贫富、职业自然产生 | 关系阈值触发的组织；市场/技能/继承导致的财富分布；按实际产值认定的职业 |
| 可视化观察 + 上帝模式 | Canvas 观测台、四图层、智能体档案；气候/资源/人口/灾害干预 |
| 实时统计 | 人口、GDP、财富分布、Gini、成交量/额、价格、职业、组织 |
| 暂停/加速/重置/种子/导出 | 1×–8× 时间控制、seed、重置、完整 JSON 下载 |
| 模块化扩展 | 行动注册表、配置、独立 world/market/org/metrics/renderer |

---

## 1. 快速运行

项目零运行时依赖，不需要 `npm install`。需要 Node.js 20+（浏览器冒烟测试另外需要本机 Chrome 与 Node 22+ 的全局 `WebSocket`）。

```bash
cd /Users/xxlii/Documents/deepseek-harness/default-workspace
npm start
# http://127.0.0.1:4173
```

当前已在 `http://127.0.0.1:4173` 启动。可用 `PORT=4300 npm start` 更换端口。

```bash
npm test              # 19 个单元 / 集成测试
npm run experiment    # 三随机种子 × 500 周期基准，并导出实验结果
npm run smoke         # headless Chrome 驱动真实 UI，验证交互并截图
```

其他命令：

```bash
node server.js 4300            # 指定端口
node scripts/experiment.js --cycles 800 --seeds genesis-04,river-07
```

---

## 2. 设计目标与诚实边界

这个项目的目标不是“播放一段文明故事”，而是建立一个可重复观察的**生成系统**：

- 100 个初始智能体每个都有独立的性格、技能、健康、饱食、现金、库存、伴侣、亲属、组织、价格信念、记忆与行为价值。
- 智能体只能在自己的局部视野内找资源，不能读取全图最优解或全局资源表。
- 市场价格来自买卖双方的限价订单撮合，初始价格仅作为先验；没有“目标价格”。
- 人口、基尼系数、职业分布、组织数量、价格等没有预设目标，也不用于反向调整世界。
- 每一条编年史事件都由实际状态变化产生：出生、死亡、结伴、建组织、冲突、气候冲击、神谕干预。

**不是**：LLM 角色扮演、脚本化剧情、预制职业阶级、用目标曲线生成的假涌现。  
**是**：基于规则与轻量在线学习的多智能体模拟。详见 [行为归因](docs/MODEL.md#9-三类行为驱动如何区分)。

---

## 3. 交互界面

![智能体档案](results/genesis-inspector.png)

- **世界观测台**：文明 / 资源 / 财富 / 社会四种图层；智能体光点、最近成交弧线、组织网络、伴侣线。
- **智能体档案**：寿命与年龄、健康、饱食、士气、财富、库存、技能、可遗传性格、最近决策、候选行动分数、行动价值 Q、关系与记忆。
- **决策来源条**：规则 / 学习 / 探索 / LLM 四类分数逐项展示；LLM 永远为 0，因为这些路径不调用模型。
- **实时统计**：人口与出生/死亡、日产出、基尼系数、顶层 10% / 底层 50% 财富占比、财富直方图、职业结构、自发组织、市场行情、货币量。
- **三类图表**：人口演化、产出与成交、食物/工具/矿石价格。
- **上帝模式**：降雨、温度、资源再生倍率、资源注入、旱季、丰饶、风暴、瘟疫、引入外部居民。
- **时间控制**：暂停 / 继续、1× / 2× / 4× / 8×（基准 2 tick/s）、种子输入、随机种子、重置世界。
- **实验导出**：完整 JSON，包含配置、逐周期统计、全部智能体档案、组织、市场历史、事件与模型归因说明。

社会网络图层：

![社会网络](results/genesis-social-network.png)

---

## 4. 技术栈与选择依据

| 选择 | 依据 |
|---|---|
| **原生 ES Modules + JavaScript** | 引擎同时被浏览器、Node 测试和实验脚本直接导入；没有构建产物与运行时依赖；每个数值过程都可读、可审计。 |
| **HTML + CSS + Canvas 2D** | 单屏观测台不需要虚拟 DOM；Canvas 适合 1,904 格地形 + 200 个智能体光点 + 连线；10–12 fps 重绘成本低。 |
| **Node.js 内置 `http` 服务器** | 约 100 行完成静态服务、健康检查、路径穿越防护；`npm start` 即用。 |
| **可复现 PRNG（Mulberry32）** | 单一种子贯穿地形、性格、动作选择、天气与撮合平局；同一 seed + 同一干预序列严格同轨迹。 |
| **零第三方库** | 避免 `npm install`、网络、版本漂移和构建链；离线环境同样可运行。 |
| **自定义 Canvas 图表** | 无需 Chart.js；图表数据与指标同源，减少依赖和渲染不确定性。 |

**取舍**：原生 DOM 代码比 React 多一些手工更新逻辑；但对单页仪表盘可控，且避免引入构建工具。开放环境若要做复杂多页应用，Vite + React 会更容易维护。

---

## 5. 架构

```text
server.js  (静态服务 / health)
│
├── public/index.html, styles.css, app.js, renderers.js
│         │  import
│         ▼
└── src/simulation.js  ── 单步编排、出生/死亡、干预、实验导出
       ├── world.js         地形、季节、气候、资源再生、局部搜索、移动
       ├── agent.js         个体状态、需求、技能、继承、财富、快照
       ├── actions.js       行动注册表：评分、Gumbel 探索、执行、RW 学习
       ├── market.js        限价订单、双向撮合、参考价更新、成交记录
       ├── organization.js  由关系阈值触发的组织、公共金、互助
       ├── metrics.js       Gini、财富直方图、职业结构、分工指数
       ├── rng.js           Mulberry32 / Box–Muller / Gumbel
       ├── names.js         随机姓名与组织名
       └── config.js        全部可调参数、配方、商品与职业颜色
```

### 单周期数据流

1. 世界：季节推进，按气候与丰饶度再生各格资源；随机气候事件或神谕冲击可能改变再生系数。
2. 亲属支持：儿童自动获得存活父母的食物转移。
3. 每个智能体：年龄 +1、消耗食物、健康/士气变化、工具磨损。
4. 行动注册表：枚举当前可行动作，计算分数，加 Gumbel 探索项，选最大值并执行。
5. 市场：所有活着的智能体根据库存目标生成限价买/卖单；撮合成交，更新参考价格与价格信念。
6. 组织：会员缴纳公共金，困难会员获得互助金，贡献最多者成为掌事。
7. 指标：计算人口、GDP、成交、Gini、财富分布、职业、资源与行为归因。
8. 视图：UI 每 ~240ms 拉取一次只读快照；地图和图表独立重绘。

更细的扩展方式见 [架构文档](docs/ARCHITECTURE.md)。

---

## 6. 核心模型（摘要）

完整公式、参数与理由见 [MODEL.md](docs/MODEL.md)。

### 6.1 环境

- 1 tick = 1 个周期；36 周期 = 1 季；144 周期 = 1 年。
- 每格有 elevation / moisture / terrain / 四种资源储量与自然上限。
- 气候生产力：

```text
rainFactor = 0.28 + 1.25r − 0.18r²
tempFactor = exp(−(θ − 0.55)² / 0.085)
κ = clamp(rainFactor × tempFactor × shock × abundance, 0.05, 3.2)
```

- 食物再生还乘以季节因子；水域、平原、森林、丘陵、荒原具有不同资源上限和采集系数。

### 6.2 智能体决策

每个智能体对可用行动 `a` 计算：

```text
S(a) = N(a) + M(a) + P(a) + λ · Q(a) + ε(a)
ε(a) ~ Gumbel(0, β) · 0.78
```

- `N`：需求/生存压力（饥饿、健康、繁殖窗口）。
- `M`：按当前价格估计的物质产出或制作利润。
- `P`：性格与技能比较优势（勤勉、利他、风险偏好、稀有技能边）。
- `Q`：该行动的经验价值。
- `ε`：受风险偏好与好奇心缩放的探索噪声。

选择 `argmax S(a)`。这不是脚本分支：动作是否可用、产出多少、卖得掉多少都由实际状态决定。

### 6.3 学习

采用 Rescorla–Wagner 误差修正：

```text
Q_{t+1}(a) = Q_t(a) + α · (R_t − Q_t(a))
α = 0.075 + 0.035 · curiosity
R_t = clamp(0.2 + netValue/5.2 + …, 0, 1)
```

技能在劳动中使用增长；价格信念对实际成交价做指数移动平均。没有神经网络，也没有离线训练数据，所有“学习”都由运行时结果驱动。

### 6.4 市场

- 智能体根据库存目标生成限价订单：
  - 买方限价 ≈ 价格信念 × (1 + 紧迫度 × 0.62) × 噪声；
  - 卖方限价 ≈ 价格信念 × (0.94 + 紧迫度 × 0.12 − 库存压力) × 噪声。
- 买单按限价降序、卖单按限价升序。双方限价交叉才成交，成交价取双方限价中点。
- 参考价更新为成交量加权价与旧价的 EMA；无成交时按订单簿单边/双边失衡缓慢修正。
- 没有任何“官定价格”。初始的 2.0 / 1.35 / 1.8 / 3.2 / 9 / 6 仅是智能体初始价格信念与市场先验。

### 6.5 组织与不平等

- 两名无组织成年人反复互动、互相亲近度 ≥ 0.52 后，可自发形成组织。
- 章程由成员性格平均决定（互助 / 进取 / 共居）。成员每天缴纳少量公共金；困难成员获得互助金。
- 初始所有人都没有组织；组织数、成员、公共金不是目标值，只由关系历史产生。
- 财富 = 现金 + 库存 × 当前市价 + 工具残值；Gini 用标准公式实时计算。

### 6.6 繁殖与继承

- 需达到成熟年龄、健康、饱食、食物与现金门槛、冷却结束，并有互相亲近的异性对象。
- 子代性格取父母均值并加突变；技能从低水平开始；初始文化记忆由实际出生事件建立。
- 死亡时现金与库存优先给伴侣，其次子女，再次组织公共金；否则退出经济。

---
## 7. 真实涌现结果

完整基准、逐周期轨迹和干预实验见 [results/benchmark.md](results/benchmark.md)。

### 三随机种子 × 500 周期

| 种子 | 人口 | 出生/死亡 | 基尼 | 组织 | 分工指数 | 累计成交 |
|---|---:|---:|---:|---:|---:|---:|
| `genesis-04` | 186 | 286 / 200 | **0.460** | 20 | 0.643 | 18,506 |
| `river-07` | 180 | 267 / 187 | **0.302** | 17 | 0.886 | 18,213 |
| `aurora-09` | 223 | 363 / 240 | **0.443** | 18 | 0.578 | 22,779 |

主种子 `genesis-04`：

- 初始 Gini **0.077** → 第 500 周期 **0.460**，顶层 10% 持有 **25.3%** 财富，底层 50% 持有 **13.5%**。
- 初次出生发生在**第 1 周期**；首个组织在**第 19 周期**形成；第 219 周期出现首次死亡。
- 成熟期观测到角色峰值：工匠 10 人（第 114 周期）、采掘者 21 人（第 234 周期）、兼业者 24 人（第 144 周期）。角色会随价格和需求变化，不是固定阶级。
- 行为归因：规则 **46.2%** / 学习 **25.8%** / 探索 **27.9%** / LLM **0%**。
- 日交易量在 0–74 笔之间波动，15,000+ 笔成交完全由订单交叉产生。

![资源图层](results/genesis-resources.png)

### 1000 周期稳定性

同一 `genesis-04` 继续运行：

| 周期 | 人口 | Gini | 组织 | 累计成交 |
|---:|---:|---:|---:|---:|
| 600 | 241 | 0.483 | 23 | — |
| 800 | 265 | 0.471 | 32 | — |
| 1000 | 172 | 0.430 | 17 | 38,416 |

没有脚本注入的“平衡器”。人口峰值 270、回落 172，是出生、衰老、死亡、食物与财富循环的结果；系统在 1000 周期没有崩溃或灭绝。

### 干预实测

- **旱季**（第 220 周期，持续 45）：生态生产力降到 **0.329**；食物价格变化 −18.42%，同期无旱季对照 −33.05%；人口变化 −4。
- **瘟疫**（第 180 周期）：感染 65 人，当场死亡 10 人；1 周期后人口 218→208。
- **移民**（第 160 周期引入 20 人）：立即 +20 人，15 周期后基尼变化 −0.0208。

这些是真实运行结果，不是手写指标。不同 seed 的人口与 Gini 明显不同，也说明系统没有被“调成”某个目标值。

---

## 8. 三类行为驱动如何区分

| 驱动 | 在 Genesis 中是什么 | 可审计位置 |
|---|---|---|
| **规则驱动** | 代谢、健康、局部资源搜索、水域不可通行、配方、订单撮合、繁殖门槛、继承、组织契约 | `agent.js` / `actions.js` 的可用性与执行分支 |
| **机器学习 / 在线学习驱动** | RW 行动价值、技能干中学、价格信念 EMA、探索-利用权衡 | `actions.js` 的 `learn()`、`agent.js` 的 `trainSkill()` / `updatePriceBelief()` |
| **大语言模型驱动** | **没有**。核心引擎零网络调用；`llmDriven` 导出为空数组，UI 恒显示 `LLM 0%` | `exportExperiment().modelNotes.llmDriven` |

这里的“学习”是透明的在线统计学习，不是神经网络或 LLM 语义推理。若未来要加 LLM，只能作为**叙事/观察适配器**或明确标注的外部决策源；不可把 LLM 结果伪装成规则涌现。详见 [MODEL.md 的行为归因章节](docs/MODEL.md#9-三类行为驱动如何区分)。

---

## 9. 测试

```text
npm test
✔ 19 tests, 19 pass, 0 fail
duration ≈ 3.06s

npm run smoke
[smoke] boot: canvas and chart mounted, zero runtime errors
[smoke] realtime loop advanced to cycle 4
[smoke] map layer switch works
[smoke] speed switch works
[smoke] pause freezes the world
[smoke] manual advance -> cycle 45, population 142
[smoke] inspector opened for 陶禾 with decision provenance
[smoke] god-mode resource injection and immigration update the live state
[smoke] experiment export serialises 145 agents / 46 metric rows
[smoke] real browser download verified: genesis-04-day-45.json (1277 KB)
[smoke] deterministic reset works
[smoke] screenshot saved to results/ui-smoke.png
[smoke] PASS — no page errors, all interactions verified
```

覆盖点：

- PRNG 确定性与不同种子发散；
- 订单簿交叉 / 不交叉 / 价格优先 / 数量守恒 / 稀缺供给的边际价格；
- Gini、分位数、财富直方图、熵；
- 100 个初始智能体全部在陆地上、资源/库存/现金非负；
- 160 周期内出现出生、自发组织、交易、价格变化与 Gini 分层；
- 内部转账守恒货币（市场、组织、出生转移）；
- 同 seed + 同干预序列完全复现；
- 上帝模式人口/资源/气候/瘟疫后指标即时更新；
- 导出 JSON 可解析、包含全部智能体与组织；
- 真实浏览器中的暂停、加速、图层、档案、注入、移民、重置与导出。

完整测试报告与限制见 [TEST_REPORT.md](docs/TEST_REPORT.md)。

---

## 10. 项目结构

```text
.
├── server.js                 静态服务器 + /health
├── public/
│   ├── index.html            单屏观测台
│   ├── styles.css            深色文明观测视觉
│   ├── app.js                UI 控制器 / 时间循环 / 上帝模式 / 导出
│   ├── renderers.js          Canvas 地图与迷你图表
│   └── favicon.svg
├── src/
│   ├── config.js             参数、商品、配方、职业、配色
│   ├── rng.js                可复现 PRNG
│   ├── world.js              地形、气候、资源、局部搜索
│   ├── agent.js              个体、需求、技能、财富、继承字段
│   ├── actions.js            行动注册表、评分、学习、执行
│   ├── market.js             限价订单、撮合、价格发现
│   ├── organization.js       自发组织与互助
│   ├── metrics.js            统计与 Gini
│   ├── names.js              姓名生成
│   └── simulation.js         单步编排、出生死亡、干预、导出
├── tests/                    node:test 单元与集成测试
├── scripts/
│   ├── experiment.js         多 seed / 500 周期 / 干预 / 复现性基准
│   └── ui-smoke.js           Chrome DevTools Protocol UI 冒烟测试
├── docs/
│   ├── MODEL.md              数学模型与行为推导
│   ├── ARCHITECTURE.md       模块、数据流、扩展点
│   └── TEST_REPORT.md        真实测试报告
└── results/
    ├── benchmark.md/json     真实基准
    ├── genesis-experiment-genesis-04-500.json  完整导出（约 5.5 MB）
    └── *.png                 界面证据
```

---

## 11. 扩展新行为

行动注册表让“增加行为”不需要改模拟主循环。示例（自定义“照顾病人”）：

```js
const careForSick = {
  id: 'care',
  label: '照护病人',
  available: (agent, ctx) => ctx.agents.some(
    (other) => other.id !== agent.id && other.health < 35,
  ),
  score: (agent) => ({
    value: agent.traits.altruism * 1.2 + agent.q.care * 0.6,
    components: { need: 0.2, material: -0.1, trait: agent.traits.altruism, learning: 0.3, exploration: 0 },
    reason: '附近有人在生病',
  }),
  execute: (agent, ctx) => {
    // 修改目标健康、affinity、记忆，并返回真实 reward
    return { reward: 0.4, text: '照护了一位病人。' };
  },
};

const sim = new Simulation({ seed: 'x', extraActions: [careForSick] });
```

注意：新增行动必须返回**真实发生的状态变化**对应的 `reward`；不要返回固定“成功”值。UI 的第 4 项 `LLM` 永远为 0，除非另行接入并明确标注外部模型。

其余扩展点（新商品、新世界规则、LLM 叙事适配器、导出格式）见 [ARCHITECTURE.md](docs/ARCHITECTURE.md)。

---

## 12. 已知限制

- 时间是压缩的：1 周期为一次行动，不等同真实年/日；年龄与寿命都以周期显示。
- 智能体是局部搜索，不做完整路径规划；水域不可进入，但寻路会在复杂湖岸出现绕行。
- 市场是全球单一撮合簿，没有运输成本、信用、期货、企业与国家；组织是小型互保契约。
- 职业标签是最近 36 个周期内按产值主导的行为模式，不是不可变的“职业阶级”；它会随价格与需求变化。
- “学习”是可解释的 RW/EMA，不是深度强化学习或 LLM 语义推理。
- 模拟是确定性的，但浮点运算与浏览器/Node 版本可能在极小的尾数上不同；基准使用相同运行环境复核。
- 资源注入可以把格子暂时推高到自然上限之上；这是上帝模式，而不是自然再生。
- 系统不追求让每个 seed 都出现高分工或高 Gini；结果依赖种子、规则和干预。`genesis-04` 的基准不是一个被优化的目标。

---

## 13. 结果文件

- [benchmark.md](results/benchmark.md) · 三 seed 轨迹、组织、干预与复现性
- [benchmark.json](results/benchmark.json) · 机器可读基准
- [genesis-experiment-genesis-04-500.json](results/genesis-experiment-genesis-04-500.json) · 完整实验导出（包含 500 周期逐周期指标、智能体记忆、行动价值、市场历史）
- [genesis-overview.png](results/genesis-overview.png) · 主界面
- [genesis-inspector.png](results/genesis-inspector.png) · 智能体决策审计
- [genesis-social-network.png](results/genesis-social-network.png) · 组织网络
- [genesis-model.png](results/genesis-model.png) · 三类驱动说明
- [ui-smoke.png](results/ui-smoke.png) · 自动浏览器测试截图

---

*Genesis 1.0 · deterministic by seed, emergent by rules.*
