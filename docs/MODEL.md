# Genesis 数学模型与运行逻辑

本文描述实际实现，而不是概念性提案。所有公式与名称均对应 `src/` 中的源码；默认参数位于 `src/config.js`。最后给出实测结果与边界。

---

## 1. 时间、空间与世界状态

### 1.1 时间

- 1 tick = 1 **周期（cycle）**；每个活着且非婴儿的智能体每周期执行一个行动。
- 36 周期 = 1 季；144 周期 = 1 年。
- 时间步是离散的。模拟不使用连续物理。

周期 `d` 的季节：

```text
season = floor((d mod 144) / 36)      season ∈ {0,1,2,3}
foodSeasonFactor = [1.02, 1.16, 0.96, 0.68][season]
```

### 1.2 地形

世界为 `56 × 34` 格（可通过 config 调整），由多尺度值噪声生成：

```text
elevation = 0.55·N17(x,y) + 0.30·N8(x,y) + 0.15·N3.7(x,y) + coastalEdge + wave
moisture  = 0.70·N21(x,y) + 0.30·N6.5(x,y)
```

按 elevation 分位数确定水域；陆地按 moisture 分位数分为荒原 / 平原 / 森林，并按 elevation 上分位分为丘陵。每格有五种地形之一，以及四种资源与自然上限：

| 地形 | 食物上限 | 木材上限 | 石料上限 | 矿石上限 |
|---|---:|---:|---:|---:|
| 水域 | 26 | 0 | 0 | 0 |
| 平原 | 14 | 1.4 | 0.3 | 0 |
| 森林 | 10 | 18 | 0.7 | 0.15 |
| 丘陵 | 4 | 2.4 | 15 | 2.8 |
| 荒原 | 1.8 | 0.15 | 2.2 | 0.9 |

每格另有采集系数、肥力扰动和视觉 variant。自然上限决定正常再生；上帝模式注入可暂时超过上限。

### 1.3 气候与再生

气候状态为降雨 `r ∈ [0,1.5]`、温度 `θ ∈ [0,1]`、丰饶倍率 `A`、冲击乘子 `σ`。

```text
rainFactor  = 0.28 + 1.25r − 0.18r²
tempFactor  = exp(−(θ − 0.55)² / 0.085)
κ           = clamp(rainFactor · tempFactor · σ · A, 0.05, 3.2)
```

自然冲击：

- 旱季：`σ = 0.32`，通常 18–30 周期；
- 丰饶季：`σ = 1.62`，12–22 周期；
- 枯萎病：`σ = 0.52`；
- 风暴季：`σ = 0.72`。

每周期（若库存低于自然上限）：

```text
F_t+1 = min(Fmax, F_t + Fmax · 0.0078 · foodSeasonFactor · κ)
W_t+1 = min(Wmax, W_t + Wmax · 0.0036 · κ)
S_t+1 = min(Smax, S_t + Smax · 0.0009 · A)
O_t+1 = min(Omax, O_t + Omax · 0.00032 · A)
```

### 1.4 局部资源搜索与移动

智能体只能访问曼哈顿/切比雪夫半径 6 格内的资源。对候选格：

```text
score(cell, resource) = (stock_resource / cap_resource) · (1 − 0.42 · distance/7)
                       + 0.12 · terrainYield_resource
```

它选择最高分格子，每周期最多移动 2 格；水域不可通行。若目标在水域（捕鱼），智能体停在岸边并隔一格采集。资源实际采集量受库存、承载上限、季节、气候和工具限制。

---

## 2. 智能体状态与生命过程

每个智能体 `i` 持有：

```text
id, name, sex, age, lifespan, generation
traits = {industriousness, riskTolerance, sociability, altruism,
          competitiveness, patience, curiosity}
skills = {foraging, forestry, mining, crafting, trading, combat}
health ∈ [0,100], satiety ∈ [0,100], morale ∈ [0,100]
money, inventory = {food, wood, stone, ore, tools, trinkets}
priceBelief[good], q[action], actionCounts
relationships = Map<id, {affinity, trust, interactions, kin, lastDay}>
memories[36], lastDecision, childrenIds, parents, partnerId, organizationId
```

