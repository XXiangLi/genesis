# Genesis 测试与运行报告

> 测试日期：2026-12-07  
> 环境：macOS 27.2.1（Build 26B131）· Node v24.13.1 · Google Chrome 158.0.8127.108  
> 所有数据由 `npm test`、`npm run smoke`、`npm run experiment` 在当前代码上实际运行产生。

---

## 1. 结果总览

| 项目 | 结果 |
|---|---|
| 单元 / 集成测试 | **19 / 19 通过，0 失败**，约 **3.06 s** |
| 真实浏览器冒烟测试 | **PASS**：启动、时间循环、暂停、图层、档案、注入、移民、导出、重置全部通过，页面错误 0 |
| 多 seed 基准 | 3 seeds × 500 周期，全部完成，无运行错误 |
| 1000 周期稳定性 | 完成，人口峰值 270，末态 172，无异常 |
| 确定性 | 同 seed + 同干预序列 120 周期，summary、population、Gini、末次事件一致 |
| LLM 调用 | **0**：核心引擎无网络客户端，导出 `llmDriven` 为空数组 |
| 服务健康 | `GET /health` → `{"ok":true,"service":"genesis"}` |

证据文件：

- [test-output.txt](../results/test-output.txt)
- [ui-smoke-output.txt](../results/ui-smoke-output.txt)
- [benchmark.md](../results/benchmark.md) / [benchmark.json](../results/benchmark.json)
- [ui-smoke.png](../results/ui-smoke.png)

---

## 2. 自动测试

### 2.1 命令与原始输出

```bash
npm test
```

```text
ℹ tests 19
ℹ suites 0
ℹ pass 19
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ duration_ms 3063.481583
```

### 2.2 覆盖矩阵

| 测试 | 断言 | 覆盖需求 |
|---|---|---|
| RNG deterministic | 同 seed 序列相同，不同 seed 不同，范围合法 | 随机种子 / 复现 |
| hashSeed stable | 哈希稳定、整数、非负 | 随机种子 |
| RNG helpers | int / normal / weighted 可复现且在界内 | 引擎稳定性 |
| order book midpoint | 交叉订单成交价为限价中点 | 价格发现 |
| order book no cross | 不交叉不成交 | 市场规则 |
| price priority / conservation | 价格优先、数量守恒、未成交数量正确 | 市场规则 |
| scarce supply | 稀缺卖方限价更高时，边际成交价更高 | 供需决定价格 |
| Gini equality | 完全均等 Gini = 0 | 财富指标 |
| Gini concentration | 极端集中 > 0.75 | 财富指标 |
| quantile / histogram / entropy | 分位、直方图分桶、熵正确 | 统计指标 |
| initial world | 100 个智能体，全在陆地，有独立状态 | 初始世界 |
| 160-cycle emergence | 出生、组织、交易、价格变化、Gini、职业 ≥ 2 类 | 自发涌现 |
| money conservation | 市场/组织/出生转账前后货币差 < 1e-6 | 经济守恒 |
| no water occupancy | 160 周期后所有活人不在水格 | 空间规则 |
| determinism | 同 seed + 气候/资源干预运行 120 周期一致 | 可复现实验 |
| learning | 正奖励推高行动 Q 值 | 学习机制 |
| god interventions | 人口/资源/气候/瘟疫即时更新 | 上帝模式 |
| export | 格式、全部智能体、历史、市场、组织、LLM 空数组 | 导出 |
| browser smoke | 真实 DOM/Canvas/交互 | UI / 端到端 |

### 2.3 测试中的关键实测数值

160 周期 `genesis-04`：

- 初始货币总量：**2,158.588626**
- 结束货币总量（现金 + 未四舍五入组织公共金）：**2,158.588626**（差 < 1e-6）
- 人口增长、出生数、组织数、成交数均 > 0
- 水域中的智能体：**0**
- 负货币/负库存：**0**
- `lastStepError`: `null`

这说明：订单撮合、组织公共金、出生资金转移没有凭空创造或销毁货币；食物减少来自代谢/妊娠，不是货币漏洞。

---

## 3. 浏览器冒烟测试

### 3.1 命令

