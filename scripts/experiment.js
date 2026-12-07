/**
 * Reproducible benchmark / experiment runner.
 *
 * Usage:
 *   node scripts/experiment.js
 *   node scripts/experiment.js --cycles 800 --seeds genesis-04,river-07
 *
 * Outputs:
 *   results/benchmark.json
 *   results/benchmark.md
 *   results/genesis-experiment-<seed>-<day>.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Simulation } from '../src/simulation.js';

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};
const CYCLES = Number(argValue('--cycles', '500'));
const SEEDS = argValue('--seeds', 'genesis-04,river-07,aurora-09').split(',').map((s) => s.trim()).filter(Boolean);
const ROOT = resolve(new URL('..', import.meta.url).pathname);
const RESULTS = resolve(ROOT, 'results');
mkdirSync(RESULTS, { recursive: true });

const round = (value, digits = 3) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);

function runBaseline(seed, cycles) {
  const sim = new Simulation({ seed });
  const snapshots = [];
  const sampleDays = new Set([0, 25, 50, 100, 200, 300, 400, 500, 600, 800].filter((day) => day <= cycles));
  if (!sampleDays.has(cycles)) sampleDays.add(cycles);
  snapshots.push(cleanMetrics(sim.metrics));
  let peak = sim.metrics.population;
  let trough = sim.metrics.population;
  let firstBirthDay = null;
  let firstDeathDay = null;
  let firstOrganizationDay = null;
  const occupationPeaks = {};
  const occupationPeaksMature = {};
  for (let day = 1; day <= cycles; day += 1) {
    sim.step();
    peak = Math.max(peak, sim.metrics.population);
    trough = Math.min(trough, sim.metrics.population);
    if (firstBirthDay === null && sim.metrics.births > 0) firstBirthDay = day;
    if (firstDeathDay === null && sim.metrics.deaths > 0) firstDeathDay = day;
    if (firstOrganizationDay === null && sim.metrics.organizations > 0) firstOrganizationDay = day;
    for (const occ of sim.metrics.occupations) {
      if (occ.id === 'child') continue;
      if (!occupationPeaks[occ.id] || occ.count > occupationPeaks[occ.id].count) {
        occupationPeaks[occ.id] = { label: occ.label, count: occ.count, day };
      }
      if (day >= 100 && (!occupationPeaksMature[occ.id] || occ.count > occupationPeaksMature[occ.id].count)) {
        occupationPeaksMature[occ.id] = { label: occ.label, count: occ.count, day };
      }
    }
    if (sampleDays.has(day)) snapshots.push(cleanMetrics(sim.metrics));
  }
  const orgs = sim.orgManager.snapshot(sim.agents);
  const result = {
    seed,
    cycles,
    snapshots,
    firstBirthDay,
    firstDeathDay,
    firstOrganizationDay,
    occupationPeaks,
    occupationPeaksMature,
    peakPopulation: peak,
    troughPopulation: trough,
    final: sim.summary(),
    metrics: cleanMetrics(sim.metrics),
    lineage: {
      totalBirths: sim.totalBirths,
      totalDeaths: sim.totalDeaths,
      living: sim.livingAgents.length,
      generationsObserved: Math.max(...sim.agents.map((agent) => agent.generation)),
    },
    organizations: orgs.slice(0, 8).map((org) => ({
      name: org.name,
      charter: org.charter.label,
      foundedDay: org.foundedDay,
      members: org.members.length,
      treasury: org.treasury,
    })),
    organizationCount: orgs.length,
    tradeTotal: sim.market.totalTrades,
    volumeTotal: round(sim.market.totalVolume),
    prices: sim.metrics.prices,
    resourceStock: sim.metrics.resourceStock,
    behaviorDrivers: sim.metrics.behaviorDrivers,
    errors: sim.lastStepError,
  };
  return { sim, result };
}

function cleanMetrics(metrics) {
  return {
    day: metrics.day,
    population: metrics.population,
    adults: metrics.adults,
    children: metrics.children,
    births: metrics.births,
    deaths: metrics.deaths,
    gdp: metrics.gdp,
    trades: metrics.trades,
    tradeVolume: metrics.tradeVolume,
    gini: metrics.gini,
    meanWealth: metrics.meanWealth,
    medianWealth: metrics.medianWealth,
    top10Share: metrics.top10Share,
    bottom50Share: metrics.bottom50Share,
    organizations: metrics.organizations,
    orgCoverage: metrics.orgCoverage,
    specialization: metrics.specialization,
    foodPrice: metrics.foodPrice,
    toolPrice: metrics.toolPrice,
    woodPrice: metrics.woodPrice,
    prices: metrics.prices,
    resourceDepletion: metrics.resourceDepletion,
    avgHealth: metrics.avgHealth,
    avgSatiety: metrics.avgSatiety,
    occupations: metrics.occupations,
    behaviorDrivers: metrics.behaviorDrivers,
  };
}

function interventionStudy() {
  const seed = 'genesis-04';
  const at = 220;
  const control = new Simulation({ seed });
  control.run(at);
  const controlAt = cleanMetrics(control.metrics);
  control.run(30);
  const controlAfter = cleanMetrics(control.metrics);

  const drought = new Simulation({ seed });
  drought.run(at);
  const beforeDrought = cleanMetrics(drought.metrics);
  drought.triggerDisaster('drought', 45);
  drought.run(30);
  const afterDrought = cleanMetrics(drought.metrics);

  const plague = new Simulation({ seed });
  plague.run(180);
  const beforePlague = cleanMetrics(plague.metrics);
  const plagueResult = plague.triggerDisaster('plague');
  const afterPlagueOneCycle = cleanMetrics(plague.metrics);
  plague.run(20);
  const afterPlague = cleanMetrics(plague.metrics);

  const immigrant = new Simulation({ seed });
  immigrant.run(160);
  const beforeImmigration = cleanMetrics(immigrant.metrics);
  const created = immigrant.spawnAgents(20);
  const afterImmigration = cleanMetrics(immigrant.metrics);
  immigrant.run(15);
  const afterImmigrationAdjusted = cleanMetrics(immigrant.metrics);

  return {
    control: {
      at: controlAt,
      after30: controlAfter,
      foodPriceChange30: round((controlAfter.foodPrice - controlAt.foodPrice) / controlAt.foodPrice, 4),
    },
    drought: {
      before: beforeDrought,
      after: afterDrought,
      appliedAt: at,
      duration: 45,
      productivityAtEnd: round(drought.world.climateProductivity, 4),
      foodPriceChange: round((afterDrought.foodPrice - beforeDrought.foodPrice) / beforeDrought.foodPrice, 4),
      populationChange: afterDrought.population - beforeDrought.population,
    },
    plague: {
      before: beforePlague,
      afterOneCycle: afterPlagueOneCycle,
      after: afterPlague,
      infected: plagueResult.infected,
      immediateDeaths: plagueResult.died,
      populationChange: afterPlague.population - beforePlague.population,
      giniChange: round(afterPlague.gini - beforePlague.gini, 4),
    },
    immigration: {
      before: beforeImmigration,
      immediate: afterImmigration,
      after15: afterImmigrationAdjusted,
      created: created.length,
      populationChange: afterImmigration.population - beforeImmigration.population,
      giniChange15: round(afterImmigrationAdjusted.gini - beforeImmigration.gini, 4),
    },
  };
}

function determinismCheck() {
  const run = () => {
    const sim = new Simulation({ seed: 'determinism-check' });
    sim.run(80);
    sim.setClimate({ rainfall: 0.9, temperature: 0.5 });
    sim.injectResource('stone', 300);
    sim.run(40);
    return sim;
  };
  const a = run();
  const b = run();
  return {
    equalSummary: JSON.stringify(a.summary()) === JSON.stringify(b.summary()),
    equalPopulation: a.metrics.population === b.metrics.population,
    equalGini: a.metrics.gini === b.metrics.gini,
    equalLastEvent: a.events.at(-1)?.text === b.events.at(-1)?.text,
    day: a.day,
    population: a.metrics.population,
    gini: a.metrics.gini,
  };
}

console.log(`[genesis] running ${SEEDS.length} baseline(s) for ${CYCLES} cycles...`);
const baselines = [];
let primary = null;
for (const seed of SEEDS) {
  const started = Date.now();
  const { sim, result } = runBaseline(seed, CYCLES);
  baselines.push(result);
  if (!primary) primary = sim;
  console.log(`  seed=${seed} day=${CYCLES} pop=${result.final.population} gini=${result.final.gini} orgs=${result.organizationCount} trades=${result.tradeTotal} (${Date.now() - started}ms)`);
}

console.log('[genesis] running intervention study...');
const interventions = interventionStudy();
console.log('[genesis] running determinism check...');
const determinism = determinismCheck();

const primaryMetrics = primary.metrics;
const exportPayload = primary.exportExperiment();
const primaryFile = resolve(RESULTS, `genesis-experiment-${primary.seed}-${primary.day}.json`);
writeFileSync(primaryFile, JSON.stringify(exportPayload, null, 2));

const report = {
  format: 'genesis-benchmark',
  generatedAt: new Date().toISOString(),
  cycles: CYCLES,
  seeds: SEEDS,
  engine: {
    version: '1.0.0',
    determinism,
    llmUsed: false,
    timeModel: '1 tick = 1 cycle; 36 cycles/season; 144 cycles/year',
  },
  baselines,
  interventions,
  primaryExport: primaryFile,
  methodology: {
    ruleDriven: 'needs, metabolism, local search, recipes, matching, reproduction conditions, inheritance, organization charters',
    learningDriven: 'Rescorla-Wagner action values, skill-by-doing, adaptive price beliefs',
    llmDriven: 'none; no network calls are made by the engine',
    noScripting: 'No population, price, occupation, organization or inequality target is set. The benchmark captures whatever the seeded rules produce.',
  },
};
const reportFile = resolve(RESULTS, 'benchmark.json');
writeFileSync(reportFile, JSON.stringify(report, null, 2));

const markdown = renderMarkdown(report);
writeFileSync(resolve(RESULTS, 'benchmark.md'), markdown);

console.log(`[genesis] wrote ${reportFile}`);
console.log(`[genesis] wrote ${resolve(RESULTS, 'benchmark.md')}`);
console.log(`[genesis] wrote ${primaryFile}`);
console.log('\n' + markdown);

function renderMarkdown(data) {
  const lines = [];
  lines.push('# Genesis 真实运行基准');
  lines.push('');
  lines.push(`> 由 \`npm run experiment\` 自动生成 · ${data.generatedAt}`);
  lines.push('> 结果来自确定性规则与在线学习，无预设人口、价格或社会结构目标。');
  lines.push('');
  lines.push('## 1. 多随机种子运行');
  lines.push('');
  lines.push('| 种子 | 周期 | 人口 | 出生/死亡 | 峰值 | 基尼 | 组织 | 分工指数 | 累计交易 | 总交易额 |');
  lines.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const run of data.baselines) {
    lines.push(`| \`${run.seed}\` | ${run.cycles} | ${run.final.population} | ${run.lineage.totalBirths}/${run.lineage.totalDeaths} | ${run.peakPopulation} | ${run.final.gini.toFixed(3)} | ${run.organizationCount} | ${run.final.specialization.toFixed(3)} | ${run.tradeTotal} | ${run.volumeTotal} |`);
  }
  lines.push('');
  lines.push('### 主运行轨迹 · `' + data.baselines[0].seed + '`');
  lines.push('');
  lines.push('| 周期 | 人口 | 出生 | 死亡 | 基尼 | 当日成交 | 组织 | 食物价 | 工具价 |');
  lines.push('|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
  for (const point of data.baselines[0].snapshots) {
    lines.push(`| ${point.day} | ${point.population} | ${point.births} | ${point.deaths} | ${point.gini.toFixed(3)} | ${point.trades} | ${point.organizations} | ${point.prices.food.toFixed(2)} | ${point.prices.tools.toFixed(2)} |`);
  }
  lines.push('');
  const b = data.baselines[0];
  lines.push('### 涌现指标');
  lines.push('');
  lines.push(`- 初次出生：第 **${b.firstBirthDay ?? '—'}** 周期；初次死亡：第 **${b.firstDeathDay ?? '—'}** 周期；首个组织：第 **${b.firstOrganizationDay ?? '—'}** 周期。`);
  const peakRows = Object.values(b.occupationPeaksMature || {}).filter((row) => ['工匠', '采掘者', '伐木者', '兼业者'].includes(row.label));
  if (peakRows.length) {
    lines.push(`- 成熟期职业峰值（第 100 周期后）：${peakRows.map((row) => `${row.label} ${row.count} 人（第 ${row.day} 周期）`).join('；')}。角色会随价格与需求变化，并非固定阶级。`);
  }
  lines.push(`- 财富：均值 ${b.metrics.meanWealth}，中位 ${b.metrics.medianWealth}，顶层 10% 占 ${(b.metrics.top10Share * 100).toFixed(1)}%，底层 50% 占 ${(b.metrics.bottom50Share * 100).toFixed(1)}%。`);
  lines.push(`- 生态：资源耗尽率 ${(b.metrics.resourceDepletion * 100).toFixed(1)}%；平均饱食 ${b.metrics.avgSatiety}，健康 ${b.metrics.avgHealth}。`);
  lines.push(`- 行为归因：规则 ${(b.behaviorDrivers.rule * 100).toFixed(1)}% / 学习 ${(b.behaviorDrivers.learning * 100).toFixed(1)}% / 探索 ${(b.behaviorDrivers.stochastic * 100).toFixed(1)}% / LLM ${(b.behaviorDrivers.llm * 100).toFixed(1)}%。`);
  lines.push('');
  lines.push('**职业分布（运行结束时）**');
  lines.push('');
  lines.push('| 职业 | 人数 | 占比 |');
  lines.push('|---|---:|---:|');
  for (const occ of b.metrics.occupations) {
    lines.push(`| ${occ.label} | ${occ.count} | ${(occ.share * 100).toFixed(1)}% |`);
  }
  lines.push('');
  if (b.organizations.length) {
    lines.push('**观测到的自发组织（前 8 个）**');
    lines.push('');
    lines.push('| 名称 | 类型 | 成立 | 成员 | 公共金 |');
    lines.push('|---|---|---:|---:|---:|');
    for (const org of b.organizations) {
      lines.push(`| ${org.name} | ${org.charter} | ${org.foundedDay} | ${org.members} | ${org.treasury} |`);
    }
    lines.push('');
  }
  lines.push('## 2. 上帝模式干预实验');
  lines.push('');
  lines.push(`对照与干预使用相同种子 \`genesis-04\`。`);
  lines.push('');
  lines.push('**旱季（第 220 周期开始，持续 45 周期）**');
  lines.push('');
  lines.push(`- 气候生产力：${data.interventions.drought.productivityAtEnd}`);
  lines.push(`- 食物价格变化：${(data.interventions.drought.foodPriceChange * 100).toFixed(2)}%（对照组同期 ${(data.interventions.control.foodPriceChange30 * 100).toFixed(2)}%）。`);
  lines.push(`- 人口变化：${data.interventions.drought.populationChange}。干旱通过再生率与市场预期渗透到社会，而非直接改数字。`);
  lines.push('');
  lines.push('**疫病（第 180 周期）**');
  lines.push('');
  lines.push(`- 感染 ${data.interventions.plague.infected} 人，当场死亡 ${data.interventions.plague.immediateDeaths} 人。`);
  lines.push(`- 人口 ${data.interventions.plague.before.population} → ${data.interventions.plague.afterOneCycle.population}（1 周期后）→ ${data.interventions.plague.after.population}（20 周期后）；基尼变化 ${data.interventions.plague.giniChange}。`);
  lines.push('');
  lines.push('**移民（第 160 周期引入 20 人）**');
  lines.push('');
  lines.push(`- 立即增加 ${data.interventions.immigration.populationChange} 人；15 周期后人口 ${data.interventions.immigration.after15.population}。`);
  lines.push(`- 15 周期后基尼变化 ${data.interventions.immigration.giniChange15}，说明外部人口与资本会改变分配结果。`);
  lines.push('');
  lines.push('## 3. 可复现性');
  lines.push('');
  lines.push(`- 相同种子、气候干预与资源注入运行 ${data.engine.determinism.day} 周期：总结一致 **${data.engine.determinism.equalSummary ? '是' : '否'}**，人口一致 **${data.engine.determinism.equalPopulation ? '是' : '否'}**，基尼一致 **${data.engine.determinism.equalGini ? '是' : '否'}**。`);
  lines.push(`- 末次事件一致 **${data.engine.determinism.equalLastEvent ? '是' : '否'}**。`);
  lines.push('');
  lines.push('## 4. 行为归因边界');
  lines.push('');
  lines.push('- **规则驱动**：代谢、死亡、局部资源搜索、移动、配方、市场撮合、繁殖门槛、继承、组织契约。');
  lines.push('- **机器学习/在线学习驱动**：行动价值 RW 更新、技能干中学、价格信念更新。模型是透明的在线统计学习，不是黑箱神经网络。');
  lines.push('- **大语言模型驱动**：**没有**。核心世界不发起 LLM 调用；导出文件中的 `modelNotes.llmDriven` 为空数组。');
  lines.push('');
  lines.push('## 5. 文件');
  lines.push('');
  lines.push('```text');
  lines.push(`完整实验导出：${data.primaryExport.replace(data.primaryExport.split('/results/')[0] + '/', '')}`);
  lines.push('机器可读基准：results/benchmark.json');
  lines.push('```');
  lines.push('');
  return lines.join('\n');
}