### 2.1 每日代谢

每周期：

```text
age += 1
satiety ← max(0, satiety − 9)
need = child ? 0.28 : 0.55
```

若库存食物 `F > 0`：

```text
eaten = min(F, need × (satiety < 30 ? 1.7 : 1.0))
F ← F − eaten
satiety ← min(100, satiety + (eaten/need) · 44)
```

健康：

```text
satiety = 0        → health −= 2.8
0 < satiety < 22   → health −= 1.0
satiety > 55       → health += 0.18
```

健康、饱食、士气低会降低有效技能。工具是资本：装备后耐久 46 周期，磨损失效后自动从库存装备下一件。

### 2.2 有效技能

```text
skill_eff = (base + toolBonus) · (0.62 + 0.38·health/100) · (0.84 + 0.16·satiety/100)
toolBonus = 0.24（装备工具且技能为采集/伐木/采掘/工艺时）
```

采集：

```text
qty = baseAction · terrainYield · (0.52 + 1.02·skill_eff)
      · seasonalClimate · Uniform(0.83, 1.17)
```

### 2.3 死亡

- `age ≥ lifespan` 立即死亡。
- 76% 寿命后进入 Gompertz 型风险：

```text
p_death = 0.0075 · ((age − 0.76·lifespan)/(0.24·lifespan))^5.2
```

- `health ≤ 0` 死亡；年老、饥饿/衰竭、冲突、疫病分别记录。
- 遗产：伴侣优先，其次所有活着的子女，再次组织公共金；否则退出经济。货币在转移中守恒，食物会因代谢和妊娠消耗而减少。

### 2.4 繁殖与遗传

一次成功繁殖要求：

```text
两个活着的异性成年体
age ≥ 18, health ≥ 52, satiety ≥ 38
inventory.food ≥ 1.5, money ≥ 2.8
reproductionCooldown = 0
affinity ≥ 0.16 或已是伴侣
population < 520
```

双方各支付 0.9 食物与 2.2 货币（合计 4.4 货币，完整转给子代；1.8 食物中的部分被妊娠消耗），冷却 16 周期。子代：

```text
trait_child = clamp((trait_A + trait_B)/2 + Normal(0, 0.045), 0.02, 0.98)
skill_child = clamp(inherited×0.26 + U(0.02,0.16) + curiosity×0.08, 0.04, 0.62)
lifespan_child = clamp((lifeA+lifeB)/2 + Normal(0,24), 280, 475)
```

儿童不能从事生产，但会自动获得存活父母的食物转移。儿童在 18 周期后成为成人。

---

## 3. 行动集合与决策

### 3.1 可用行动

| 行动 | 主要条件 | 主要产出 |
|---|---|---|
| `forage` | 非儿童 | 食物 |
| `woodcut` | 非儿童 | 木材 |
| `mine` | 非儿童 | 石料 + 少量矿石 |
| `craft_tools` | 非儿童、有配方材料、工具库存 < 1.2 | 工具 |
| `craft_trinket` | 非儿童、有配方材料、饰物库存 < 1.2 | 饰物 |
| `socialize` | 7 格内有他人 | 亲近度、技能转移、伴侣/组织形成 |
| `help` | 利他 > 0.34、有食物、附近有人挨饿 | 食物转移、信任 |
| `rest` | 总是可用 | 健康、士气 |
| `raid` | 食物压力高、附近有可掠夺者 | 资源、伤害、关系恶化 |
| `reproduce` | 找到符合条件伴侣 | 子代 |
| `play` | 儿童 | 士气、技能练习 |
| `wander` | 总是可用 | 移动 |

行动注册表允许通过 `extraActions` 注入新行动。