```bash
npm run smoke
```

脚本会自行启动一个临时端口服务器、headless Chrome、CDP 连接和真实页面交互，随后自动关闭。需要本机 Chrome；`CHROME_PATH` 可指定其它 Chromium。

### 3.2 实际输出

```text
[smoke] server ready at http://127.0.0.1:4451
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
[smoke] screenshot saved to .../results/ui-smoke.png
[smoke] PASS — no page errors, all interactions verified
```

验证点：

- Canvas 与图表实际获得非零布局尺寸；
- `window.__GENESIS_ERRORS__` 与 Runtime/console error 均为空；
- 实际时间循环在运行 5 周期；
- 点击 `资源` 图层后 active class 正确；
- 点击暂停后 600ms 内周期不前进；
- 暂停下通过 `GENESIS.step(40)` 推进，面板统计同步；
- 点击/选择真实智能体后抽屉打开，包含“决策来源”“LLM 0%”；
- `GENESIS.grant` 让世界食物存量增加 > 250；
- `GENESIS.spawn(3)` 让指标人口即时 +3；
- 完整 JSON 导出可序列化 145 个智能体、46 行指标、LLM 贡献 0；点击导出后由真实浏览器下载 1,277 KB 的 `genesis-04-day-45.json` 并重新解析验证；
- `GENESIS.reset('ui-smoke-seed')` 回到 day 0 / population 100；
- 最终截图已保存。

浏览器截图：[ui-smoke.png](../results/ui-smoke.png)。

---

## 4. 多 seed 基准

`npm run experiment`（3 seeds × 500 周期）：

| 种子 | 人口 | 出生/死亡 | 峰值 | 基尼 | 组织 | 分工指数 | 累计成交 | 总交易额 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `genesis-04` | 186 | 286 / 200 | 230 | **0.460** | 20 | 0.643 | 18,506 | 8,312.53 |
| `river-07` | 180 | 267 / 187 | 204 | **0.302** | 17 | 0.886 | 18,213 | 8,248.83 |
| `aurora-09` | 223 | 363 / 240 | 262 | **0.443** | 18 | 0.578 | 22,779 | 10,403.76 |

主 seed 关键轨迹：

| 周期 | 人口 | 出生 | 死亡 | 基尼 | 当日成交 | 组织 | 食物价 | 工具价 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 0 | 100 | 0 | 0 | 0.077 | 0 | 0 | 2.00 | 9.00 |
| 25 | 127 | 0 | 0 | 0.342 | 53 | 1 | 1.99 | 11.45 |
| 100 | 179 | 1 | 0 | 0.473 | 40 | 10 | 1.20 | 11.05 |
| 200 | 223 | 0 | 0 | 0.513 | 22 | 27 | 0.81 | 4.22 |
| 300 | 208 | 0 | 0 | 0.502 | 43 | 27 | 0.66 | 6.13 |
| 400 | 166 | 1 | 0 | 0.371 | 31 | 24 | 0.86 | 6.49 |
| 500 | 186 | 1 | 0 | 0.460 | 45 | 20 | 0.85 | 7.44 |

注释：

- 以上“出生/死亡”是当日事件，累计出生/死亡见第一张表。
- 第一张表的出生/死亡为 **500 周期累计**。
- 主 seed 初次出生：周期 **1**；首个组织：周期 **19**；首次死亡：周期 **219**。
- 成熟期（第 100 周期后）职业峰值：工匠 **10**（第 114 周期）、采掘者 **21**（第 234 周期）、兼业者 **24**（第 144 周期）、伐木者 **6**（第 168 周期）。
- 末期职业：采集者 134、幼年 22、兼业者 14、采掘者 9、游民 5、工匠 2。角色是最近行为的统计结果，会变化，不是固定阶级。
- 财富：均值 41.36、中位 36.05、顶层 10% 占 **25.3%**、底层 50% 占 **13.5%**。
- 行为归因：规则 **46.2%** / 学习 **25.8%** / 探索 **27.9%** / LLM **0%**。

完整逐周期与组织记录见 [benchmark.md](../results/benchmark.md)。

---

## 5. 1000 周期稳定性

同一 `genesis-04` 连续运行 1000 周期：