### 3.2 通用评分

每个行动 `a` 得到一个可解释分解：

```text
S(a) = N(a) + M(a) + P(a) + λ_Q·Q(a) + ε(a)
```

- `N`：需求/生存压力。
- `M`：按当前市场价格估计的物质收益或制作利润。
- `P`：性格、技能比较优势、职业惯性（由技能边驱动）。
- `Q`：从历史真实奖励中学到的行动价值。
- `ε`：探索项。

实际选择：

```text
temperature = 0.28 + 0.15·riskTolerance + 0.10·curiosity
ε(a) = Gumbel(0,1) · temperature · 0.78
a* = argmax_a [N(a)+M(a)+P(a)+λ_Q·Q(a)+ε(a)]
```

`Gumbel` 噪声使选择近似 softmax 抽样，但保持可重复（由种子决定）。风险偏好和好奇心更高的人探索更强。

### 3.3 采集与制作的具体效用

食物压力包含“市场替代”：

```text
marketAccess = 0.38 · clamp(money / (1.6 · foodPrice), 0, 2.2)
effectiveFood = inventory.food + marketAccess
f = 0.55 · clamp((4 − effectiveFood)/4, 0, 1)
    + 0.90 · clamp((55 − satiety)/55, 0, 1)
```

采集食物：

```text
N = 0.25 + 2.15·f
M = expectedQty·price_food/6.5
P = 0.42·industriousness + 0.16·curiosity + 0.85·skillEdge(foraging)
```

`skillEdge(s) = skill_s − mean(all skills)`，所以技能比较优势会自然推动分工。伐木、采掘使用对应的价格、技能和地形。

制作工具/饰物：

```text
expectedProfit = expectedOutput·price_good − Σ(inputQty·price_input)
N = 0.22 + ownUse + max(0, expectedProfit)/7
M = clamp(expectedProfit/8, −0.5, 1.2)
P = 0.34·curiosity + 0.38·patience + 0.18·industriousness
    + 0.95·skillEdge(crafting) + 0.3·(crafting − 0.45)
```

如果没有足够材料，制作行动根本不可用；因此“工匠”不是强制角色。

### 3.4 生存覆盖（安全规则）

在极端饥饿时，探索和犹豫被压过：

```text
if (food < 0.55 and satiety < 42) or satiety ≤ 16:
    只考虑 forage（若本地可执行）
```

这是一条明确的生存规则，不是剧情脚本。

### 3.5 学习与记忆

#### Rescorla–Wagner 行动价值

```text
Q_{t+1}(a) = Q_t(a) + α · (R_t − Q_t(a))
α = 0.075 + 0.035·curiosity
Q ∈ [0,1]
```

奖励来自实际结果：

- 采集：`0.20 + netProducedValue/5.2 + foodBonus`；
- 制作：`0.18 + producedValue/6.5`；
- 社交：`0.22 + Δaffinity·4.5`；
- 助人：`0.30 + altruism·0.35`；
- 休息：`0.18 + recovery/4`；
- 劫掠：成功 `0.28 + loot/12`，失败 `0.03`；
- 生育：`0.86`，但不满足条件时失败。

`Q` 不是预设偏好；同一个行动对富人和穷人的实际奖励不同，导致不同轨迹。

#### 干中学

采集使用技能时：

```text
skill ← clamp(skill + 0.0022 + 0.0012·industriousness, 0.02, 1.15)
```

制作增长更快，战斗/社交也有各自增速。技能越高，产出越高，Q 与实际收益的反馈越强。

#### 价格信念

```text
belief_g ← belief_g·(1−w) + observedPrice_g·w
w = 0.12–0.18（个人成交）
w = 0.018（公共参考价）
```

记忆为 36 条环形摘要，只保存对决策有意义的近期事件；社会关系单独持久保存。

---

## 4. 市场：订单、撮合与价格

### 4.1 库存目标

```text
target_food = 4.0 + min(2, children×0.4)
target_wood = 1.35
target_stone = 0.8
target_ore = 0.22
target_tools = (toolDurability > 8 ? 0 : 1)
target_trinkets = baseLuxury × cheapness
```

饰物目标随价格下降而上升（价格弹性）：

```text
baseLuxury = clamp(0.55·sociability + money/90 − 0.18, 0, 1.1)
cheapness = clamp((6/price)^0.55, 0.55, 3.2)
target_trinkets = clamp(baseLuxury × cheapness, 0, 2.4)
```

### 4.2 订单生成

对每种商品，所有活着的个体根据自己的目标与当前持仓生成一个买单或卖单（不强制交易）。买方：

```text
bid = priceBelief·(1 + urgency·0.62)·U(0.95,1.07)
spendCap = money · (food urgent ? 0.92 : 0.38)
qty = min(deficit, spendCap/bid, maxOrderQty)
```

卖方：

```text
ask = priceBelief·(0.94 + urgency·0.12 − min(0.3, excess·0.08))·U(0.94,1.05)
qty = min(surplus, maxOrderQty)
```

这就是**价格信念**的来源：上一次实际成交与公共参考价，而不是代码里的固定值。

### 4.3 撮合

对每种商品：

1. 买方按限价降序；卖方按限价升序。
2. 当 `bid ≥ ask` 时成交，成交数量为双方剩余量较小者。
3. 成交价：

```text
p_trade = (bid + ask)/2
```

4. 双方现金/库存转移；记录成交日、价格、数量、买卖方与位置。
5. 匹配继续直到下一对不再交叉。

这是双边拍卖的连续撮合；没有中心定价者。初始价格先验 **2.0 / 1.35 / 1.8 / 3.2 / 9 / 6** 只影响第一天的报价信念。

### 4.4 参考价更新

有成交时：

```text
VWAP = Σ(value)/Σ(qty)
p_{t+1} = clamp(p_t·(1−0.42) + VWAP·0.42, p_t·0.78, p_t·1.22)
```

无成交时，订单簿失衡是公开信号：

- 只有买方：`p ← p·(1 + min(0.06, 0.025 + demand·0.0015))`
- 只有卖方：`p ← p·(1 − min(0.06, 0.025 + supply·0.0015))`
- 双边但无交叉：以买一/卖一中点为目标的温和修正，并带 ±7% 截断。

这些更新改变的是**参考价**，实际成交价永远来自限价交叉。无成交时的调整反映真实供需不平衡（例如无人愿买时价格下行），而不是预设结果。

### 4.5 货币与库存约束

- 市场成交：买方 `money -= value`，卖方 `money += value`，守恒。
- 组织公共金：会员现金 → 组织 treasury；互助金反向，守恒。
- 生育：父母各转移 2.2 货币给子代，守恒。
- 死亡：现金/库存按继承规则转移；无继承人且无组织时退出经济。
- 库存物理上限 70；买方成交前检查剩余容量。
- 食物在消费/妊娠中减少，不属于货币。

---

## 5. 组织：从关系到契约

### 5.1 形成

- 初始所有人无组织。
- `socialize` 每周期增加双方 affinity，增量由性格相似度、双方社交性、随机扰动决定：

```text
Δaffinity = clamp(0.018 + 0.045·similarity + 0.02·mutuality + U(0,0.012), 0, 0.11)
```

- 双方无组织、非儿童、互相 affinity ≥ 0.52，并且随机门通过（0.62），可成立组织。

### 5.2 章程与角色

章程由双方性格决定：

```text
avgAltruism ≥ 0.56 且 ≥ avgCompetitiveness → 互助型
avgCompetitiveness ≥ 0.58 → 进取型
否则 → 共居型
```

成员每天按现金与利他缴纳公共金：

```text
share = clamp(money · 0.006 · (0.55 + altruism), 0, money·0.035)
```