| 周期 | 人口 | Gini | 组织 | 累计出生/死亡 | 累计成交 |
|---:|---:|---:|---:|---:|---:|
| 600 | 241 | 0.483 | 23 | 383 / 242 | — |
| 800 | 265 | 0.471 | 32 | 508 / 343 | — |
| 1000 | 172 | 0.430 | 17 | 590 / 518 | 38,416 |

- 人口峰值：**270**；末态人口 **172**。
- `lastStepError = null`。
- 末态分工指数 **0.707**，价格：食物 1.419、木材 0.815、石料 1.208、矿石 3.254、工具 10.10、饰物 0.603。
- 末态职业：采集者 143、游民 10、兼业者 9、幼年 6、工匠 2、采掘者 1、伐木者 1。

人口在 600→1000 之间从 241 回落到 172，同时 Gini 从 0.483 回落到 0.430。没有“稳定器”代码直接改写这些数字；它们是出生/衰老/死亡、劳动、价格和财富转移的联合结果。

---

## 6. 上帝模式干预实测

对照与干预使用相同种子 `genesis-04`。

### 6.1 旱季

- 第 220 周期触发，持续 45 周期。
- 结束时气候生产力：**0.3285**（常态约 1.03）。
- 食物价格变化 **−18.42%**；同期无旱季对照 **−33.05%**。
  - 干旱使食物价格跌幅**更小**（相对更抗跌），但世界仍受整体价格下行趋势影响。两者叠加，不是单一因果。
- 人口变化 **−4**。

### 6.2 疫病

- 第 180 周期触发。
- 感染 **65** 人；当场死亡 **10** 人。
- 人口 **218 → 208**（1 周期后）→ **211**（20 周期后）。
- 基尼变化 **−0.0022**。

### 6.3 移民

- 第 160 周期引入 **20** 人。
- 立即 +20；15 周期后人口 **240**。
- 15 周期后基尼变化 **−0.0208**。

### 6.4 资源注入

- 世界资源可超过自然上限，超过后自然再生暂停，直到被采集回落到上限以下。
- UI 冒烟测试中 `+300` 食物注入使全球食物存量增加 >250。
- 注：全球资源注入与食物价格之间不是单变量因果；智能体是否采集、是否入市、需求变化会共同决定价格。测试因此只断言库存与参数变化，不虚构价格因果。

---

## 7. 确定性

`determinismCheck()`：

- 两个 `new Simulation({seed:'determinism-check'})` 均运行 80 周期；
- 同时执行 `setClimate({rainfall:0.9, temperature:0.5})`；
- 注入 300 石料；
- 再运行 40 周期。

结果：

```text
equalSummary: true
equalPopulation: true
equalGini: true
equalLastEvent: true
day: 120
```

说明：种子、干预顺序与参数一致时，运行轨迹一致。

---

## 8. 未覆盖 / 限制

- 未在 Safari / Firefox 上执行浏览器冒烟；UI 使用标准 Canvas 2D / ES Modules，理论上兼容，但未验证。
- 未进行数百个 seed 的统计显著性分析；3 个 seed 用于展示不确定性，不是分布估计。
- 未测试超长时间（>10,000 周期）的内存与 UI 性能；`historyLimit=6000`、`maxPopulation=520` 是配置级保护。
- 市场是全球单一订单簿；没有运输、信用、企业、税收与货币发行。
- 职业是近 36 周期行为模式，末态少数职业不代表整段历史的唯一结构。
- 1000 周期末态价格与 Gini 是 seed 特定结果，不应作为“目标值”。
- 浏览器冒烟依赖本机 Chrome；无 Chrome 时脚本返回退出码 2，不会伪报通过。
- UI 使用固定的 1440×900 截图作为证据；响应式布局在更窄宽度下做了 CSS 适配，但未进行逐断点截图回归。

---

## 9. 复现

```bash
cd /Users/xxlii/Documents/deepseek-harness/default-workspace
npm test
npm run smoke
npm run experiment
npm start
```

复现实验时请保持 Node / Chrome 版本接近本报告，以获得逐位接近的结果；规则结果对 seed 的依赖是预期行为。