困难成员（`satiety < 34` 或 `food < 0.45`，且 `money < 2.2`）可从公共金获得最多 2.2 的互助金。贡献最多、社交性高者成为“掌事”，其次“协理”。组织没有预设成员名单；每个加入都来自一次真实的邀请与接受。

---

## 6. 指标与不平等

### 6.1 财富

```text
wealth_i = money_i + Σ_g inventory_{i,g}·price_g + toolDurability_i/46·price_tools
```

### 6.2 Gini

对非负财富排序 `x_1 ≤ x_2 ≤ … ≤ x_n`：

```text
Gini = clamp( 2·Σ_i (i·x_i) / (n·Σ_i x_i) − (n+1)/n, 0, 1 )
```

同时计算：

- 顶层 10% 财富份额；
- 底层 50% 财富份额；
- 中位数、P90、最大值；
- 7 档财富直方图。

### 6.3 职业与分工

职业不是预设阶级。它是最近 36 周期内**实际产值主导的行为模式**：

- 取最近 16 条生产记录，按类别累计市场价值；
- 主导类别占总值 ≥ 40%，且对应的生产行动至少出现 2 次，才认定职业；
- 否则若最近有生产活动则标为“兼业者”，完全没有则为“游民”；
- 职业每 6 周期更新一次。

分工指数：

```text
specialization = 1 − H(occupations) / log(7)
```

其中 `H` 为职业计数的 Shannon 熵；有生产活动时才计算，否则为 0。这个指数低表示角色混合，高表示集中。

### 6.4 GDP、交易与行为归因

- `GDP`：当日采集产出与制作产出的市场价值之和（总产出，不是销售额）。
- 交易量/成交额：当日实际撮合成交。
- 行为归因：对当日所有做过决策的智能体，取其最近决策中各分量的绝对值并归一化：

```text
rule = |N| + |M| + |P|
learning = |λ_Q·Q|
stochastic = |ε|
llm = 0
```

这些数字直接来自当次选择的分数分解，不是人工标签。

---

## 7. 涌现机制：为什么会出现结构

没有一条规则说“制造贫富差距”或“出现工匠”。以下反馈环会自行产生结构：

1. **地理 → 比较优势**：不同格的资源上限、地形产出和肥力不同；技能随机初始不同。高采掘技能者在矿区的相对收益更高，高采集技能者在食物稀缺时更稳。
2. **价格 → 生产选择**：制作利润 `expectedProfit` 进入 `M`；价格高时更多人去制作，产量上升后价格下降；价格低时行动退出。价格又由限价交叉产生。
3. **市场替代 → 专业化**：有现金者可以用市场购买食物，因此不必人人都采集；穷者必须保留自给行为。分工和财富分层互为因果。
4. **社会关系 → 保险**：反复社交建立 affinity；高 affinity 触发组织；组织公共金降低成员饥饿风险；同时公共金从成员现金中抽取，可能改变财富分布。
5. **生育 → 人口压力**：食物、现金、年龄、关系和冷却共同决定新生儿；人口增长改变劳动供给与需求，再改变价格。
6. **气候 → 供给冲击**：再生乘子变化，改变资源存量、采集收益和价格；没有直接改人口。

这些环路的参数是统一的，结果依赖随机种子。不同 seed 的 Gini、人口、组织数不同，是系统属性而非 bug。

实测（500 周期）：

| seed | 人口 | Gini | 组织 | 累计交易 |
|---|---:|---:|---:|---:|
| genesis-04 | 186 | 0.460 | 20 | 18,506 |
| river-07 | 180 | 0.302 | 17 | 18,213 |
| aurora-09 | 223 | 0.443 | 18 | 22,779 |

完整轨迹、组织名单与干预实验见 [../results/benchmark.md](../results/benchmark.md)。

---

## 8. 参数与配置

主要默认值（`src/config.js`）：

| 参数 | 默认 | 含义 |
|---|---:|---|
| `world.width × height` | 56 × 34 | 网格 |
| `initialAgents` | 100 | 初始人口 |
| `startingAge` | 18–62 | 初始年龄 |
| `maturityAge` | 18 | 成年 |
| `lifespan` | 280–430 | 寿命区间 |
| `foodPerCycle` | 0.55 | 成人食物需求 |
| `reproductionCooldown` | 16 | 生育冷却 |
| `maxPopulation` | 520 | 计算承载力上限（防 UI/内存失控） |
| `reproductionMinAffinity` | 0.16 | 生育所需亲近度 |
| `market.priceSmoothing` | 0.42 | 参考价 EMA |
| `market.maxOrderQty` | 6 | 单笔订单上限 |
| `organization.minAffinity` | 0.52 | 组织形成阈值 |
| `organization.maxMembers` | 14 | 组织规模上限 |
| `organization.contributionRate` | 0.006 | 公共金比例 |
| `historyLimit` | 6000 | 历史指标上限 |
| `agentMemoryLimit` | 36 | 记忆上限 |

所有参数都可以通过 `new Simulation({ config: {...} })` 覆盖（深合并）。

---

## 9. 三类行为驱动如何区分

### 规则驱动

明确、可复现、无需数据拟合的机制：

- 每周期代谢、健康、死亡、衰老；
- 局部资源搜索、移动、水域阻挡、采集上限；
- 配方与库存、工具耐久、承载容量；
- 市场订单生成、撮合、参考价 EMA；
- 繁殖门槛、继承、组织章程与互助；
- 气候/季节/冲击。

### 机器学习/在线学习驱动

运行中从真实结果更新参数：

- `Q` 的 Rescorla–Wagner 更新；
- 技能随使用增长；
- 价格信念 EMA；
- 探索-利用权衡（Gumbel 温度由性格决定）。

这不是深度神经网络。它是可审计的在线统计学习，符合“根据历史经验调整行为”的要求，同时保持确定性。

### 大语言模型驱动

**当前为零。** `Simulation` 不导入网络客户端，不读取 API key，不调用外部模型。UI 的 `LLM 0%` 和导出中的空 `llmDriven` 数组是运行事实。

如果未来接入 LLM：

1. 只允许用于叙事/解释/外部顾问，不应静默修改价格或人口；
2. 若 LLM 参与决策，必须在 `lastDecision.driver` 中标记来源、模型、提示词 hash 与时间；
3. 任何非确定性调用都会破坏 seed 可复现性，应单独标注并允许禁用；
4. 导出必须分别列出 rule/learning/stochastic/llm 四类贡献。

---

## 10. 为什么没有“硬编码结果”

代码里没有：

- `targetPopulation`、`targetGini`、`targetPrice`、`targetArtisans` 之类的变量；
- 给特定 seed 预先安排的事件表；
- 根据 UI 显示调整数据的逻辑；
- 按日期强制种族/组织/职业变化；
- 固定“富人/穷人”标签。

代码里有：

- 统一作用于所有智能体的需求、配方、撮合与关系规则；
- 智能体各自的局部信息、性格、技能和记忆；
- 实际成交价格、实际出生/死亡、实际加入组织；
- 直接由状态计算的指标。

唯一的结构性上限是 `maxPopulation = 520`，用于防止浏览器内存与帧率失控；在基准的 500–1000 周期内未触及。

---

## 11. 限制

- 全球单一市场，无运输成本、存货融资、信用、企业、税收、货币发行。
- 没有国家、领土、技术树、语言或文化演化；组织是小型互保契约。
- 职业标签是近期行为模式，不是固定身份；观察到工匠峰值后回落是合法结果。
- 个体路径搜索是局部的，没有全局寻路；水域阻挡会让部分智能体绕行。
- 资源储量单位是抽象的“份/捆/块”，不是现实计量。
- `maxPopulation` 是配置层安全上限，未来可移到生态承载力模型。

---

*文档版本 1.0 · 与运行中的 `src/` 实现同步。*
